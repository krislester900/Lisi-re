import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Ban,
  BookOpen,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Flag,
  MessageCircle,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Timestamp } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  dismissPasserellesNotifPrompt,
  readPasserellesNotifPromptDismissed,
  useLisiereNotifications,
} from '../lib/notificationsService';
import {
  createDirectExchangeWithFirstMessage,
  deleteOwnExchangeMessage,
  fetchOlderExchangeMessages,
  formatFriendlyFirestoreError,
  hideExchangeForUser,
  hideExchangeMessageForUser,
  markExchangeAsRead,
  PaginationCursor,
  removeUserRelationship,
  sendExchangeMessage,
  subscribeToExchangeMessages,
  updateExchangeStatus,
  upsertUserRelationship,
} from '../lib/storyService';
import { mergeOlderChronologicalItems } from '../lib/paginationUtils';
import { stripSharedStoryUrlFromText } from '../lib/storyShare';
import { formatFrenchDate } from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  Exchange,
  ExchangeMessage,
  FIELD_LIMITS,
  PublicProfile,
  Story,
  UserRelationship,
} from '../types/story';
import { NotificationPermissionCard } from './NotificationPermissionCard';
import type { ReportDraft } from './ReportModal';
import { SharedStoryPreviewCard } from './SharedStoryPreviewCard';

interface ExchangesViewProps {
  exchanges: Exchange[];
  hasMoreExchanges?: boolean;
  loadingMoreExchanges?: boolean;
  onLoadMoreExchanges?: () => void;
  stories?: Story[];
  discoverableProfiles: PublicProfile[];
  relationships?: UserRelationship[];
  selectedExchangeId: string | null;
  initialRecipientId?: string | null;
  onClearInitialRecipient?: () => void;
  onSelectExchange: (exchangeId: string | null) => void;
  onReadStory?: (story: Story) => void;
  onOpenStoryById: (storyId: string) => void;
  onOpenMemberWall: (userId: string) => void;
  onExploreStories: () => void;
  onOpenReport?: (draft: ReportDraft) => void;
}

type SidebarFilterTab = 'active' | 'archived' | 'not_interested' | 'blocked';

const CLUSTER_GAP_MS = 5 * 60 * 1000;
const LONG_PRESS_DURATION_MS = 400;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedText(
  text: string,
  queryText: string,
  isFocusedMatch: boolean
): React.ReactNode {
  const clean = queryText.trim();
  if (!clean) return text;
  const regex = new RegExp(`(${escapeRegExp(clean)})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className={`rounded px-0.5 text-stone-950 ${
          isFocusedMatch ? 'bg-amber-300 ring-1 ring-amber-500 font-medium' : 'bg-amber-200/90'
        }`}
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function getInitialLetter(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : 'M';
}

function toTimestampMs(ts?: Timestamp | null): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return 0;
}

function getMsgTimestampMs(msg: ExchangeMessage): number {
  return toTimestampMs(msg.createdAt);
}

function getExchangeReadState(ex: Exchange, currentUserId: string) {
  const isInitiator = ex.initiatorId === currentUserId;
  const myReadMs = toTimestampMs(isInitiator ? ex.initiatorReadAt : ex.recipientReadAt);
  const otherReadTs = isInitiator ? ex.recipientReadAt : ex.initiatorReadAt;
  const otherReadMs = toTimestampMs(otherReadTs);
  const updatedMs = toTimestampMs(ex.updatedAt);

  const isUnreadForMe = Boolean(
    ex.lastSenderId &&
      ex.lastSenderId !== currentUserId &&
      updatedMs > 0 &&
      updatedMs > myReadMs
  );
  const isLastMineSeen = Boolean(
    ex.lastSenderId === currentUserId &&
      otherReadMs > 0 &&
      updatedMs > 0 &&
      otherReadMs >= updatedMs
  );

  return {
    myReadMs,
    otherReadMs,
    otherReadTs,
    updatedMs,
    isUnreadForMe,
    isLastMineSeen,
  };
}

export function ExchangesView({
  exchanges,
  hasMoreExchanges = false,
  loadingMoreExchanges = false,
  onLoadMoreExchanges,
  stories = [],
  discoverableProfiles,
  relationships = [],
  selectedExchangeId,
  initialRecipientId,
  onClearInitialRecipient,
  onSelectExchange,
  onReadStory,
  onOpenStoryById,
  onOpenMemberWall,
  onExploreStories,
  onOpenReport,
}: ExchangesViewProps) {
  const { user, profile, signInWithGoogle } = useAuth();
  const [liveMessages, setLiveMessages] = useState<ExchangeMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<ExchangeMessage[]>([]);
  const [liveMsgCursor, setLiveMsgCursor] = useState<PaginationCursor>(null);
  const [liveMsgHasMore, setLiveMsgHasMore] = useState(false);
  const [olderMsgCursor, setOlderMsgCursor] = useState<PaginationCursor>(null);
  const [olderMsgHasMore, setOlderMsgHasMore] = useState(false);
  const [hasLoadedOlderMsgs, setHasLoadedOlderMsgs] = useState(false);
  const [loadingOlderMsgs, setLoadingOlderMsgs] = useState(false);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [relBusy, setRelBusy] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  // Mobile master/detail navigation + organized thread menu
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>(
    selectedExchangeId ? 'thread' : 'list'
  );
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [isPageVisible, setIsPageVisible] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true
  );

  // Sidebar tabs & search
  const [sidebarTab, setSidebarTab] = useState<SidebarFilterTab>('active');
  const [sidebarSearch, setSidebarSearch] = useState('');

  // In-conversation search
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [filterToMatches, setFilterToMatches] = useState(false);
  const [focusedMatchIdx, setFocusedMatchIdx] = useState(0);

  // Per-message & conversation confirmations
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [confirmDeleteThread, setConfirmDeleteThread] = useState(false);
  const [confirmDeleteSidebarId, setConfirmDeleteSidebarId] = useState<string | null>(null);
  const [promptDeleteAfterMsgRemoval, setPromptDeleteAfterMsgRemoval] = useState(false);
  const [confirmDeletePeek, setConfirmDeletePeek] = useState(false);
  const [confirmBlockMember, setConfirmBlockMember] = useState(false);

  // New Direct Private Chat bespoke contact picker
  const [showNewChat, setShowNewChat] = useState(false);
  const [contactPickerSearch, setContactPickerSearch] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [firstMessage, setFirstMessage] = useState('');
  const [creatingChat, setCreatingChat] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // iPhone-style Long-Press Peek Bubble state (read-only preview without marking read)
  const [peekExchange, setPeekExchange] = useState<Exchange | null>(null);
  const [peekMessages, setPeekMessages] = useState<ExchangeMessage[]>([]);
  const [peekLoaded, setPeekLoaded] = useState(false);

  const [notifPromptDismissed, setNotifPromptDismissed] = useState<boolean>(() =>
    readPasserellesNotifPromptDismissed()
  );
  const { isActive: notificationsActive, supported: notificationsSupported } =
    useLisiereNotifications(user?.uid);

  const endRef = useRef<HTMLDivElement | null>(null);
  const peekEndRef = useRef<HTMLDivElement | null>(null);
  const threadContainerRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const lastMarkedReadKeyRef = useRef<string>('');
  const lastNewestMsgIdRef = useRef<string | null>(null);

  // Long-press pointer tracking refs
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onMqChange = () => setIsDesktopViewport(mq.matches);
    onMqChange();
    mq.addEventListener?.('change', onMqChange);

    const onVisibility = () => {
      setIsPageVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mq.removeEventListener?.('change', onMqChange);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (selectedExchangeId) {
      setMobilePane('thread');
    }
  }, [selectedExchangeId]);

  useEffect(() => {
    if (initialRecipientId) {
      setShowNewChat(true);
      setRecipientId(initialRecipientId);
      setContactPickerSearch('');
      setCreateError(null);
      onClearInitialRecipient?.();
    }
  }, [initialRecipientId, onClearInitialRecipient]);

  useEffect(() => {
    if (!threadMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setThreadMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [threadMenuOpen]);

  // Reset peek delete confirmation and close peek overlay cleanly on Escape
  useEffect(() => {
    setConfirmDeletePeek(false);
    if (!peekExchange) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPeekExchange(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [peekExchange]);

  // Subscribe read-only to last messages while peeking an exchange (NEVER marks as read)
  useEffect(() => {
    if (!user?.uid || !peekExchange) {
      setPeekMessages([]);
      setPeekLoaded(false);
      return;
    }
    setPeekLoaded(false);
    const unsub = subscribeToExchangeMessages(peekExchange.exchangeId, user.uid, (list) => {
      const visible = list.filter((m) => !(m.hiddenFor ?? []).includes(user.uid));
      setPeekMessages(visible.slice(-6));
      setPeekLoaded(true);
    });
    return () => unsub();
  }, [user?.uid, peekExchange?.exchangeId]);

  useEffect(() => {
    if (peekExchange && peekLoaded) {
      peekEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [peekExchange, peekLoaded, peekMessages.length]);

  const avatarByUserId = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of discoverableProfiles) {
      const safe = sanitizeMediaUrl(p.avatarUrl || '');
      if (safe) map.set(p.userId, safe);
    }
    return map;
  }, [discoverableProfiles]);

  const relationshipMap = useMemo(() => {
    const map = new Map<string, UserRelationship>();
    for (const rel of relationships) {
      map.set(rel.targetUserId, rel);
    }
    return map;
  }, [relationships]);

  const visibleExchanges = useMemo(() => {
    if (!user) return [];
    return exchanges.filter((ex) => !(ex.hiddenFor ?? []).includes(user.uid));
  }, [exchanges, user]);

  const sidebarCounts = useMemo(() => {
    if (!user) return { active: 0, archived: 0, not_interested: 0, blocked: 0 };
    let active = 0;
    let archived = 0;
    for (const ex of visibleExchanges) {
      const otherId = ex.initiatorId === user.uid ? ex.recipientId : ex.initiatorId;
      const rel = relationshipMap.get(otherId)?.relation;
      if (rel === 'blocked' || rel === 'not_interested') continue;
      if (ex.status === 'archived') archived += 1;
      else active += 1;
    }
    const notInterested = relationships.filter((r) => r.relation === 'not_interested').length;
    const blocked = relationships.filter((r) => r.relation === 'blocked').length;
    return { active, archived, not_interested: notInterested, blocked };
  }, [visibleExchanges, relationships, relationshipMap, user]);

  const filteredSidebarExchanges = useMemo(() => {
    if (!user) return [];
    const q = sidebarSearch.trim().toLowerCase();
    return visibleExchanges.filter((ex) => {
      const otherId = ex.initiatorId === user.uid ? ex.recipientId : ex.initiatorId;
      const otherName = (
        ex.initiatorId === user.uid ? ex.recipientName : ex.initiatorName
      ).toLowerCase();
      const rel = relationshipMap.get(otherId)?.relation;

      let matchesTab = false;
      if (sidebarTab === 'blocked') matchesTab = rel === 'blocked';
      else if (sidebarTab === 'not_interested') matchesTab = rel === 'not_interested';
      else if (rel === 'blocked' || rel === 'not_interested') matchesTab = false;
      else if (sidebarTab === 'archived') matchesTab = ex.status === 'archived';
      else matchesTab = ex.status === 'active';

      if (!matchesTab) return false;
      if (!q) return true;
      return (
        otherName.includes(q) ||
        ex.storyTitle.toLowerCase().includes(q) ||
        ex.lastMessagePreview.toLowerCase().includes(q)
      );
    });
  }, [visibleExchanges, relationshipMap, sidebarTab, sidebarSearch, user]);

  const relationshipEntriesForTab = useMemo(() => {
    if (sidebarTab !== 'blocked' && sidebarTab !== 'not_interested') return [];
    const q = sidebarSearch.trim().toLowerCase();
    return relationships.filter((r) => {
      if (r.relation !== sidebarTab) return false;
      if (!q) return true;
      return r.targetName.toLowerCase().includes(q);
    });
  }, [relationships, sidebarTab, sidebarSearch]);

  const activeExchange = useMemo(() => {
    if (selectedExchangeId) {
      const exact = visibleExchanges.find((ex) => ex.exchangeId === selectedExchangeId);
      if (exact) return exact;
    }
    return filteredSidebarExchanges[0] ?? visibleExchanges[0] ?? null;
  }, [selectedExchangeId, visibleExchanges, filteredSidebarExchanges]);

  const otherMembers = useMemo(
    () =>
      discoverableProfiles.filter((p) => {
        if (p.userId === user?.uid) return false;
        const rel = relationshipMap.get(p.userId)?.relation;
        return rel !== 'blocked';
      }),
    [discoverableProfiles, user?.uid, relationshipMap]
  );

  const filteredContactPickerMembers = useMemo(() => {
    const q = contactPickerSearch.trim().toLowerCase();
    if (!q) return otherMembers;
    return otherMembers.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        (m.listeningNote || '').toLowerCase().includes(q) ||
        (m.bio || '').toLowerCase().includes(q)
    );
  }, [otherMembers, contactPickerSearch]);

  const selectedContactProfile = useMemo(
    () => otherMembers.find((m) => m.userId === recipientId) ?? null,
    [otherMembers, recipientId]
  );

  useEffect(() => {
    setError(null);
    setConfirmDeleteMsgId(null);
    setConfirmDeleteThread(false);
    setPromptDeleteAfterMsgRemoval(false);
    setConfirmBlockMember(false);
    setThreadMenuOpen(false);
    setThreadSearchQuery('');
    setFilterToMatches(false);
    setFocusedMatchIdx(0);
    setOlderMessages([]);
    setLiveMsgCursor(null);
    setLiveMsgHasMore(false);
    setOlderMsgCursor(null);
    setOlderMsgHasMore(false);
    setHasLoadedOlderMsgs(false);
    lastNewestMsgIdRef.current = null;
    if (!user || !activeExchange) {
      setLiveMessages([]);
      setMessagesLoaded(true);
      return;
    }
    setMessagesLoaded(false);
    const unsub = subscribeToExchangeMessages(activeExchange.exchangeId, user.uid, (list, meta) => {
      setLiveMessages(list);
      setLiveMsgCursor(meta?.lastDoc ?? null);
      setLiveMsgHasMore(Boolean(meta?.hasMore));
      setMessagesLoaded(true);
    });
    return () => unsub();
  }, [user, activeExchange?.exchangeId]);

  const messages = useMemo(
    () => mergeOlderChronologicalItems(olderMessages, liveMessages, (m) => m.messageId),
    [olderMessages, liveMessages]
  );

  const canLoadOlderMsgs = hasLoadedOlderMsgs ? olderMsgHasMore : liveMsgHasMore;

  const handleLoadOlderMessages = async () => {
    if (!user || !activeExchange) return;
    const cursor = hasLoadedOlderMsgs ? olderMsgCursor : liveMsgCursor;
    if (!cursor || loadingOlderMsgs) return;
    setLoadingOlderMsgs(true);
    try {
      const res = await fetchOlderExchangeMessages(activeExchange.exchangeId, user.uid, cursor);
      setOlderMessages((prev) =>
        mergeOlderChronologicalItems(res.items, prev, (m) => m.messageId)
      );
      setOlderMsgCursor(res.lastDoc);
      setOlderMsgHasMore(res.hasMore);
      setHasLoadedOlderMsgs(true);
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(err, 'Impossible de charger les messages précédents.')
      );
    } finally {
      setLoadingOlderMsgs(false);
    }
  };

  const visibleMessages = useMemo(() => {
    if (!user) return [];
    return messages.filter((m) => !(m.hiddenFor ?? []).includes(user.uid));
  }, [messages, user]);

  // Mark exchange as read ONLY when genuinely viewing the active thread (never during Peek)
  useEffect(() => {
    if (!user?.uid || !activeExchange || !messagesLoaded || peekExchange) return;
    if (!isPageVisible) return;
    if (!isDesktopViewport && mobilePane !== 'thread') return;

    const { myReadMs, updatedMs } = getExchangeReadState(activeExchange, user.uid);
    const latestOtherMsgMs = visibleMessages.reduce((max, m) => {
      if (m.senderId === user.uid) return max;
      return Math.max(max, getMsgTimestampMs(m));
    }, 0);

    const hasIncomingOnExchange = Boolean(
      activeExchange.lastSenderId && activeExchange.lastSenderId !== user.uid
    );
    const latestIncomingMs = Math.max(
      hasIncomingOnExchange ? updatedMs : 0,
      latestOtherMsgMs
    );

    const needsReadReceipt =
      (latestIncomingMs > 0 && latestIncomingMs > myReadMs) ||
      (hasIncomingOnExchange && myReadMs === 0);

    if (!needsReadReceipt) return;

    const attemptKey = `${activeExchange.exchangeId}:${latestIncomingMs}:${myReadMs}`;
    if (lastMarkedReadKeyRef.current === attemptKey) return;
    lastMarkedReadKeyRef.current = attemptKey;

    void markExchangeAsRead({
      exchange: activeExchange,
      userId: user.uid,
    });
  }, [
    user?.uid,
    activeExchange,
    messagesLoaded,
    visibleMessages,
    peekExchange,
    isPageVisible,
    isDesktopViewport,
    mobilePane,
  ]);

  const normalizedSearch = threadSearchQuery.trim().toLowerCase();

  const matchedMessageIds = useMemo(() => {
    if (!normalizedSearch) return [];
    return visibleMessages
      .filter((m) => m.content.toLowerCase().includes(normalizedSearch))
      .map((m) => m.messageId);
  }, [visibleMessages, normalizedSearch]);

  useEffect(() => {
    setFocusedMatchIdx(0);
  }, [normalizedSearch, activeExchange?.exchangeId]);

  const focusedMessageId =
    matchedMessageIds.length > 0
      ? matchedMessageIds[Math.min(focusedMatchIdx, matchedMessageIds.length - 1)]
      : null;

  useEffect(() => {
    if (!focusedMessageId || !threadContainerRef.current) return;
    const targetEl = threadContainerRef.current.querySelector(
      `[data-msg-id="${focusedMessageId}"]`
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [focusedMessageId]);

  useEffect(() => {
    if (normalizedSearch) return;
    const newestId = visibleMessages[visibleMessages.length - 1]?.messageId ?? null;
    if (newestId && newestId !== lastNewestMsgIdRef.current) {
      lastNewestMsgIdRef.current = newestId;
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleMessages, normalizedSearch]);

  const displayedMessages = useMemo(() => {
    if (!normalizedSearch || !filterToMatches) return visibleMessages;
    const matchSet = new Set(matchedMessageIds);
    return visibleMessages.filter((m) => matchSet.has(m.messageId));
  }, [visibleMessages, normalizedSearch, filterToMatches, matchedMessageIds]);

  // Compute read-receipt placement inside the active thread
  const activeReadState = useMemo(() => {
    if (!activeExchange || !user?.uid) return null;
    return getExchangeReadState(activeExchange, user.uid);
  }, [activeExchange, user?.uid]);

  const lastSeenOutgoingMsgId = useMemo(() => {
    if (!user?.uid || !activeReadState || activeReadState.otherReadMs <= 0) return null;
    for (let i = displayedMessages.length - 1; i >= 0; i -= 1) {
      const m = displayedMessages[i];
      if (m.senderId !== user.uid) continue;
      const ms = getMsgTimestampMs(m);
      if (ms > 0 && activeReadState.otherReadMs >= ms) {
        return m.messageId;
      }
    }
    return null;
  }, [displayedMessages, user?.uid, activeReadState]);

  const latestOverallMessage = displayedMessages[displayedMessages.length - 1] ?? null;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const handleRowPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    ex: Exchange
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelLongPress();
    longPressTriggeredRef.current = false;
    longPressOriginRef.current = { x: e.clientX, y: e.clientY };

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      longPressTimerRef.current = null;
      try {
        navigator.vibrate?.(12);
      } catch {
        // Ignore haptics unsupported
      }
      setPeekExchange(ex);
    }, LONG_PRESS_DURATION_MS);
  };

  const handleRowPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!longPressOriginRef.current || longPressTimerRef.current === null) return;
    const dx = e.clientX - longPressOriginRef.current.x;
    const dy = e.clientY - longPressOriginRef.current.y;
    if (Math.hypot(dx, dy) > 10) {
      cancelLongPress();
    }
  };

  const renderMemberAvatar = (
    userId: string | undefined,
    name: string,
    sizeClass = 'w-9 h-9 text-sm'
  ) => {
    const safeUrl = userId ? avatarByUserId.get(userId) : undefined;
    if (safeUrl && userId && !failedAvatars[userId]) {
      return (
        <img
          src={safeUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() =>
            setFailedAvatars((prev) => ({
              ...prev,
              [userId]: true,
            }))
          }
          className={`${sizeClass} rounded-full object-cover border border-stone-200/80 dark:border-white/10 shrink-0`}
        />
      );
    }
    return (
      <div
        className={`${sizeClass} rounded-full bg-stone-900/[0.06] dark:bg-white/[0.08] text-stone-800 dark:text-slate-100 flex items-center justify-center font-display font-medium shrink-0`}
      >
        {getInitialLetter(name)}
      </div>
    );
  };

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16">
        <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/80 dark:border-white/[0.08] rounded-2xl p-8 sm:p-10 space-y-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-stone-400 dark:text-slate-500">
            Passerelles · Chat privé 1 à 1
          </p>
          <h1 className="font-display text-3xl font-medium text-stone-900 dark:text-slate-100">
            Discuter en privé avec les membres de votre choix
          </h1>
          <p className="text-base text-stone-600 dark:text-slate-400 leading-relaxed">
            Les passerelles vous permettent d’ouvrir une conversation écrite calme et privée avec n’importe quel membre, librement ou à partir d’un récit du salon.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={signInWithGoogle}
              className="min-h-[44px] px-6 py-2.5 text-sm font-medium rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              Se connecter avec Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeOtherId =
    activeExchange &&
    (activeExchange.initiatorId === user.uid
      ? activeExchange.recipientId
      : activeExchange.initiatorId);
  const activeOtherName =
    activeExchange &&
    (activeExchange.initiatorId === user.uid
      ? activeExchange.recipientName
      : activeExchange.initiatorName);
  const isDirectExchange =
    activeExchange && (activeExchange.kind === 'direct' || activeExchange.storyId === 'direct');
  const activeRelation = activeOtherId ? relationshipMap.get(activeOtherId) : undefined;
  const isBlocked = activeRelation?.relation === 'blocked';
  const isNotInterested = activeRelation?.relation === 'not_interested';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeExchange || activeExchange.status !== 'active' || isBlocked) return;
    setError(null);
    if (!draft.trim()) return;

    setSending(true);
    try {
      const senderName = profile?.displayName || user.displayName || 'Auteur';
      await sendExchangeMessage({
        exchange: activeExchange,
        senderId: user.uid,
        senderName,
        rawContent: draft,
      });
      setDraft('');
      setPromptDeleteAfterMsgRemoval(false);
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(
          err,
          'Impossible d’envoyer ce message.',
          'Impossible d’envoyer ce message : les échanges avec ce membre sont restreints ou bloqués.'
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!activeExchange || statusBusy) return;
    setStatusBusy(true);
    setError(null);
    setThreadMenuOpen(false);
    try {
      const nextStatus = activeExchange.status === 'active' ? 'archived' : 'active';
      await updateExchangeStatus(activeExchange.exchangeId, nextStatus);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de modifier le statut.'));
    } finally {
      setStatusBusy(false);
    }
  };

  const handleHideConversation = async (targetExchange?: Exchange | null) => {
    const target = targetExchange ?? activeExchange;
    if (!target || statusBusy) return;
    setStatusBusy(true);
    setError(null);
    try {
      await hideExchangeForUser({ exchange: target, userId: user.uid });
      if (target.exchangeId === activeExchange?.exchangeId) {
        setConfirmDeleteThread(false);
        setPromptDeleteAfterMsgRemoval(false);
        setThreadMenuOpen(false);
        setMobilePane('list');
      }
      if (selectedExchangeId === target.exchangeId) {
        onSelectExchange(null);
      }
      setConfirmDeleteSidebarId((prev) => (prev === target.exchangeId ? null : prev));
      setConfirmDeletePeek(false);
      setPeekExchange((prev) => (prev?.exchangeId === target.exchangeId ? null : prev));
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de supprimer cette conversation.'));
    } finally {
      setStatusBusy(false);
    }
  };

  const handleSetRelation = async (
    targetId: string,
    targetName: string,
    nextRelation: 'blocked' | 'not_interested' | null
  ) => {
    if (relBusy) return;
    setRelBusy(true);
    setError(null);
    setThreadMenuOpen(false);
    try {
      if (nextRelation === null) {
        await removeUserRelationship(user.uid, targetId);
      } else {
        await upsertUserRelationship({
          ownerId: user.uid,
          targetUserId: targetId,
          targetName,
          relation: nextRelation,
        });
      }
      setConfirmBlockMember(false);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de mettre à jour cette préférence.'));
    } finally {
      setRelBusy(false);
    }
  };

  const handleDeleteOwnMsg = async (msg: ExchangeMessage) => {
    if (!activeExchange || deletingMsgId) return;
    setDeletingMsgId(msg.messageId);
    setError(null);
    try {
      await deleteOwnExchangeMessage({
        exchange: activeExchange,
        message: msg,
        remainingMessages: messages,
      });
      setConfirmDeleteMsgId(null);
      setPromptDeleteAfterMsgRemoval(true);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de supprimer ce message.'));
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleHideMsgForMe = async (msg: ExchangeMessage) => {
    if (!activeExchange || deletingMsgId) return;
    setDeletingMsgId(msg.messageId);
    setError(null);
    try {
      await hideExchangeMessageForUser({
        exchangeId: activeExchange.exchangeId,
        message: msg,
        userId: user.uid,
      });
      setPromptDeleteAfterMsgRemoval(true);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de masquer ce message.'));
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleCreateDirectChat = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const target = otherMembers.find((m) => m.userId === recipientId);
    if (!target) {
      setCreateError('Sélectionnez un membre ci-dessus pour lui écrire.');
      return;
    }
    if (!firstMessage.trim()) {
      setCreateError('Écrivez votre premier message.');
      return;
    }
    setCreatingChat(true);
    try {
      const initiatorName = profile?.displayName || user.displayName || 'Auteur';
      const newId = await createDirectExchangeWithFirstMessage({
        initiatorId: user.uid,
        initiatorName,
        recipientId: target.userId,
        recipientName: target.displayName,
        firstMessage,
      });
      setRecipientId('');
      setContactPickerSearch('');
      setFirstMessage('');
      setShowNewChat(false);
      setSidebarTab('active');
      onSelectExchange(newId);
      setMobilePane('thread');
    } catch (err) {
      setCreateError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de créer ce chat privé.',
          'Impossible de démarrer cet échange : les messages privés avec ce membre sont restreints ou bloqués.'
        )
      );
    } finally {
      setCreatingChat(false);
    }
  };

  const stepMatch = (delta: number) => {
    if (matchedMessageIds.length === 0) return;
    setFocusedMatchIdx((prev) => {
      const len = matchedMessageIds.length;
      return (prev + delta + len) % len;
    });
  };

  const peekOtherId = peekExchange
    ? peekExchange.initiatorId === user.uid
      ? peekExchange.recipientId
      : peekExchange.initiatorId
    : null;
  const peekOtherName = peekExchange
    ? peekExchange.initiatorId === user.uid
      ? peekExchange.recipientName
      : peekExchange.initiatorName
    : '';
  const peekReadState = peekExchange ? getExchangeReadState(peekExchange, user.uid) : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5">
      {/* Quiet Editorial Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-stone-200/70 dark:border-white/[0.06]">
        <div className="space-y-1">
          <p className="text-[11px] uppercase tracking-[0.16em] text-stone-400 dark:text-slate-500">
            Passerelles · Courrier privé
          </p>
          <h1
            className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-stone-900 dark:text-slate-100"
            style={{ textWrap: 'balance' }}
          >
            Vos conversations privées
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setShowNewChat((prev) => !prev);
            }}
            className="min-h-[40px] px-5 py-2 text-xs sm:text-sm font-medium rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {showNewChat ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showNewChat ? 'Fermer' : 'Nouveau message'}</span>
          </button>
        </div>
      </div>

      {notificationsSupported && !notificationsActive && !notifPromptDismissed && (
        <NotificationPermissionCard
          variant="compact"
          context="messages"
          onDismiss={() => {
            dismissPasserellesNotifPrompt();
            setNotifPromptDismissed(true);
          }}
        />
      )}

      {/* Bespoke Editorial Contact Picker & Direct Composer */}
      {showNewChat && (
        <form
          onSubmit={handleCreateDirectChat}
          className="lisiere-panel-reveal bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/85 dark:border-white/[0.09] rounded-2xl p-5 sm:p-6 space-y-5 shadow-[0_14px_34px_-16px_rgba(28,25,23,0.14)] dark:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-200/60 dark:border-white/[0.06]">
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-stone-400 dark:text-slate-500">
                Nouvelle passerelle
              </p>
              <h2 className="font-display text-lg sm:text-xl font-medium text-stone-900 dark:text-slate-100 mt-0.5">
                {selectedContactProfile
                  ? `Écrire à ${selectedContactProfile.displayName}`
                  : 'Choisir un destinataire'}
              </h2>
            </div>

            {selectedContactProfile && (
              <div className="flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-full bg-[#FAF8F5] dark:bg-white/[0.06] border border-stone-200/80 dark:border-white/[0.10]">
                {renderMemberAvatar(
                  selectedContactProfile.userId,
                  selectedContactProfile.displayName,
                  'w-6 h-6 text-[11px]'
                )}
                <span className="text-xs font-medium text-stone-900 dark:text-slate-100">
                  {selectedContactProfile.displayName}
                </span>
                <button
                  type="button"
                  onClick={() => setRecipientId('')}
                  aria-label="Changer de destinataire"
                  className="text-stone-400 hover:text-stone-900 dark:hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {otherMembers.length === 0 ? (
            <p className="text-sm text-stone-600 dark:text-slate-400 py-2">
              Aucun autre membre disponible pour démarrer un échange pour le moment.
            </p>
          ) : (
            <>
              {/* Contact Search + Visual Selector */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={contactPickerSearch}
                    onChange={(e) => setContactPickerSearch(e.target.value)}
                    placeholder="Rechercher un membre par nom ou note d’écoute…"
                    aria-label="Rechercher un destinataire"
                    className="w-full min-h-[40px] pl-9 pr-9 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs sm:text-sm text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-stone-400 dark:focus:border-white/25 transition-colors"
                  />
                  {contactPickerSearch && (
                    <button
                      type="button"
                      onClick={() => setContactPickerSearch('')}
                      aria-label="Effacer la recherche de membre"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-stone-400 hover:text-stone-800 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {filteredContactPickerMembers.length === 0 ? (
                  <p className="text-xs text-stone-500 dark:text-slate-400 py-4 text-center">
                    Aucun membre ne correspond à « {contactPickerSearch} ».
                  </p>
                ) : (
                  <div
                    role="listbox"
                    aria-label="Liste des membres disponibles"
                    className="max-h-56 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
                  >
                    {filteredContactPickerMembers.map((member) => {
                      const isPicked = recipientId === member.userId;
                      const subtitle =
                        member.listeningNote?.trim() ||
                        member.bio?.trim() ||
                        'Membre des salons';
                      return (
                        <button
                          key={member.userId}
                          type="button"
                          role="option"
                          aria-selected={isPicked}
                          onClick={() => {
                            setRecipientId(member.userId);
                            setCreateError(null);
                          }}
                          className={`text-left p-3 rounded-xl border transition-all duration-200 active:scale-[0.985] flex items-center gap-3 min-w-0 ${
                            isPicked
                              ? 'bg-[#FAF8F5] dark:bg-white/[0.09] border-stone-900/30 dark:border-white/30 ring-1 ring-stone-900/10 dark:ring-white/15'
                              : 'bg-white/60 dark:bg-white/[0.02] border-stone-200/75 dark:border-white/[0.07] hover:bg-[#FAF8F5] dark:hover:bg-white/[0.05] hover:border-stone-300 dark:hover:border-white/15'
                          }`}
                        >
                          {renderMemberAvatar(
                            member.userId,
                            member.displayName,
                            'w-9 h-9 text-sm'
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                              {member.displayName}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate mt-0.5">
                              {subtitle}
                            </p>
                          </div>
                          {isPicked && (
                            <span className="w-5 h-5 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 flex items-center justify-center shrink-0">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Integrated First Message Dock */}
              <div className="flex items-end gap-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] focus-within:border-stone-400 dark:focus-within:border-white/25 rounded-2xl px-3.5 py-2.5 transition-colors">
                <textarea
                  id="dm-first-msg"
                  rows={2}
                  maxLength={FIELD_LIMITS.messageContent.max}
                  value={firstMessage}
                  onChange={(e) => setFirstMessage(e.target.value)}
                  placeholder={
                    selectedContactProfile
                      ? `Écrire à ${selectedContactProfile.displayName}…`
                      : 'Sélectionnez un membre puis écrivez votre premier message…'
                  }
                  aria-label="Premier message"
                  className="flex-1 min-w-0 py-1 bg-transparent text-sm text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
                />
                <button
                  type="submit"
                  disabled={creatingChat || !recipientId || !firstMessage.trim()}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-medium rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 disabled:opacity-35 inline-flex items-center gap-1.5 transition-opacity whitespace-nowrap shrink-0 mb-0.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{creatingChat ? 'Envoi…' : 'Envoyer'}</span>
                </button>
              </div>

              {createError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                  {createError}
                </p>
              )}
            </>
          )}
        </form>
      )}

      {visibleExchanges.length === 0 && relationships.length === 0 ? (
        <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/80 dark:border-white/[0.08] rounded-2xl p-10 text-center max-w-2xl mx-auto my-8 space-y-5">
          <div className="w-12 h-12 rounded-full bg-stone-900/[0.05] dark:bg-white/[0.06] flex items-center justify-center mx-auto">
            <MessageCircle className="w-5 h-5 text-stone-500 dark:text-slate-400" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100">
              Aucune conversation privée pour le moment
            </h2>
            <p className="text-sm text-stone-600 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
              Cliquez sur « Nouveau message » pour écrire à un membre, ou ouvrez une discussion depuis un profil ou un récit.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              className="min-h-[42px] px-5 py-2 text-sm font-medium rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              Choisir un membre
            </button>
            <button
              type="button"
              onClick={onExploreStories}
              className="min-h-[42px] px-5 py-2 text-sm font-medium rounded-full text-stone-700 dark:text-slate-200 border border-stone-200/85 dark:border-white/[0.10] hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] transition-colors whitespace-nowrap"
            >
              Explorer les salons
            </button>
          </div>
        </div>
      ) : (
        /* Unified Seamless Split-Pane Inbox */
        <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/80 dark:border-white/[0.08] rounded-2xl overflow-hidden flex flex-col lg:flex-row min-h-[560px] lg:h-[690px]">
          {/* Left Pane: Conversations Rail */}
          <aside
            className={`${
              mobilePane === 'list'
                ? 'flex lisiere-inbox-list-enter lg:animate-none'
                : 'hidden lg:flex'
            } flex-col w-full lg:w-[320px] xl:w-[350px] shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200/70 dark:border-white/[0.06] min-h-0 bg-[#FAF8F5]/65 dark:bg-[#0B0E16]/80`}
          >
            {/* Sidebar Search & Filter Bar */}
            <div className="p-3.5 border-b border-stone-200/60 dark:border-white/[0.06] space-y-3 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={sidebarSearch}
                  onChange={(e) => setSidebarSearch(e.target.value)}
                  placeholder="Rechercher un membre ou mot…"
                  aria-label="Filtrer les conversations"
                  className="w-full min-h-[38px] pl-9 pr-3.5 py-1.5 bg-white/90 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.08] rounded-xl text-xs text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-stone-400 dark:focus:border-white/25 transition-colors"
                />
              </div>

              <div
                role="tablist"
                aria-label="Catégories de conversations"
                className="flex items-center gap-1 overflow-x-auto pb-0.5"
              >
                {(
                  [
                    { id: 'active', label: 'Actives' },
                    { id: 'archived', label: 'Archivées' },
                    { id: 'not_interested', label: 'Ignorés' },
                    { id: 'blocked', label: 'Bloqués' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={sidebarTab === tab.id}
                    onClick={() => setSidebarTab(tab.id)}
                    className={`min-h-[30px] px-3 py-1 text-[11px] font-medium rounded-full transition-colors whitespace-nowrap shrink-0 ${
                      sidebarTab === tab.id
                        ? 'bg-stone-950 text-white dark:bg-white dark:text-stone-950'
                        : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                    {sidebarTab !== tab.id && sidebarCounts[tab.id] > 0 && (
                      <span className="ml-1 tabular-nums opacity-60">{sidebarCounts[tab.id]}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Conversation Rows */}
            <div className="flex-1 min-h-0 overflow-y-auto py-1.5">
              {filteredSidebarExchanges.length === 0 && relationshipEntriesForTab.length === 0 ? (
                <div className="p-8 text-center text-xs text-stone-500 dark:text-slate-400 leading-relaxed">
                  {sidebarSearch.trim()
                    ? 'Aucune conversation ne correspond à cette recherche.'
                    : sidebarTab === 'active'
                      ? 'Aucune conversation active.'
                      : sidebarTab === 'archived'
                        ? 'Aucune conversation archivée.'
                        : sidebarTab === 'not_interested'
                          ? 'Aucun membre marqué « Pas intéressé ».'
                          : 'Aucun membre bloqué.'}
                </div>
              ) : (
                <>
                  {filteredSidebarExchanges.map((ex) => {
                    const otherId = ex.initiatorId === user.uid ? ex.recipientId : ex.initiatorId;
                    const otherName =
                      ex.initiatorId === user.uid ? ex.recipientName : ex.initiatorName;
                    const isSelected = activeExchange?.exchangeId === ex.exchangeId;
                    const isDirect = ex.kind === 'direct' || ex.storyId === 'direct';
                    const readState = getExchangeReadState(ex, user.uid);
                    const isLastFromMe = ex.lastSenderId === user.uid;

                    const isConfirmingSidebarDel = confirmDeleteSidebarId === ex.exchangeId;

                    return (
                      <div key={ex.exchangeId} className="group/row relative mx-2 my-0.5">
                        {isConfirmingSidebarDel ? (
                          <div className="px-3 py-3 rounded-xl bg-red-50/95 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <p className="font-medium text-red-950 dark:text-red-100 truncate">
                                Supprimer {otherName} ?
                              </p>
                              <p className="text-[11px] text-red-800/80 dark:text-red-300/80 truncate">
                                Retiré de votre fil
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={statusBusy}
                                onClick={() => void handleHideConversation(ex)}
                                className="min-h-[30px] px-3 py-1 rounded-full bg-red-700 text-white font-medium hover:bg-red-800 disabled:opacity-50 whitespace-nowrap"
                              >
                                {statusBusy ? '…' : 'Supprimer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSidebarId(null)}
                                className="min-h-[30px] px-2.5 py-1 rounded-full text-stone-700 dark:text-slate-300 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.08] whitespace-nowrap"
                              >
                                Annuler
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onPointerDown={(e) => handleRowPointerDown(e, ex)}
                              onPointerMove={handleRowPointerMove}
                              onPointerUp={cancelLongPress}
                              onPointerCancel={cancelLongPress}
                              onPointerLeave={cancelLongPress}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                cancelLongPress();
                                setPeekExchange(ex);
                              }}
                              onClick={(e) => {
                                if (longPressTriggeredRef.current) {
                                  longPressTriggeredRef.current = false;
                                  e.preventDefault();
                                  return;
                                }
                                setConfirmDeleteSidebarId(null);
                                onSelectExchange(ex.exchangeId);
                                setMobilePane('thread');
                              }}
                              className={`lisiere-touch-peek w-full text-left px-3 py-3 rounded-xl flex items-start gap-3 transition-all duration-200 ease-out active:scale-[0.985] ${
                                isSelected
                                  ? 'bg-white dark:bg-white/[0.08] ring-1 ring-stone-200/85 dark:ring-white/[0.12] shadow-xs'
                                  : 'hover:bg-stone-900/[0.035] dark:hover:bg-white/[0.04]'
                              }`}
                            >
                              <div className="relative shrink-0 mt-0.5">
                                {renderMemberAvatar(otherId, otherName, 'w-9 h-9 text-sm')}
                              </div>

                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-sm truncate ${
                                      readState.isUnreadForMe
                                        ? 'font-semibold text-stone-950 dark:text-white'
                                        : 'font-medium text-stone-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {otherName}
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {readState.isUnreadForMe && (
                                      <span
                                        aria-label="Message non lu"
                                        className="w-2 h-2 rounded-full bg-stone-950 dark:bg-sky-400 shrink-0"
                                      />
                                    )}
                                    <span className="text-[11px] text-stone-400 dark:text-slate-500 whitespace-nowrap tabular-nums">
                                      {ex.status === 'archived'
                                        ? 'Archivée'
                                        : formatFrenchDate(ex.updatedAt?.toDate() ?? null)}
                                    </span>
                                  </div>
                                </div>

                                <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate pr-8">
                                  {isDirect ? 'Discussion directe' : ex.storyTitle}
                                </p>

                                <div className="flex items-center gap-1 min-w-0 pr-8">
                                  {isLastFromMe &&
                                    (readState.isLastMineSeen ? (
                                      <CheckCheck
                                        aria-label="Vu"
                                        className="w-3.5 h-3.5 text-stone-700 dark:text-sky-400 shrink-0"
                                      />
                                    ) : (
                                      <Check
                                        aria-label="Envoyé"
                                        className="w-3 h-3 text-stone-400 dark:text-slate-500 shrink-0"
                                      />
                                    ))}
                                  <p
                                    className={`text-xs truncate ${
                                      readState.isUnreadForMe
                                        ? 'font-medium text-stone-900 dark:text-slate-100'
                                        : 'text-stone-600 dark:text-slate-300/80'
                                    }`}
                                  >
                                    {ex.lastMessagePreview || 'Conversation ouverte'}
                                  </p>
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                cancelLongPress();
                                setConfirmDeleteSidebarId(ex.exchangeId);
                              }}
                              aria-label={`Supprimer la conversation avec ${otherName}`}
                              title="Supprimer cette conversation"
                              className="absolute right-2 bottom-2.5 p-1.5 rounded-full text-stone-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 opacity-85 lg:opacity-0 lg:group-hover/row:opacity-100 focus:opacity-100 transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {relationshipEntriesForTab
                    .filter(
                      (rel) =>
                        !filteredSidebarExchanges.some(
                          (ex) =>
                            ex.initiatorId === rel.targetUserId ||
                            ex.recipientId === rel.targetUserId
                        )
                    )
                    .map((rel) => (
                      <div
                        key={rel.targetUserId}
                        className="mx-2 my-0.5 px-3 py-3 rounded-xl flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {renderMemberAvatar(rel.targetUserId, rel.targetName, 'w-8 h-8 text-xs')}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                              {rel.targetName}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-slate-400">
                              {rel.relation === 'blocked' ? 'Membre bloqué' : 'Pas intéressé'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={() =>
                            void handleSetRelation(rel.targetUserId, rel.targetName, null)
                          }
                          className="min-h-[32px] px-3 py-1 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white dark:bg-white/[0.06] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 whitespace-nowrap shrink-0 transition-colors"
                        >
                          {rel.relation === 'blocked' ? 'Débloquer' : 'Rétablir'}
                        </button>
                      </div>
                    ))}
                </>
              )}

              {hasMoreExchanges && onLoadMoreExchanges && (sidebarTab === 'active' || sidebarTab === 'archived') && (
                <div className="px-3 py-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMoreExchanges}
                    onClick={onLoadMoreExchanges}
                    className="w-full min-h-[34px] px-3 py-1.5 text-[11px] font-medium text-stone-700 dark:text-slate-200 bg-white dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.08] rounded-xl hover:border-stone-400 disabled:opacity-60 transition-colors"
                  >
                    {loadingMoreExchanges ? 'Chargement…' : 'Charger plus de conversations'}
                  </button>
                </div>
              )}
            </div>

            {filteredSidebarExchanges.length > 0 && (
              <div className="px-4 py-2 border-t border-stone-200/50 dark:border-white/[0.05] text-[11px] text-stone-400 dark:text-slate-500 text-center shrink-0">
                Maintenez une discussion pour l’aperçu en bulle
              </div>
            )}
          </aside>

          {/* Right Pane: Active Thread */}
          <section
            className={`${
              mobilePane === 'thread' ? 'flex' : 'hidden lg:flex'
            } flex-1 min-w-0 flex-col min-h-0 bg-white/60 dark:bg-[#0D1018]`}
          >
            {activeExchange ? (
              <div
                key={activeExchange.exchangeId}
                className="flex-1 min-h-0 flex flex-col lisiere-inbox-thread-enter"
              >
                {/* Calm Frosted Thread Header */}
                <div className="px-4 sm:px-6 py-3.5 border-b border-stone-200/70 dark:border-white/[0.06] shrink-0 space-y-2.5 bg-white/85 dark:bg-[#10131C]/90 backdrop-blur-md">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setMobilePane('list')}
                        aria-label="Revenir à la liste des conversations"
                        className="lg:hidden min-h-[38px] min-w-[38px] rounded-full text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] inline-flex items-center justify-center shrink-0 transition-colors"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => activeOtherId && onOpenMemberWall(activeOtherId)}
                        aria-label={`Voir le profil de ${activeOtherName}`}
                        className="shrink-0 rounded-full hover:opacity-85 transition-opacity"
                      >
                        {renderMemberAvatar(
                          activeOtherId ?? undefined,
                          activeOtherName || 'M',
                          'w-9 h-9 text-sm'
                        )}
                      </button>

                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => activeOtherId && onOpenMemberWall(activeOtherId)}
                          className="font-display text-base sm:text-lg font-medium text-stone-900 dark:text-slate-100 hover:underline truncate block text-left"
                        >
                          {activeOtherName}
                        </button>
                        <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                          {isDirectExchange ? (
                            <span>
                              Conversation directe ·{' '}
                              {activeExchange.status === 'active' ? 'Active' : 'Archivée'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 max-w-full">
                              <button
                                type="button"
                                onClick={() => onOpenStoryById(activeExchange.storyId)}
                                className="hover:text-stone-900 dark:hover:text-white hover:underline truncate text-left"
                              >
                                À propos de « {activeExchange.storyTitle} »
                              </button>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">
                                {activeExchange.status === 'active' ? 'Active' : 'Archivée'}
                              </span>
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Whisper-Quiet Ghost Actions */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowThreadSearch((prev) => !prev)}
                        aria-expanded={showThreadSearch}
                        aria-label="Rechercher un mot dans la conversation"
                        title="Rechercher dans la conversation"
                        className={`min-h-[38px] min-w-[38px] sm:px-3 rounded-full text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                          showThreadSearch
                            ? 'bg-stone-950 dark:bg-white text-white dark:text-stone-950'
                            : 'text-stone-500 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <Search className="w-4 h-4" />
                        <span className="hidden sm:inline">Rechercher</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteThread((prev) => !prev)}
                        aria-expanded={confirmDeleteThread}
                        aria-label="Supprimer cette conversation"
                        title="Supprimer la conversation"
                        className={`min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center transition-colors shrink-0 ${
                          confirmDeleteThread
                            ? 'bg-red-600 text-white'
                            : 'text-stone-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>

                      <div className="relative" ref={menuContainerRef}>
                        <button
                          type="button"
                          onClick={() => setThreadMenuOpen((prev) => !prev)}
                          aria-expanded={threadMenuOpen}
                          aria-haspopup="menu"
                          aria-label="Options de conversation"
                          title="Options"
                          className={`min-h-[38px] min-w-[38px] rounded-full inline-flex items-center justify-center transition-colors ${
                            threadMenuOpen
                              ? 'bg-stone-900/[0.07] dark:bg-white/[0.10] text-stone-950 dark:text-white'
                              : 'text-stone-500 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                          }`}
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {threadMenuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#131724] border border-stone-200/90 dark:border-white/[0.10] rounded-2xl shadow-xl py-1.5 z-30 text-xs"
                          >
                            {activeOtherId && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setThreadMenuOpen(false);
                                  onOpenMemberWall(activeOtherId);
                                }}
                                className="w-full px-3.5 py-2.5 text-left text-stone-800 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center gap-2.5 transition-colors"
                              >
                                <UserIcon className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                                <span>Voir le profil de {activeOtherName}</span>
                              </button>
                            )}

                            {!isDirectExchange && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setThreadMenuOpen(false);
                                  onOpenStoryById(activeExchange.storyId);
                                }}
                                className="w-full px-3.5 py-2.5 text-left text-stone-800 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center gap-2.5 transition-colors"
                              >
                                <BookOpen className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                                <span>Lire le récit associé</span>
                              </button>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              disabled={statusBusy}
                              onClick={() => void handleToggleArchive()}
                              className="w-full px-3.5 py-2.5 text-left text-stone-800 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center gap-2.5 disabled:opacity-50 transition-colors"
                            >
                              {activeExchange.status === 'active' ? (
                                <>
                                  <Archive className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                                  <span>Archiver la conversation</span>
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                                  <span>Rouvrir la conversation</span>
                                </>
                              )}
                            </button>

                            {activeOtherId && activeOtherName && (
                              <>
                                <div className="my-1 border-t border-stone-200/60 dark:border-white/[0.06]" />

                                <button
                                  type="button"
                                  role="menuitem"
                                  disabled={relBusy}
                                  onClick={() =>
                                    void handleSetRelation(
                                      activeOtherId,
                                      activeOtherName,
                                      isNotInterested ? null : 'not_interested'
                                    )
                                  }
                                  className="w-full px-3.5 py-2.5 text-left text-stone-800 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center gap-2.5 disabled:opacity-50 transition-colors"
                                >
                                  <EyeOff className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                                  <span>
                                    {isNotInterested
                                      ? 'Retirer « Pas intéressé »'
                                      : 'Marquer en « Pas intéressé »'}
                                  </span>
                                </button>

                                {isBlocked ? (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    disabled={relBusy}
                                    onClick={() =>
                                      void handleSetRelation(activeOtherId, activeOtherName, null)
                                    }
                                    className="w-full px-3.5 py-2.5 text-left text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 disabled:opacity-50 transition-colors"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Débloquer {activeOtherName}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setThreadMenuOpen(false);
                                      setConfirmBlockMember(true);
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 transition-colors"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Bloquer {activeOtherName}</span>
                                  </button>
                                )}

                                {onOpenReport && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setThreadMenuOpen(false);
                                      const latestFromOther = [...visibleMessages]
                                        .reverse()
                                        .find((m) => m.senderId === activeOtherId);
                                      onOpenReport({
                                        targetUserId: activeOtherId,
                                        targetUserName: activeOtherName,
                                        targetType: 'private_message',
                                        targetId:
                                          latestFromOther?.messageId || activeExchange.exchangeId,
                                        targetContextId: activeExchange.exchangeId,
                                        targetExcerpt:
                                          latestFromOther?.content ||
                                          activeExchange.lastMessagePreview ||
                                          '',
                                        targetSummaryLabel: `Signaler ${activeOtherName}`,
                                      });
                                    }}
                                    className="w-full px-3.5 py-2.5 text-left text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 transition-colors"
                                  >
                                    <Flag className="w-3.5 h-3.5" />
                                    <span>Signaler ce membre</span>
                                  </button>
                                )}
                              </>
                            )}

                            <div className="my-1 border-t border-stone-200/60 dark:border-white/[0.06]" />

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setThreadMenuOpen(false);
                                setConfirmDeleteThread(true);
                              }}
                              className="w-full px-3.5 py-2.5 text-left text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2.5 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Supprimer la conversation</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Confirmation Banner: Delete Thread */}
                  {confirmDeleteThread && (
                    <div className="p-3 bg-red-50/90 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-red-950 dark:text-red-200">
                      <span>Retirer cette conversation de votre boîte de réception ?</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={statusBusy}
                          onClick={() => void handleHideConversation()}
                          className="px-3.5 py-1.5 rounded-full bg-red-700 text-white font-medium hover:bg-red-800"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteThread(false)}
                          className="px-2.5 py-1.5 text-stone-700 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Confirmation Banner: Block Member */}
                  {confirmBlockMember && activeOtherId && activeOtherName && !isBlocked && (
                    <div className="p-3 bg-red-50/90 dark:bg-red-950/40 border border-red-200/80 dark:border-red-800/60 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-red-950 dark:text-red-200">
                      <span>
                        Bloquer <strong>{activeOtherName}</strong> empêchera tout futur message privé dans les deux sens.
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={relBusy}
                          onClick={() =>
                            void handleSetRelation(activeOtherId, activeOtherName, 'blocked')
                          }
                          className="px-3.5 py-1.5 rounded-full bg-red-800 text-white font-medium hover:bg-red-900"
                        >
                          Confirmer le blocage
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmBlockMember(false)}
                          className="px-2.5 py-1.5 text-stone-700 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}

                  {/* In-Conversation Word Search Bar */}
                  {showThreadSearch && (
                    <div className="p-2.5 bg-[#FAF8F5] dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.08] rounded-xl flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[160px]">
                        <Search className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="search"
                          autoFocus
                          value={threadSearchQuery}
                          onChange={(e) => setThreadSearchQuery(e.target.value)}
                          placeholder="Rechercher un mot dans la conversation…"
                          aria-label="Rechercher un mot dans la conversation"
                          className="w-full min-h-[34px] pl-8 pr-3 py-1 bg-white dark:bg-[#080A0F]/80 border border-stone-200/80 dark:border-white/[0.08] rounded-lg text-xs text-stone-900 dark:text-slate-100 focus:outline-none focus:border-stone-400 dark:focus:border-white/25"
                        />
                      </div>

                      {normalizedSearch && (
                        <div className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-300 tabular-nums">
                          <span>
                            {matchedMessageIds.length === 0
                              ? '0 résultat'
                              : `${Math.min(focusedMatchIdx + 1, matchedMessageIds.length)} / ${
                                  matchedMessageIds.length
                                }`}
                          </span>
                          <button
                            type="button"
                            disabled={matchedMessageIds.length === 0}
                            onClick={() => stepMatch(-1)}
                            aria-label="Occurrence précédente"
                            className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-full border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-white/[0.04] hover:border-stone-400 disabled:opacity-40"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={matchedMessageIds.length === 0}
                            onClick={() => stepMatch(1)}
                            aria-label="Occurrence suivante"
                            className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded-full border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-white/[0.04] hover:border-stone-400 disabled:opacity-40"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setFilterToMatches((prev) => !prev)}
                            className={`min-h-[30px] px-3 py-1 rounded-full border text-[11px] font-medium whitespace-nowrap ${
                              filterToMatches
                                ? 'bg-stone-950 dark:bg-white text-white dark:text-stone-950 border-transparent'
                                : 'bg-white dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 border-stone-200/80 dark:border-white/[0.08] hover:border-stone-400'
                            }`}
                          >
                            {filterToMatches ? 'Tout voir' : 'Filtrer'}
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setThreadSearchQuery('');
                          setFilterToMatches(false);
                          setShowThreadSearch(false);
                        }}
                        aria-label="Fermer la recherche"
                        className="p-1.5 rounded-full text-stone-400 hover:text-stone-900 dark:hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Status Notice when Blocked or Not Interested */}
                  {(isBlocked || isNotInterested) && activeOtherId && activeOtherName && (
                    <div
                      className={`px-3.5 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                        isBlocked
                          ? 'bg-red-50/90 dark:bg-red-950/35 border-red-200/80 dark:border-red-800/60 text-red-950 dark:text-red-200'
                          : 'bg-stone-100/90 dark:bg-white/[0.05] border-stone-200/80 dark:border-white/[0.08] text-stone-800 dark:text-slate-200'
                      }`}
                    >
                      <span>
                        {isBlocked
                          ? `Vous avez bloqué ${activeOtherName}. Les messages privés sont désactivés.`
                          : `${activeOtherName} est marqué(e) en « Pas intéressé ».`}
                      </span>
                      <button
                        type="button"
                        disabled={relBusy}
                        onClick={() => void handleSetRelation(activeOtherId, activeOtherName, null)}
                        className="font-medium underline whitespace-nowrap"
                      >
                        {isBlocked ? 'Débloquer' : 'Rétablir'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Serene Scrollable Message Stream */}
                <div
                  ref={threadContainerRef}
                  className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-6 bg-[#FAF8F5]/85 dark:bg-[#080A0F]/90"
                >
                  {!messagesLoaded ? (
                    <p className="text-sm text-stone-400 dark:text-slate-500 italic text-center py-12">
                      Chargement de la conversation…
                    </p>
                  ) : displayedMessages.length === 0 ? (
                    <p className="text-sm text-stone-400 dark:text-slate-500 italic text-center py-12">
                      {normalizedSearch
                        ? `Aucun message ne contient « ${threadSearchQuery} ».`
                        : 'Aucun message affiché dans cette conversation.'}
                    </p>
                  ) : (
                    <>
                      {canLoadOlderMsgs && !filterToMatches && (
                        <div className="flex justify-center pb-4">
                          <button
                            type="button"
                            disabled={loadingOlderMsgs}
                            onClick={() => void handleLoadOlderMessages()}
                            className="min-h-[32px] px-3.5 py-1 text-xs font-medium text-stone-700 dark:text-slate-200 bg-white dark:bg-[#131724] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 disabled:opacity-60 transition-colors"
                          >
                            {loadingOlderMsgs
                              ? 'Chargement…'
                              : 'Charger les messages précédents'}
                          </button>
                        </div>
                      )}
                      {displayedMessages.map((msg, idx) => {
                      const prev = idx > 0 ? displayedMessages[idx - 1] : null;
                      const prevMs = prev ? getMsgTimestampMs(prev) : 0;
                      const curMs = getMsgTimestampMs(msg);
                      const isGroupedWithPrev = Boolean(
                        prev &&
                          prev.senderId === msg.senderId &&
                          prevMs > 0 &&
                          curMs > 0 &&
                          curMs - prevMs < CLUSTER_GAP_MS
                      );

                      const isMine = msg.senderId === user.uid;
                      const isFocused = focusedMessageId === msg.messageId;
                      const isConfirmingDel = confirmDeleteMsgId === msg.messageId;
                      const isBusyDel = deletingMsgId === msg.messageId;

                      const showSeenReceipt =
                        isMine && lastSeenOutgoingMsgId === msg.messageId;
                      const isVeryLastUnseenMine =
                        isMine &&
                        !showSeenReceipt &&
                        latestOverallMessage?.messageId === msg.messageId;

                      return (
                        <div
                          key={msg.messageId}
                          data-msg-id={msg.messageId}
                          className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                            idx === 0 ? '' : isGroupedWithPrev ? 'mt-1.5' : 'mt-5'
                          }`}
                        >
                          {!isGroupedWithPrev && (
                            <div className="flex items-center gap-1.5 text-[11px] text-stone-400 dark:text-slate-500 mb-1.5 px-1">
                              <span className="font-medium text-stone-600 dark:text-slate-300">
                                {isMine ? 'Vous' : msg.senderName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatFrenchDate(msg.createdAt?.toDate() ?? null)}
                              </span>
                            </div>
                          )}

                          <div
                            className={`flex items-end gap-1.5 max-w-[90%] sm:max-w-[78%] ${
                              isMine ? 'flex-row-reverse' : 'flex-row'
                            }`}
                          >
                            <div
                              className={`px-4 py-2.5 rounded-[20px] text-[14px] leading-relaxed whitespace-pre-line border transition-shadow ${
                                isMine
                                  ? 'bg-stone-900 text-[#FAF8F5] border-stone-900/90 dark:bg-[#1C2538] dark:text-slate-100 dark:border-white/[0.10] rounded-br-[6px]'
                                  : 'bg-white text-stone-800 border-stone-200/80 dark:bg-[#131724] dark:text-slate-200 dark:border-white/[0.07] rounded-bl-[6px]'
                              } ${isFocused ? 'ring-2 ring-amber-400' : ''}`}
                            >
                              {(() => {
                                const cleanText = stripSharedStoryUrlFromText(msg.content);
                                return (
                                  <>
                                    {cleanText && (
                                      <span>
                                        {renderHighlightedText(
                                          cleanText,
                                          threadSearchQuery,
                                          isFocused
                                        )}
                                      </span>
                                    )}
                                    <SharedStoryPreviewCard
                                      content={msg.content}
                                      stories={stories}
                                      onReadStory={onReadStory}
                                      onOpenStoryById={onOpenStoryById}
                                      isMineBubble={isMine}
                                    />
                                  </>
                                );
                              })()}
                            </div>

                            {/* Quiet Action Controls alongside bubble */}
                            <div className="flex items-center gap-0.5 shrink-0 pb-1 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              {isMine ? (
                                !isConfirmingDel && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMsgId(msg.messageId)}
                                    aria-label="Supprimer ce message"
                                    title="Supprimer ce message"
                                    className="p-1.5 rounded-full text-stone-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusyDel}
                                    onClick={() => void handleHideMsgForMe(msg)}
                                    aria-label="Supprimer pour moi"
                                    title="Supprimer pour moi"
                                    className="p-1.5 rounded-full text-stone-400 dark:text-slate-500 hover:text-stone-800 dark:hover:text-slate-200 hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                  {onOpenReport && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenReport({
                                          targetUserId: msg.senderId,
                                          targetUserName: msg.senderName,
                                          targetType: 'private_message',
                                          targetId: msg.messageId,
                                          targetContextId: activeExchange.exchangeId,
                                          targetExcerpt: msg.content,
                                          targetSummaryLabel: `Signaler un message de ${msg.senderName}`,
                                        })
                                      }
                                      aria-label="Signaler ce message"
                                      title="Signaler ce message"
                                      className="p-1.5 rounded-full text-stone-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                    >
                                      <Flag className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {/* Read Receipt ("Vu" / "Envoyé") */}
                          {showSeenReceipt && (
                            <div className="mt-1 px-1 inline-flex items-center gap-1 text-[11px] text-stone-500 dark:text-slate-400 tabular-nums">
                              <CheckCheck className="w-3.5 h-3.5 text-stone-700 dark:text-sky-400 shrink-0" />
                              <span>
                                {activeReadState?.otherReadTs
                                  ? `Vu · ${formatFrenchDate(activeReadState.otherReadTs.toDate())}`
                                  : 'Vu'}
                              </span>
                            </div>
                          )}

                          {isVeryLastUnseenMine && (
                            <div className="mt-1 px-1 inline-flex items-center gap-1 text-[11px] text-stone-400 dark:text-slate-500">
                              <Check className="w-3 h-3 shrink-0" />
                              <span>{curMs === 0 ? 'Envoi…' : 'Envoyé'}</span>
                            </div>
                          )}

                          {isMine && isConfirmingDel && (
                            <div className="mt-1.5 inline-flex items-center gap-2 text-[11px] bg-white dark:bg-[#131724] border border-red-200 dark:border-red-800/60 rounded-full px-3 py-1">
                              <span className="text-red-800 dark:text-red-300">
                                Supprimer pour tous ?
                              </span>
                              <button
                                type="button"
                                disabled={isBusyDel}
                                onClick={() => void handleDeleteOwnMsg(msg)}
                                className="font-semibold text-red-700 dark:text-red-400 hover:underline"
                              >
                                {isBusyDel ? 'Suppression…' : 'Confirmer'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMsgId(null)}
                                className="text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white"
                              >
                                Annuler
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    </>
                  )}
                  <div ref={endRef} />
                </div>

                {/* Contextual Post-Message-Deletion / Empty-Thread Conversation Delete Prompt */}
                {(promptDeleteAfterMsgRemoval ||
                  (messagesLoaded && visibleMessages.length === 0 && !normalizedSearch)) && (
                  <div className="px-4 sm:px-6 py-2.5 border-t border-stone-200/70 dark:border-white/[0.06] bg-[#FAF8F5] dark:bg-[#111521] flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
                    <span className="text-stone-700 dark:text-slate-300">
                      {visibleMessages.length === 0
                        ? 'Plus aucun message visible ici. Supprimer la conversation de votre fil ?'
                        : 'Message retiré. Voulez-vous aussi supprimer toute la conversation de votre fil ?'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={statusBusy}
                        onClick={() => void handleHideConversation(activeExchange)}
                        className="min-h-[32px] px-3.5 py-1 rounded-full bg-red-700 text-white font-medium hover:bg-red-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{statusBusy ? 'Suppression…' : 'Supprimer la conversation'}</span>
                      </button>
                      {promptDeleteAfterMsgRemoval && visibleMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPromptDeleteAfterMsgRemoval(false)}
                          className="min-h-[32px] px-2.5 py-1 rounded-full text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white whitespace-nowrap transition-colors"
                        >
                          Garder
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Integrated Minimalist Composer Dock */}
                {isBlocked ? (
                  <div className="p-4 border-t border-stone-200/70 dark:border-white/[0.06] bg-red-50/70 dark:bg-red-950/30 text-center text-xs text-red-900 dark:text-red-200 shrink-0">
                    Vous avez bloqué ce membre. Utilisez « Options → Débloquer » pour reprendre la conversation.
                  </div>
                ) : activeExchange.status === 'active' ? (
                  <form
                    onSubmit={handleSend}
                    className="px-3.5 sm:px-6 py-3.5 border-t border-stone-200/70 dark:border-white/[0.06] bg-white/90 dark:bg-[#10131C]/95 space-y-2 shrink-0"
                  >
                    <div className="flex items-end gap-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] focus-within:border-stone-400 dark:focus-within:border-white/25 rounded-2xl px-3.5 py-2 transition-colors">
                      <textarea
                        rows={2}
                        maxLength={FIELD_LIMITS.messageContent.max}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSend(e);
                          }
                        }}
                        placeholder="Écrire un message… (Entrée pour envoyer)"
                        aria-label="Écrire votre message privé"
                        className="flex-1 min-w-0 py-1 bg-transparent text-sm text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none resize-none leading-relaxed"
                      />
                      <button
                        type="submit"
                        disabled={sending || !draft.trim()}
                        aria-label="Envoyer le message"
                        className="min-h-[38px] min-w-[38px] sm:px-4 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 disabled:opacity-30 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-opacity whitespace-nowrap shrink-0 mb-0.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Envoyer</span>
                      </button>
                    </div>
                    {error && (
                      <p role="alert" className="text-xs text-red-700 dark:text-red-400 px-1">
                        {error}
                      </p>
                    )}
                  </form>
                ) : (
                  <div className="p-4 border-t border-stone-200/70 dark:border-white/[0.06] bg-[#FAF8F5] dark:bg-[#0B0E16] text-center text-xs text-stone-500 dark:text-slate-400 shrink-0">
                    Cette conversation est archivée. Rouvrez-la via « Options » pour reprendre l’échange.
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
                <div className="w-11 h-11 rounded-full bg-stone-900/[0.05] dark:bg-white/[0.06] flex items-center justify-center">
                  <MessageCircle className="w-5 h-5 text-stone-400 dark:text-slate-500" />
                </div>
                <p className="text-sm text-stone-500 dark:text-slate-400">
                  Sélectionnez une conversation dans la liste à gauche.
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* iPhone-style Long-Press Peek Bubble Overlay (Read-Only, does NOT mark as read) */}
      {peekExchange && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Aperçu de la conversation avec ${peekOtherName}`}
          onClick={() => setPeekExchange(null)}
          className="fixed inset-0 z-50 bg-stone-950/30 dark:bg-black/65 backdrop-blur-md flex items-center justify-center p-4 lisiere-peek-backdrop-enter"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md flex flex-col gap-3 lisiere-peek-bubble-enter"
          >
            {/* Floating Peek Message Bubble Card */}
            <div className="rounded-[28px] border border-stone-200/90 dark:border-white/[0.12] bg-[#FAF8F5]/95 dark:bg-[#10131C]/95 backdrop-blur-2xl shadow-[0_24px_60px_-15px_rgba(28,25,23,0.28)] dark:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.75)] overflow-hidden">
              {/* Peek Header */}
              <div className="px-4 py-3.5 border-b border-stone-200/70 dark:border-white/[0.07] flex items-center justify-between gap-3 bg-white/80 dark:bg-[#131724]/85">
                <div className="flex items-center gap-3 min-w-0">
                  {renderMemberAvatar(
                    peekOtherId ?? undefined,
                    peekOtherName || 'M',
                    'w-9 h-9 text-sm'
                  )}
                  <div className="min-w-0">
                    <p className="font-display text-base font-medium text-stone-950 dark:text-white truncate">
                      {peekOtherName}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                      {peekExchange.kind === 'direct' || peekExchange.storyId === 'direct'
                        ? 'Discussion directe'
                        : peekExchange.storyTitle}
                      {' · '}
                      {peekReadState?.isUnreadForMe
                        ? 'Non lu'
                        : peekExchange.lastSenderId === user.uid
                          ? peekReadState?.isLastMineSeen
                            ? 'Vu'
                            : 'Envoyé'
                          : 'Lu'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPeekExchange(null)}
                  aria-label="Fermer l’aperçu"
                  className="w-8 h-8 rounded-full text-stone-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Peek Message Stream (Last 6 messages) */}
              <div className="max-h-[300px] overflow-y-auto px-4 py-4 space-y-2.5 bg-[#FAF8F5]/85 dark:bg-[#080A0F]/80">
                {!peekLoaded ? (
                  <p className="text-xs text-stone-400 dark:text-slate-500 italic text-center py-8">
                    Chargement de l’aperçu…
                  </p>
                ) : peekMessages.length === 0 ? (
                  <p className="text-xs text-stone-400 dark:text-slate-500 italic text-center py-8">
                    Aucun message dans cette conversation.
                  </p>
                ) : (
                  peekMessages.map((m) => {
                    const mine = m.senderId === user.uid;
                    const cleanBody =
                      stripSharedStoryUrlFromText(m.content) || 'Récit partagé dans la passerelle';
                    return (
                      <div
                        key={m.messageId}
                        className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[84%] px-3.5 py-2 rounded-[18px] text-[13px] leading-relaxed whitespace-pre-line border ${
                            mine
                              ? 'bg-stone-900 text-[#FAF8F5] border-stone-900/90 dark:bg-[#1C2538] dark:text-slate-100 dark:border-white/[0.10] rounded-br-[5px]'
                              : 'bg-white text-stone-800 border-stone-200/80 dark:bg-[#131724] dark:text-slate-200 dark:border-white/[0.07] rounded-bl-[5px]'
                          }`}
                        >
                          {cleanBody}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={peekEndRef} />
              </div>
            </div>

            {/* Detached iOS-style Quick Actions Menu */}
            <div className="rounded-[20px] border border-stone-200/85 dark:border-white/[0.10] bg-white/95 dark:bg-[#131724]/95 backdrop-blur-xl shadow-xl divide-y divide-stone-200/60 dark:divide-white/[0.06] overflow-hidden text-sm">
              <button
                type="button"
                onClick={() => {
                  const targetId = peekExchange.exchangeId;
                  setPeekExchange(null);
                  onSelectExchange(targetId);
                  setMobilePane('thread');
                }}
                className="w-full px-4 py-3 text-left font-medium text-stone-950 dark:text-white hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center justify-between transition-colors"
              >
                <span>Ouvrir la discussion</span>
                <MessageCircle className="w-4 h-4 text-stone-500 dark:text-slate-400" />
              </button>

              {peekOtherId && (
                <button
                  type="button"
                  onClick={() => {
                    const memberId = peekOtherId;
                    setPeekExchange(null);
                    onOpenMemberWall(memberId);
                  }}
                  className="w-full px-4 py-3 text-left text-stone-800 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center justify-between transition-colors"
                >
                  <span>Voir le profil de {peekOtherName}</span>
                  <UserIcon className="w-4 h-4 text-stone-500 dark:text-slate-400" />
                </button>
              )}

              {confirmDeletePeek ? (
                <div className="px-4 py-3 bg-red-50/90 dark:bg-red-950/35 flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-red-900 dark:text-red-200">
                    Retirer de votre boîte ?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleHideConversation(peekExchange)}
                      className="min-h-[30px] px-3 py-1 rounded-full bg-red-700 text-white font-medium hover:bg-red-800 disabled:opacity-50"
                    >
                      {statusBusy ? '…' : 'Confirmer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePeek(false)}
                      className="min-h-[30px] px-2.5 py-1 text-stone-700 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePeek(true)}
                  className="w-full px-4 py-3 text-left text-red-700 dark:text-red-400 hover:bg-red-50/70 dark:hover:bg-red-950/35 flex items-center justify-between transition-colors"
                >
                  <span>Supprimer la conversation</span>
                  <Trash2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setPeekExchange(null)}
                className="w-full px-4 py-3 text-left text-stone-500 dark:text-slate-400 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.05] flex items-center justify-between transition-colors"
              >
                <span>Fermer sans marquer comme lu</span>
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
