import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  AudioLines,
  Bookmark,
  BookOpen,
  CarFront,
  Check,
  Clock,
  Copy,
  Disc3,
  Edit3,
  Eye,
  EyeOff,
  Feather,
  Flag,
  Headphones,
  Heart,
  HelpCircle,
  Highlighter,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Maximize2,
  MessageCircle,
  MessageSquareOff,
  Minimize2,
  Music2,
  Pause,
  Play,
  Plus,
  Quote,
  Repeat2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  SmilePlus,
  Star,
  Trash2,
  Unlock,
  User as UserIcon,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  checkLocalContentHygiene,
  evaluateNovelChapterLength,
  evaluateStoryFormatCompliance,
  getStoryAgeAccessBlockReason,
  isAdult18Story,
  shouldShowMatureWarning,
} from '../lib/contentRegulation';
import { buildEngagementBadgesByUser } from '../lib/memberBadges';
import { checkNovelPlagiarism } from '../lib/plagiarismCheck';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import { recordRecentRead } from '../lib/recentReads';
import { parseMusicSource } from '../lib/storageService';
import {
  getStoryCapsuleState,
  getUnlockedRiddleStoryIds,
  markRiddleStoryUnlocked,
  PASSAGE_EMOTIONS,
  PASSAGE_EMOTION_MAP,
  verifyRiddleAnswer,
} from '../lib/storySecrets';
import { AppModal } from './AppModal';
import { LisiereSelect } from './LisiereSelect';
import {
  AdultPreventionFlagsRow,
  MatureContentBadge,
} from './MatureContentBadge';
import { AudioListeningScreen } from './AudioListeningScreen';
import { AudioReadingSetupModal } from './AudioReadingSetupModal';
import {
  ChapterMusicThemePicker,
  ChapterThemeMusicSelection,
} from './ChapterMusicThemePicker';
import { QuoteCardDraft, QuoteCardModal } from './QuoteCardModal';
import {
  AudioDescriptionContext,
  ReadingAudioDescriptionBar,
  useStoryAudioDescription,
} from './ReadingAudioDescriptionBar';
import { ReadingMusicPanel, useReadingAudioEngine } from './ReadingMusicPanel';
import type { ReportDraft } from './ReportModal';
import { RoleBadgesRow } from './RoleBadge';
import { TaggedMembersRow } from './TaggedMembersRow';
import { NovelCoverArt } from './NovelCoverArt';
import {
  addStoryChapter,
  addStoryEcho,
  buildExchangeId,
  buildPassageReactionId,
  claimAnonymousStory,
  createExchangeWithFirstMessage,
  createStoryQuote,
  deletePassageReaction,
  deleteStoryEcho,
  deleteStoryQuote,
  fetchPublicProfile,
  formatFriendlyFirestoreError,
  formatLocalDateKey,
  recordStoryView,
  runAutomatedContentBotGuard,
  submitPlagiarismReport,
  subscribeToStoryChapters,
  subscribeToStoryEchoes,
  subscribeToStoryPassageReactions,
  subscribeToUserResonance,
  toggleFavoriteAuthor,
  toggleStoryResonance,
  updateNovelSeriesStatus,
  updateProfileCommentsDisabled,
  updateStoryVisibility,
  updateUserAgeProfile,
  upsertPassageReaction,
} from '../lib/storyService';
import {
  ACCENT_TONE_PALETTES,
  formatFrenchDate,
  NOVEL_GENRE_LABELS,
  RELEASE_CADENCE_LABELS,
  SERIES_STATUS_LABELS,
  THEME_MAP,
} from '../lib/themes';
import {
  buildLinkedInShareUrl,
  buildSocialShareTargets,
} from '../lib/storyShare';
import {
  Chapter,
  CustomSalon,
  Echo,
  Exchange,
  FIELD_LIMITS,
  PassageReaction,
  PassageReactionEmotion,
  PlagiarismReportReason,
  PredefinedSalonModerator,
  PublicProfile,
  SeriesStatus,
  Story,
  StoryQuote,
  StoryThemeId,
} from '../types/story';

interface StoryReaderModalProps {
  story: Story | null;
  onClose: () => void;
  existingExchanges: Exchange[];
  existingStories?: Story[];
  customSalons?: CustomSalon[];
  userQuotes?: StoryQuote[];
  discoverableProfiles?: PublicProfile[];
  hiddenUserIds?: Set<string>;
  adminUserIds?: Set<string>;
  moderatorsBySalon?: Record<StoryThemeId, PredefinedSalonModerator[]>;
  isBookmarked?: boolean;
  isReposted?: boolean;
  onToggleBookmark?: (story: Story) => void;
  onOpenRepost?: (story: Story) => void;
  onOpenExchange: (exchangeId: string) => void;
  onOpenMemberWall: (userId: string) => void;
  onEnterSalon?: (salonId: StoryThemeId) => void;
  onEnterCustomSalon?: (customSalonId: string) => void;
  onOpenPeleMele?: () => void;
  onOpenReport?: (draft: ReportDraft) => void;
  onOpenAgeSettings?: () => void;
  onEditStory?: (story: Story) => void;
  onStoryClaimed?: (authorName: string) => void;
  onShareStory?: (story: Story) => void;
  onReaderAudioActiveChange?: (active: boolean) => void;
}

export function StoryReaderModal({
  story,
  onClose,
  existingExchanges,
  existingStories = [],
  customSalons = [],
  userQuotes = [],
  discoverableProfiles = [],
  hiddenUserIds,
  adminUserIds,
  moderatorsBySalon,
  isBookmarked = false,
  isReposted = false,
  onToggleBookmark,
  onOpenRepost,
  onOpenExchange,
  onOpenMemberWall,
  onEnterSalon,
  onEnterCustomSalon,
  onOpenPeleMele,
  onOpenReport,
  onOpenAgeSettings,
  onEditStory,
  onStoryClaimed,
  onShareStory,
  onReaderAudioActiveChange,
}: StoryReaderModalProps) {
  const { user, profile, viewerAge, favoriteAuthors, signInWithGoogle } = useAuth();
  const isGlobalAdmin = isModerationAdminEmail(user?.email);
  const storySalonModeratorIds = useMemo(() => {
    if (!story || story.customSalonId || !moderatorsBySalon) return new Set<string>();
    const mods = moderatorsBySalon[story.theme] ?? [];
    return new Set(mods.map((m) => m.userId));
  }, [story, moderatorsBySalon]);
  const [matureAcknowledged, setMatureAcknowledged] = useState(false);
  const [inlineAgeInput, setInlineAgeInput] = useState('');
  const [inlineAgeBusy, setInlineAgeBusy] = useState(false);
  const [inlineAgeError, setInlineAgeError] = useState<string | null>(null);
  const [favAuthorBusy, setFavAuthorBusy] = useState(false);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [quickShareFallbackNotice, setQuickShareFallbackNotice] = useState(false);
  const [confirmClaimAnon, setConfirmClaimAnon] = useState(false);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [privatizeBusy, setPrivatizeBusy] = useState(false);
  const [privatizeError, setPrivatizeError] = useState<string | null>(null);
  const [echoes, setEchoes] = useState<Echo[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0); // 0 = Chapitre 1 (story.content), >=1 = chapters[idx - 1]
  const [hasResonated, setHasResonated] = useState(false);
  const [authorProfile, setAuthorProfile] = useState<PublicProfile | null>(null);
  const [authorCommentsDisabled, setAuthorCommentsDisabled] = useState(false);
  const [commentsToggleBusy, setCommentsToggleBusy] = useState(false);
  const [fetchedProfilesByUserId, setFetchedProfilesByUserId] = useState<
    Record<string, PublicProfile | null>
  >({});
  const attemptedProfileFetchRef = React.useRef<Set<string>>(new Set());
  const lastRecordedReadKeyRef = React.useRef<string | null>(null);
  const [resonateBusy, setResonateBusy] = useState(false);
  const [resonateError, setResonateError] = useState<string | null>(null);

  const [echoText, setEchoText] = useState('');
  const [echoBusy, setEchoBusy] = useState(false);
  const [echoError, setEchoError] = useState<string | null>(null);

  const [showBridgeBox, setShowBridgeBox] = useState(false);
  const [bridgeMessage, setBridgeMessage] = useState('');
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [bridgeError, setBridgeError] = useState<string | null>(null);

  // Author chapter composer state
  const [showChapterForm, setShowChapterForm] = useState(false);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterContent, setChapterContent] = useState('');
  const [chapterNote, setChapterNote] = useState('');
  const [inlineChapterThemeTrack, setInlineChapterThemeTrack] =
    useState<ChapterThemeMusicSelection | null>(null);
  const [markCompleted, setMarkCompleted] = useState(false);
  const [chapterPlagiarismAttested, setChapterPlagiarismAttested] = useState(false);
  const [chapterBusy, setChapterBusy] = useState(false);
  const [chapterError, setChapterError] = useState<string | null>(null);
  const [statusToggleBusy, setStatusToggleBusy] = useState(false);
  const [statusToggleError, setStatusToggleError] = useState<string | null>(null);
  const [themeDecisionByKey, setThemeDecisionByKey] = useState<
    Record<string, 'accepted' | 'declined'>
  >({});

  // Reader anti-plagiarism reporting state (for public novels)
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState<PlagiarismReportReason>('oeuvre-publiee');
  const [reportDetails, setReportDetails] = useState('');
  const [reportRefUrl, setReportRefUrl] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitted, setReportSubmitted] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [zenTheme, setZenTheme] = useState<'paper' | 'sepia' | 'night'>(() => {
    try {
      const saved = window.localStorage.getItem('lisiere_zen_theme');
      if (saved === 'paper' || saved === 'sepia' || saved === 'night') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'paper';
  });
  const [zenFontSize, setZenFontSize] = useState<'sm' | 'md' | 'lg'>(() => {
    try {
      const saved = window.localStorage.getItem('lisiere_zen_size');
      if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'md';
  });
  const [zenFontFamily, setZenFontFamily] = useState<'serif' | 'sans'>(() => {
    try {
      const saved = window.localStorage.getItem('lisiere_zen_font');
      if (saved === 'serif' || saved === 'sans') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'serif';
  });
  const [showZenAppearance, setShowZenAppearance] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null);
  const storyParagraphsRef = React.useRef<HTMLDivElement | null>(null);
  const [showMusicPanel, setShowMusicPanel] = useState(false);
  const [showAudioDescriptionPanel, setShowAudioDescriptionPanel] = useState(false);
  const [showAudioSetupModal, setShowAudioSetupModal] = useState(false);
  const [audioSetupDefaultCar, setAudioSetupDefaultCar] = useState(false);
  const [showAudioScreen, setShowAudioScreen] = useState(false);
  const [paragraphFocusMode, setParagraphFocusMode] = useState(false);
  const [focusedParagraphIdx, setFocusedParagraphIdx] = useState<number | null>(null);
  const audioController = useReadingAudioEngine(Boolean(story));

  const [pendingSelection, setPendingSelection] = useState<{
    paragraphIndex: number;
    text: string;
    truncated: boolean;
  } | null>(null);
  const [activeQuotePopover, setActiveQuotePopover] = useState<StoryQuote | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteFeedback, setQuoteFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const [quoteCopiedId, setQuoteCopiedId] = useState<string | null>(null);
  const [showStoryQuotesDrawer, setShowStoryQuotesDrawer] = useState(false);
  const [quoteCardDraft, setQuoteCardDraft] = useState<QuoteCardDraft | null>(null);

  // Time capsules & secret riddle unlocks
  const [unlockedRiddleIds, setUnlockedRiddleIds] = useState<Set<string>>(() =>
    getUnlockedRiddleStoryIds()
  );
  const [riddleAttempt, setRiddleAttempt] = useState('');
  const [riddleChecking, setRiddleChecking] = useState(false);
  const [riddleError, setRiddleError] = useState<string | null>(null);
  const [showRiddleHint, setShowRiddleHint] = useState(false);

  // Paragraph-level passage micro-reactions & margin notes
  const [passageReactions, setPassageReactions] = useState<PassageReaction[]>([]);
  const [activePassageIdx, setActivePassageIdx] = useState<number | null>(null);
  const [selectedPassageEmotion, setSelectedPassageEmotion] =
    useState<PassageReactionEmotion>('touche');
  const [passageNoteDraft, setPassageNoteDraft] = useState('');
  const [passageReactionBusy, setPassageReactionBusy] = useState(false);
  const [passageReactionError, setPassageReactionError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('lisiere_zen_theme', zenTheme);
    } catch {
      // Ignore
    }
  }, [zenTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('lisiere_zen_size', zenFontSize);
    } catch {
      // Ignore
    }
  }, [zenFontSize]);

  useEffect(() => {
    try {
      window.localStorage.setItem('lisiere_zen_font', zenFontFamily);
    } catch {
      // Ignore
    }
  }, [zenFontFamily]);

  const currentStoryId = story?.storyId ?? null;

  const recalculateScrollProgress = React.useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 4) {
      setScrollProgress(100);
    } else {
      setScrollProgress(Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100)));
    }
  }, []);

  useEffect(() => {
    if (!currentStoryId) return;
    setMatureAcknowledged(false);
    setInlineAgeInput('');
    setInlineAgeBusy(false);
    setInlineAgeError(null);
    setZenMode(false);
    setShowMusicPanel(false);
    setShowAudioDescriptionPanel(false);
    setShowAudioScreen(false);
    setFocusedParagraphIdx(null);
    setShowZenAppearance(false);
    setScrollProgress(0);
    setEchoText('');
    setEchoError(null);
    setResonateError(null);
    setShowBridgeBox(false);
    setBridgeMessage('');
    setBridgeError(null);
    setActiveChapterIdx(0);
    setShowChapterForm(false);
    setChapterTitle('');
    setChapterContent('');
    setChapterNote('');
    setInlineChapterThemeTrack(null);
    setMarkCompleted(false);
    setChapterPlagiarismAttested(false);
    setChapterError(null);
    setStatusToggleError(null);
    setThemeDecisionByKey({});
    setShowReportForm(false);
    setReportReason('oeuvre-publiee');
    setReportDetails('');
    setReportRefUrl('');
    setReportError(null);
    setReportSubmitted(false);
    setPendingSelection(null);
    setActiveQuotePopover(null);
    setQuoteFeedback(null);
    setShowStoryQuotesDrawer(false);
    setShowSharePanel(false);
    setShareLinkCopied(false);
    setQuickShareFallbackNotice(false);
    setConfirmClaimAnon(false);
    setClaimBusy(false);
    setClaimError(null);
    setUnlockedRiddleIds(getUnlockedRiddleStoryIds());
    setRiddleAttempt('');
    setRiddleChecking(false);
    setRiddleError(null);
    setShowRiddleHint(false);
    setActivePassageIdx(null);
    setPassageNoteDraft('');
    setPassageReactionError(null);
    setQuoteCardDraft(null);
  }, [currentStoryId]);

  useEffect(() => {
    if (!currentStoryId) return;
    setPendingSelection(null);
    setActiveQuotePopover(null);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    const rafId = window.requestAnimationFrame(() => {
      recalculateScrollProgress();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [currentStoryId, activeChapterIdx, recalculateScrollProgress]);

  const inspectSelection = React.useCallback(() => {
    const container = storyParagraphsRef.current;
    if (!container) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      setPendingSelection(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const getParaElement = (node: Node | null): HTMLElement | null => {
      if (!node) return null;
      const el = node instanceof Element ? node : node.parentElement;
      if (!el) return null;
      const para = el.closest('[data-paragraph-index]') as HTMLElement | null;
      return para && container.contains(para) ? para : null;
    };

    const startPara = getParaElement(range.startContainer);
    const endPara = getParaElement(range.endContainer);
    if (!startPara) {
      setPendingSelection(null);
      return;
    }

    const idxRaw = startPara.getAttribute('data-paragraph-index');
    const paragraphIndex = idxRaw !== null ? Number(idxRaw) : NaN;
    if (!Number.isInteger(paragraphIndex) || paragraphIndex < 0) {
      setPendingSelection(null);
      return;
    }

    let rawText = '';
    if (endPara === startPara) {
      rawText = range.toString();
    } else {
      try {
        const clamped = document.createRange();
        clamped.setStart(range.startContainer, range.startOffset);
        clamped.selectNodeContents(startPara);
        clamped.setStart(range.startContainer, range.startOffset);
        rawText = clamped.toString();
      } catch {
        rawText = range.toString();
      }
    }

    const normalized = rawText.replace(/\s+/g, ' ').trim();
    if (normalized.length < FIELD_LIMITS.quoteText.min) {
      setPendingSelection(null);
      return;
    }

    const truncated = normalized.length > FIELD_LIMITS.quoteText.max;
    const clippedText = truncated
      ? normalized.slice(0, FIELD_LIMITS.quoteText.max).trim()
      : normalized;

    setActiveQuotePopover(null);
    setPendingSelection({
      paragraphIndex,
      text: clippedText,
      truncated,
    });
  }, []);

  useEffect(() => {
    if (!currentStoryId) return;
    let timerId: number | null = null;
    const handleSelectionChange = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        inspectSelection();
      }, 90);
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [currentStoryId, inspectSelection]);

  useEffect(() => {
    if (!currentStoryId) return;
    const rafId = window.requestAnimationFrame(() => {
      recalculateScrollProgress();
    });
    const handleResize = () => recalculateScrollProgress();
    window.addEventListener('resize', handleResize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [currentStoryId, zenMode, chapters.length, recalculateScrollProgress]);

  useEffect(() => {
    if (!story) return;

    const unsubChapters =
      story.storyFormat === 'roman'
        ? subscribeToStoryChapters(
            story.storyId,
            story.visibility,
            user?.uid ?? null,
            story.authorId,
            setChapters,
            story.customSalonVisibility
          )
        : (() => {
            setChapters([]);
            return () => {};
          })();

    if (story.visibility !== 'public') {
      setEchoes([]);
      setPassageReactions([]);
      setHasResonated(false);
      setAuthorProfile(null);
      setAuthorCommentsDisabled(false);
      return () => {
        unsubChapters();
      };
    }

    const unsubEchoes = subscribeToStoryEchoes(story.storyId, setEchoes);
    const unsubPassageReactions = subscribeToStoryPassageReactions(
      story.storyId,
      setPassageReactions
    );

    let unsubResonance: (() => void) | null = null;
    if (user) {
      unsubResonance = subscribeToUserResonance(story.storyId, user.uid, setHasResonated);
    } else {
      setHasResonated(false);
    }

    if (story.isAnonymous) {
      setAuthorProfile(null);
      void fetchPublicProfile(story.authorId)
        .then((p) => setAuthorCommentsDisabled(Boolean(p?.commentsDisabled)))
        .catch(() => setAuthorCommentsDisabled(false));
    } else {
      void fetchPublicProfile(story.authorId)
        .then((p) => {
          setAuthorProfile(p);
          setAuthorCommentsDisabled(Boolean(p?.commentsDisabled));
        })
        .catch(() => {
          setAuthorProfile(null);
          setAuthorCommentsDisabled(false);
        });
    }

    if (user && user.emailVerified) {
      const storageKey = `lisiere_view_${story.storyId}_${user.uid}_${formatLocalDateKey()}`;
      let alreadyViewedToday = false;
      try {
        alreadyViewedToday = window.sessionStorage.getItem(storageKey) === '1';
      } catch {
        alreadyViewedToday = false;
      }
      if (!alreadyViewedToday) {
        try {
          window.sessionStorage.setItem(storageKey, '1');
        } catch {
          // Ignore storage unavailability
        }
        void recordStoryView(story.storyId, story.authorId, user.uid).catch((err) => {
          console.warn('Impossible d’enregistrer la vue de lecture:', err);
        });
      }
    }

    return () => {
      unsubChapters();
      unsubEchoes();
      unsubPassageReactions();
      if (unsubResonance) unsubResonance();
    };
  }, [
    story?.storyId,
    story?.visibility,
    story?.storyFormat,
    story?.authorId,
    story?.isAnonymous,
    story?.customSalonVisibility,
    user?.uid,
    user?.emailVerified,
  ]);

  const profilesByUserId = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const p of discoverableProfiles) {
      map.set(p.userId, p);
    }
    for (const [uid, p] of Object.entries(fetchedProfilesByUserId)) {
      if (p) map.set(uid, p);
    }
    if (authorProfile) {
      map.set(authorProfile.userId, authorProfile);
    }
    if (profile) {
      map.set(profile.userId, profile);
    }
    return map;
  }, [discoverableProfiles, fetchedProfilesByUserId, authorProfile, profile]);

  useEffect(() => {
    if (!story || story.visibility !== 'public' || echoes.length === 0) return;
    const missingIds = Array.from(
      new Set(
        echoes
          .map((e) => e.authorId)
          .filter(
            (uid) =>
              Boolean(uid) &&
              !profilesByUserId.has(uid) &&
              !attemptedProfileFetchRef.current.has(uid)
          )
      )
    );
    if (missingIds.length === 0) return;

    let cancelled = false;
    missingIds.forEach((uid) => attemptedProfileFetchRef.current.add(uid));

    void Promise.all(
      missingIds.map(async (uid) => {
        try {
          const p = await fetchPublicProfile(uid);
          return [uid, p] as const;
        } catch {
          return [uid, null] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setFetchedProfilesByUserId((prev) => {
        const next = { ...prev };
        for (const [uid, p] of entries) {
          next[uid] = p;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [story?.storyId, story?.visibility, echoes, profilesByUserId]);

  const activeFollowupChapterForEffects =
    story && story.storyFormat === 'roman' && activeChapterIdx > 0
      ? chapters[activeChapterIdx - 1] ?? null
      : null;

  const activeChapterThemeTrack = useMemo<ChapterThemeMusicSelection | null>(() => {
    if (!story) return null;
    const rawUrl = activeFollowupChapterForEffects
      ? activeFollowupChapterForEffects.themeTrackUrl
      : story.themeTrackUrl;
    if (!rawUrl || !rawUrl.trim()) return null;
    const rawTitle = activeFollowupChapterForEffects
      ? activeFollowupChapterForEffects.themeTrackTitle
      : story.themeTrackTitle;
    const rawArtist = activeFollowupChapterForEffects
      ? activeFollowupChapterForEffects.themeTrackArtist
      : story.themeTrackArtist;
    const rawSource = activeFollowupChapterForEffects
      ? activeFollowupChapterForEffects.themeTrackSource
      : story.themeTrackSource;
    return {
      title: rawTitle?.trim() || 'Son à thème',
      artist: rawArtist?.trim() || '',
      mediaUrl: rawUrl.trim(),
      source: rawSource === 'device' ? 'device' : 'online',
    };
  }, [story, activeFollowupChapterForEffects]);

  const activeChapterThemeKey =
    story && activeChapterThemeTrack
      ? `${story.storyId}:ch${activeChapterIdx + 1}:${activeChapterThemeTrack.mediaUrl}`
      : null;

  const isAuthorCheckForEffects = Boolean(story && user && user.uid === story.authorId);
  const complianceCheckForEffects = story ? evaluateStoryFormatCompliance(story) : null;
  const blockedRetroForEffects = Boolean(
    story &&
      story.visibility === 'public' &&
      complianceCheckForEffects &&
      !complianceCheckForEffects.compliant &&
      !isAuthorCheckForEffects
  );
  const ageReasonForEffects = story
    ? getStoryAgeAccessBlockReason(
        story,
        viewerAge,
        Boolean(user),
        isAuthorCheckForEffects
      )
    : null;
  const needsMatureGateForEffects = Boolean(
    story &&
      !blockedRetroForEffects &&
      ageReasonForEffects === null &&
      !isAuthorCheckForEffects &&
      shouldShowMatureWarning(story) &&
      !matureAcknowledged
  );
  const capsuleStateForEffects = story
    ? getStoryCapsuleState(story, user?.uid, unlockedRiddleIds)
    : null;
  const isReadingBlockedForEffects = Boolean(
    blockedRetroForEffects ||
      ageReasonForEffects !== null ||
      needsMatureGateForEffects ||
      capsuleStateForEffects?.isLockedForViewer
  );

  useEffect(() => {
    if (!story) {
      lastRecordedReadKeyRef.current = null;
      return;
    }
    if (isReadingBlockedForEffects) return;
    const sessionKey = `${user?.uid ?? 'guest'}:${story.storyId}`;
    if (lastRecordedReadKeyRef.current === sessionKey) return;
    lastRecordedReadKeyRef.current = sessionKey;
    recordRecentRead(user?.uid ?? null, story);
  }, [story, user?.uid, isReadingBlockedForEffects]);

  const showThemeMusicPrompt = Boolean(
    story &&
      !isReadingBlockedForEffects &&
      !zenMode &&
      !showChapterForm &&
      !showAudioSetupModal &&
      !showAudioScreen &&
      activeChapterThemeTrack &&
      activeChapterThemeKey &&
      !themeDecisionByKey[activeChapterThemeKey]
  );

  useEffect(() => {
    if (!story) return;
    if (
      audioController.activeTrack?.id.startsWith('chapter_theme_') &&
      (!activeChapterThemeKey ||
        audioController.activeTrack.id !== `chapter_theme_${activeChapterThemeKey}`)
    ) {
      void audioController.stopTrack();
    }
  }, [story, activeChapterThemeKey, audioController]);

  useEffect(() => {
    if (!story) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quoteCardDraft) {
          setQuoteCardDraft(null);
        } else if (activePassageIdx !== null) {
          setActivePassageIdx(null);
        } else if (showThemeMusicPrompt && activeChapterThemeKey) {
          setThemeDecisionByKey((prev) => ({
            ...prev,
            [activeChapterThemeKey]: 'declined',
          }));
        } else if (showAudioSetupModal) {
          setShowAudioSetupModal(false);
        } else if (showSharePanel) {
          setShowSharePanel(false);
        } else if (pendingSelection) {
          window.getSelection()?.removeAllRanges();
          setPendingSelection(null);
        } else if (activeQuotePopover) {
          setActiveQuotePopover(null);
        } else if (showZenAppearance) {
          setShowZenAppearance(false);
        } else if (showMusicPanel) {
          setShowMusicPanel(false);
        } else if (showAudioDescriptionPanel) {
          setShowAudioDescriptionPanel(false);
        } else if (zenMode) {
          setZenMode(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    story,
    quoteCardDraft,
    activePassageIdx,
    showThemeMusicPrompt,
    activeChapterThemeKey,
    showAudioSetupModal,
    showSharePanel,
    zenMode,
    showMusicPanel,
    showAudioDescriptionPanel,
    showZenAppearance,
    pendingSelection,
    activeQuotePopover,
    onClose,
  ]);

  const chapterPlagiarismCheck = useMemo(() => {
    if (!story || story.storyFormat !== 'roman' || chapterContent.trim().length < 20) {
      return null;
    }
    return checkNovelPlagiarism({
      candidateText: chapterContent,
      candidateTitle: chapterTitle,
      currentAuthorId: user?.uid ?? story.authorId,
      existingStories,
      excludeStoryId: story.storyId,
    });
  }, [story, chapterContent, chapterTitle, user?.uid, existingStories]);

  const visibleEchoes = useMemo(() => {
    if (!hiddenUserIds || hiddenUserIds.size === 0) return echoes;
    return echoes.filter((echo) => !hiddenUserIds.has(echo.authorId));
  }, [echoes, hiddenUserIds]);

  const engagementByAuthor = useMemo(
    () => buildEngagementBadgesByUser(existingStories, existingExchanges),
    [existingStories, existingExchanges]
  );

  const audioDescriptionContext = useMemo<AudioDescriptionContext | null>(() => {
    if (!story) return null;
    const isAuthorCheck = Boolean(user && user.uid === story.authorId);
    const complianceCheck = evaluateStoryFormatCompliance(story);
    const blockedRetro = Boolean(
      story.visibility === 'public' && !complianceCheck.compliant && !isAuthorCheck
    );
    const ageReason = getStoryAgeAccessBlockReason(
      story,
      viewerAge,
      Boolean(user),
      isAuthorCheck
    );
    const isMature = shouldShowMatureWarning(story);
    const needsGate = Boolean(
      !blockedRetro &&
        ageReason === null &&
        !isAuthorCheck &&
        isMature &&
        !matureAcknowledged
    );
    const capsuleCheck = getStoryCapsuleState(story, user?.uid, unlockedRiddleIds);
    if (blockedRetro || ageReason !== null || needsGate || capsuleCheck.isLockedForViewer) {
      return null;
    }

    const storyIsRoman = story.storyFormat === 'roman';
    const followup =
      storyIsRoman && activeChapterIdx > 0 ? chapters[activeChapterIdx - 1] ?? null : null;
    if (followup && !evaluateNovelChapterLength(followup.content).ok && !isAuthorCheck) {
      return null;
    }

    const text = followup ? followup.content : story.content;
    const paras = text
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paras.length === 0) return null;

    const themeDef = THEME_MAP[story.theme];
    const salonLabel = story.customSalonName
      ? story.customSalonName
      : story.storyScope === 'pelemele'
        ? 'Hors salon, Pêle-mêle'
        : themeDef.salonName;
    const salonAtmosphere =
      !story.customSalonId && story.storyScope !== 'pelemele'
        ? themeDef.atmosphere
        : undefined;

    return {
      storyId: story.storyId,
      title: story.title,
      authorName: story.isAnonymous ? 'Auteur anonyme' : story.authorName,
      isAnonymous: Boolean(story.isAnonymous),
      isRoman: storyIsRoman,
      genreLabel: story.novelGenre ? NOVEL_GENRE_LABELS[story.novelGenre] : undefined,
      salonLabel,
      salonAtmosphere,
      hasCustomCover: Boolean(story.coverUrl?.trim()),
      isMature,
      matureReason: story.matureReason,
      currentChapterNumber: activeChapterIdx + 1,
      totalChapters: storyIsRoman ? 1 + chapters.length : 1,
      chapterTitle: followup?.title,
      authorNote: followup?.authorNote,
      readingMinutes: followup ? followup.readingMinutes : story.readingMinutes,
      paragraphs: paras,
    };
  }, [story, user, viewerAge, matureAcknowledged, unlockedRiddleIds, activeChapterIdx, chapters]);

  const audioDescController = useStoryAudioDescription(audioDescriptionContext, {
    onBeforeStart: () => {
      if (audioController.isPlaying) {
        void audioController.togglePlayPause();
      }
    },
  });

  const isReaderAudioActive = Boolean(
    story &&
      ((audioController.activeTrack && audioController.isPlaying) ||
        (audioController.ambient.activeCount > 0 && !audioController.ambient.muted) ||
        audioDescController.isPlaying ||
        showAudioScreen)
  );

  useEffect(() => {
    onReaderAudioActiveChange?.(isReaderAudioActive);
  }, [isReaderAudioActive, onReaderAudioActiveChange]);

  useEffect(() => {
    return () => {
      onReaderAudioActiveChange?.(false);
    };
  }, [onReaderAudioActiveChange]);

  useEffect(() => {
    const idx = audioDescController.activeParagraphIndex;
    if (idx === null) return;
    setFocusedParagraphIdx(idx);
    const container = storyParagraphsRef.current;
    if (!container) return;
    const target = container.querySelector(`[data-paragraph-index="${idx}"]`);
    if (target instanceof HTMLElement) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [audioDescController.activeParagraphIndex]);

  if (!story) return null;

  const isAuthor = Boolean(user && user.uid === story.authorId);
  const effectiveCommentsDisabled =
    isAuthor && profile ? Boolean(profile.commentsDisabled) : authorCommentsDisabled;
  const formatCompliance = evaluateStoryFormatCompliance(story);
  const isBlockedByRetroactiveRule = Boolean(
    story.visibility === 'public' && !formatCompliance.compliant && !isAuthor
  );
  const ageBlockReason = getStoryAgeAccessBlockReason(
    story,
    viewerAge,
    Boolean(user),
    isAuthor
  );
  const storyIsMature = shouldShowMatureWarning(story);
  const needsMatureGate = Boolean(
    !isBlockedByRetroactiveRule &&
      ageBlockReason === null &&
      !isAuthor &&
      storyIsMature &&
      !matureAcknowledged
  );
  const capsuleState = getStoryCapsuleState(story, user?.uid, unlockedRiddleIds);
  const isReadingBlocked =
    isBlockedByRetroactiveRule ||
    ageBlockReason !== null ||
    needsMatureGate ||
    capsuleState.isLockedForViewer;
  const isAnonymousStory = Boolean(story.isAnonymous);
  const publicAuthorLabel = isAnonymousStory ? 'Auteur anonyme' : story.authorName;
  const canSharePublicLink =
    story.visibility === 'public' &&
    story.customSalonVisibility !== 'private' &&
    formatCompliance.compliant;
  const directStoryUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/histoires/${encodeURIComponent(story.storyId)}`
      : '';
  const formatShareNoun = story.storyFormat === 'roman' ? 'un roman' : 'une confession';
  const shareSummaryText = isAnonymousStory
    ? `« ${story.title} » — ${formatShareNoun} anonyme sur Lisière`
    : `« ${story.title} » — ${formatShareNoun} de ${story.authorName} sur Lisière`;
  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const linkedInShareUrl = directStoryUrl
    ? buildLinkedInShareUrl(directStoryUrl, shareSummaryText)
    : '#';
  const socialShareTargets = directStoryUrl
    ? buildSocialShareTargets({
        url: directStoryUrl,
        title: `${story.title} — Lisière`,
        summary: shareSummaryText,
      })
    : [];

  const handleCopyDirectLink = async () => {
    if (!directStoryUrl) return;
    try {
      await navigator.clipboard.writeText(directStoryUrl);
      setShareLinkCopied(true);
      window.setTimeout(() => {
        setShareLinkCopied(false);
      }, 2400);
    } catch {
      // Fallback kept via readOnly input selection
    }
  };

  const handleNativeShare = async () => {
    if (!canUseNativeShare || !directStoryUrl) return;
    try {
      await navigator.share({
        title: `${story.title} — Lisière`,
        text: shareSummaryText,
        url: directStoryUrl,
      });
    } catch {
      // User cancelled or native share unavailable
    }
  };

  const handleQuickLinkedInShare = async () => {
    if (!directStoryUrl) return;
    setQuickShareFallbackNotice(false);
    try {
      await navigator.clipboard.writeText(`${shareSummaryText}\n${directStoryUrl}`);
    } catch {
      // Clipboard optional
    }

    if (canUseNativeShare) {
      try {
        await navigator.share({
          title: `${story.title} — Lisière`,
          text: shareSummaryText,
          url: directStoryUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    setQuickShareFallbackNotice(true);
  };

  const handleClaimAnonymousInReader = async () => {
    if (!user || !isAuthor || !isAnonymousStory || claimBusy) return;
    setClaimError(null);
    setClaimBusy(true);
    try {
      const nextAuthorName = profile?.displayName || user.displayName || 'Auteur';
      const claimedName = await claimAnonymousStory(story.storyId, nextAuthorName);
      setConfirmClaimAnon(false);
      onStoryClaimed?.(claimedName);
    } catch (err) {
      setClaimError(
        formatFriendlyFirestoreError(err, 'Impossible de revendiquer cet écrit pour le moment.')
      );
    } finally {
      setClaimBusy(false);
    }
  };

  const isRoman = story.storyFormat === 'roman';
  const inlineChapterLengthEval = evaluateNovelChapterLength(chapterContent);
  const theme = THEME_MAP[story.theme];
  const hasOriginSalon = Boolean(story.customSalonId || story.storyScope !== 'pelemele');
  const matchedCustomSalon = story.customSalonId
    ? customSalons.find((cs) => cs.salonId === story.customSalonId)
    : undefined;
  const originPalette = matchedCustomSalon
    ? ACCENT_TONE_PALETTES[matchedCustomSalon.accentTone]
    : hasOriginSalon
      ? theme.palette
      : undefined;
  const originSalonLabel = story.customSalonName
    ? story.customSalonName
    : story.storyScope === 'pelemele'
      ? 'Hors salon · Pêle-mêle'
      : theme.salonName;
  const totalChapters = isRoman ? 1 + chapters.length : 1;
  const activeFollowupChapter =
    isRoman && activeChapterIdx > 0 ? chapters[activeChapterIdx - 1] ?? null : null;
  const activeFollowupChapterEval = activeFollowupChapter
    ? evaluateNovelChapterLength(activeFollowupChapter.content)
    : null;

  const authorPinnedMusic =
    !isAnonymousStory && authorProfile?.favoriteTrackTitle
      ? {
          title: authorProfile.favoriteTrackTitle,
          artist: authorProfile.favoriteTrackArtist,
          mediaUrl: authorProfile.favoriteTrackUrl,
        }
      : undefined;

  const displayedContent = activeFollowupChapter ? activeFollowupChapter.content : story.content;
  const displayedMinutes = activeFollowupChapter
    ? activeFollowupChapter.readingMinutes
    : story.readingMinutes;

  const paragraphs = displayedContent
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const currentChapterNumber = activeChapterIdx + 1;
  const currentStoryQuotes = userQuotes.filter((q) => q.storyId === story.storyId);
  const activeChapterQuotes = currentStoryQuotes.filter(
    (q) => q.chapterNumber === currentChapterNumber
  );

  const visiblePassageReactions = passageReactions.filter((r) => {
    if (r.chapterNumber !== currentChapterNumber) return false;
    if (hiddenUserIds && hiddenUserIds.has(r.authorId)) return false;
    return true;
  });
  const passageReactionsByParagraph = new Map<number, PassageReaction[]>();
  for (const reaction of visiblePassageReactions) {
    const arr = passageReactionsByParagraph.get(reaction.paragraphIndex) ?? [];
    arr.push(reaction);
    passageReactionsByParagraph.set(reaction.paragraphIndex, arr);
  }
  const activePassageList =
    activePassageIdx !== null ? passageReactionsByParagraph.get(activePassageIdx) ?? [] : [];
  const existingUserPassageReaction =
    user && activePassageIdx !== null
      ? activePassageList.find((r) => r.authorId === user.uid) ?? null
      : null;

  const openPassageModal = (paragraphIndex: number) => {
    const existingList = passageReactionsByParagraph.get(paragraphIndex) ?? [];
    const mine = user ? existingList.find((r) => r.authorId === user.uid) : undefined;
    setSelectedPassageEmotion(mine?.emotion ?? 'touche');
    setPassageNoteDraft(mine?.note ?? '');
    setPassageReactionError(null);
    setActivePassageIdx(paragraphIndex);
  };

  const handleSavePassageReaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activePassageIdx === null || passageReactionBusy) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (effectiveCommentsDisabled) {
      setPassageReactionError(
        'Les réactions et notes de marge sont désactivées sur ce profil.'
      );
      return;
    }
    setPassageReactionError(null);
    if (passageNoteDraft.trim().length > 0) {
      const noteHygiene = checkLocalContentHygiene(passageNoteDraft, {
        label: 'Votre note de marge',
        minWords: 1,
        strictSentenceQuality: false,
      });
      if (!noteHygiene.ok) {
        setPassageReactionError(noteHygiene.reason ?? 'Vérifiez votre note de marge.');
        return;
      }
    }
    setPassageReactionBusy(true);
    try {
      const displayName = profile?.displayName || user.displayName || 'Lecteur';
      await upsertPassageReaction({
        storyId: story.storyId,
        chapterNumber: currentChapterNumber,
        paragraphIndex: activePassageIdx,
        emotion: selectedPassageEmotion,
        note: passageNoteDraft,
        authorId: user.uid,
        authorName: displayName,
      });
      setActivePassageIdx(null);
    } catch (err) {
      setPassageReactionError(
        formatFriendlyFirestoreError(err, 'Impossible d’enregistrer cette réaction.')
      );
    } finally {
      setPassageReactionBusy(false);
    }
  };

  const handleDeletePassageReaction = async () => {
    if (!user || activePassageIdx === null || passageReactionBusy) return;
    setPassageReactionError(null);
    setPassageReactionBusy(true);
    try {
      const reactionId = buildPassageReactionId(
        currentChapterNumber,
        activePassageIdx,
        user.uid
      );
      await deletePassageReaction(story.storyId, reactionId);
      setActivePassageIdx(null);
    } catch (err) {
      setPassageReactionError(
        formatFriendlyFirestoreError(err, 'Impossible de retirer votre réaction.')
      );
    } finally {
      setPassageReactionBusy(false);
    }
  };

  const handleUnlockRiddle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (riddleChecking) return;
    if (!riddleAttempt.trim()) {
      setRiddleError('Proposez une réponse pour ouvrir ce texte.');
      return;
    }
    setRiddleError(null);
    setRiddleChecking(true);
    try {
      const ok = await verifyRiddleAnswer(riddleAttempt, story.riddleAnswerHash);
      if (!ok) {
        setRiddleError(
          'Ce n’est pas encore la bonne réponse. Essayez une autre formulation ou consultez l’indice.'
        );
        return;
      }
      const nextUnlocked = markRiddleStoryUnlocked(story.storyId);
      setUnlockedRiddleIds(new Set(nextUnlocked));
      setRiddleAttempt('');
      setRiddleError(null);
    } catch (err) {
      setRiddleError(
        err instanceof Error ? err.message : 'Vérification impossible pour le moment.'
      );
    } finally {
      setRiddleChecking(false);
    }
  };

  const matchingPendingQuote = pendingSelection
    ? activeChapterQuotes.find(
        (q) =>
          q.paragraphIndex === pendingSelection.paragraphIndex &&
          q.quoteText === pendingSelection.text
      ) ?? null
    : null;

  const existingExchange =
    user && !isAuthor
      ? existingExchanges.find(
          (ex) => ex.exchangeId === buildExchangeId(story.storyId, user.uid, story.authorId)
        )
      : undefined;

  const handleResonate = async () => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (resonateBusy) return;
    setResonateError(null);
    setResonateBusy(true);
    try {
      await toggleStoryResonance(story.storyId, user.uid, story.authorId);
    } catch (err) {
      setResonateError(
        formatFriendlyFirestoreError(err, 'Impossible d’enregistrer cette résonance.')
      );
    } finally {
      setResonateBusy(false);
    }
  };

  const handleEchoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (effectiveCommentsDisabled) {
      setEchoError('Les commentaires sont désactivés par l’auteur sur son profil.');
      return;
    }
    setEchoError(null);
    if (echoText.trim().length < FIELD_LIMITS.echoContent.min) {
      setEchoError('Écrivez au moins 2 caractères pour publier votre commentaire.');
      return;
    }
    const echoHygiene = checkLocalContentHygiene(echoText, {
      label: 'Votre commentaire',
      minWords: 1,
      strictSentenceQuality: false,
    });
    if (!echoHygiene.ok) {
      setEchoError(echoHygiene.reason ?? 'Veuillez vérifier votre commentaire.');
      return;
    }

    setEchoBusy(true);
    try {
      const verdict = await runAutomatedContentBotGuard({
        kind: 'echo',
        title: story.title,
        text: echoText,
      });
      if (!verdict.allowed) {
        setEchoError(
          verdict.blockedReason ||
            verdict.botNotice ||
            'Commentaire refusé par le bot de régulation Lisière.'
        );
        return;
      }

      const displayName = profile?.displayName || user.displayName || 'Auteur';
      await addStoryEcho(story.storyId, user.uid, displayName, 'comment', echoText);
      setEchoText('');
    } catch (err) {
      setEchoError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de publier ce commentaire.',
          'Les commentaires sont désactivés par l’auteur sur son profil.'
        )
      );
    } finally {
      setEchoBusy(false);
    }
  };

  const handleAddChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAuthor) return;
    setChapterError(null);
    if (chapterTitle.trim().length < FIELD_LIMITS.chapterTitle.min) {
      setChapterError('Donnez un titre à ce chapitre.');
      return;
    }
    if (!inlineChapterLengthEval.ok) {
      setChapterError(inlineChapterLengthEval.message);
      return;
    }
    const storyAdultBypass = isAdult18Story(story);
    const chapHygiene = checkLocalContentHygiene(chapterContent, {
      label: 'Ce chapitre',
      minWords: 200,
      strictSentenceQuality: true,
      allowAdultBypass: storyAdultBypass,
    });
    if (!chapHygiene.ok) {
      setChapterError(chapHygiene.reason ?? 'Veuillez vérifier la qualité de ce chapitre.');
      return;
    }
    if (!chapterPlagiarismAttested) {
      setChapterError(
        'Veuillez confirmer la charte anti-plagiat en certifiant que ce chapitre est original.'
      );
      return;
    }
    if (
      chapterPlagiarismCheck?.isSuspicious &&
      !chapterPlagiarismCheck.matchedIsOwnStory
    ) {
      setChapterError(
        `Publication bloquée : une similitude élevée (${chapterPlagiarismCheck.similarityPercent} %) a été détectée avec « ${chapterPlagiarismCheck.matchedStoryTitle} ».`
      );
      return;
    }

    setChapterBusy(true);
    try {
      const verdict = await runAutomatedContentBotGuard({
        kind: 'chapter',
        title: chapterTitle,
        text: chapterContent,
        declaredMinAge: storyAdultBypass ? 18 : (story.minAge ?? 0),
        isMature: Boolean(story.isMature || storyAdultBypass),
        allowAdultBypass: storyAdultBypass,
      });
      if (!verdict.allowed) {
        setChapterError(
          verdict.blockedReason ||
            verdict.botNotice ||
            'Ce chapitre ne respecte pas la charte de Lisière.'
        );
        return;
      }

      const nextNum = totalChapters + 1;
      const nextSeriesStatus: SeriesStatus = markCompleted ? 'termine' : 'en-cours';
      await addStoryChapter({
        story,
        authorId: user.uid,
        chapterNumber: nextNum,
        title: chapterTitle,
        content: chapterContent,
        authorNote: chapterNote,
        nextSeriesStatus,
        themeTrackTitle: inlineChapterThemeTrack?.title,
        themeTrackArtist: inlineChapterThemeTrack?.artist,
        themeTrackUrl: inlineChapterThemeTrack?.mediaUrl,
        themeTrackSource: inlineChapterThemeTrack?.source,
      });
      setChapterTitle('');
      setChapterContent('');
      setChapterNote('');
      setInlineChapterThemeTrack(null);
      setChapterPlagiarismAttested(false);
      setShowChapterForm(false);
      setActiveChapterIdx(nextNum - 1);
    } catch (err) {
      setChapterError(
        formatFriendlyFirestoreError(err, 'Impossible de publier ce chapitre.')
      );
    } finally {
      setChapterBusy(false);
    }
  };

  const handleToggleSeriesStatus = async () => {
    if (!user || !isAuthor || !isRoman || statusToggleBusy) return;
    setStatusToggleError(null);
    setStatusToggleBusy(true);
    try {
      const nextStatus: SeriesStatus = story.seriesStatus === 'termine' ? 'en-cours' : 'termine';
      await updateNovelSeriesStatus(story.storyId, nextStatus);
    } catch (err) {
      setStatusToggleError(
        formatFriendlyFirestoreError(err, 'Impossible de modifier le statut du roman.')
      );
    } finally {
      setStatusToggleBusy(false);
    }
  };

  const handleSubmitPlagiarismReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setReportError(null);
    if (reportDetails.trim().length < FIELD_LIMITS.plagiarismDetails.min) {
      setReportError('Précisez votre signalement en au moins 10 caractères.');
      return;
    }
    setReportBusy(true);
    try {
      await submitPlagiarismReport({
        storyId: story.storyId,
        reporterId: user.uid,
        reporterName: profile?.displayName || user.displayName || 'Lecteur',
        reason: reportReason,
        details: reportDetails,
        referenceUrl: reportRefUrl,
      });
      setReportSubmitted(true);
      setShowReportForm(false);
      setReportDetails('');
      setReportRefUrl('');
    } catch (err) {
      setReportError(
        formatFriendlyFirestoreError(err, 'Impossible d’envoyer ce signalement.')
      );
    } finally {
      setReportBusy(false);
    }
  };

  const handleOpenBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setBridgeError(null);
    if (!bridgeMessage.trim()) {
      setBridgeError('Écrivez quelques mots pour commencer cet échange.');
      return;
    }
    setBridgeBusy(true);
    try {
      const initiatorName = profile?.displayName || user.displayName || 'Auteur';
      const exchangeId = await createExchangeWithFirstMessage({
        storyId: story.storyId,
        storyTitle: story.title,
        initiatorId: user.uid,
        initiatorName,
        recipientId: story.authorId,
        recipientName: story.authorName,
        firstMessage: bridgeMessage,
      });
      onClose();
      onOpenExchange(exchangeId);
    } catch (err) {
      setBridgeError(
        formatFriendlyFirestoreError(err, 'Impossible d’ouvrir cette passerelle.')
      );
    } finally {
      setBridgeBusy(false);
    }
  };

  const zenSurfaceClass =
    zenTheme === 'night'
      ? 'bg-[#111722] text-[#E6ECF5]'
      : zenTheme === 'sepia'
        ? 'bg-[#F4ECD8] text-[#2F261D]'
        : 'bg-[#FBF9F5] text-stone-900';

  const zenBodyTextClass =
    zenTheme === 'night'
      ? 'text-[#DDE5F0]'
      : zenTheme === 'sepia'
        ? 'text-[#3B3024]'
        : 'text-stone-800';

  const zenFontClass =
    zenFontSize === 'sm'
      ? 'text-[16px] sm:text-[17px] leading-[1.92]'
      : zenFontSize === 'lg'
        ? 'text-[20px] sm:text-[22px] leading-[2.02]'
        : 'text-[18px] sm:text-[19px] leading-[1.98]';

  const zenTypefaceClass =
    zenFontFamily === 'serif' ? 'font-display tracking-[0.005em]' : 'font-sans';

  const zenControlBarClass =
    zenTheme === 'night'
      ? 'border-[#253042] bg-[#161E2B]/95 text-[#E6ECF5]'
      : zenTheme === 'sepia'
        ? 'border-[#DFD2B7] bg-[#EFE4CC]/95 text-[#2F261D]'
        : 'border-stone-200 bg-[#FBF9F5]/95 text-stone-800';

  const zenPopoverClass =
    zenTheme === 'night'
      ? 'bg-[#1A2332] border-[#2E3C52] text-[#E6ECF5]'
      : zenTheme === 'sepia'
        ? 'bg-[#F8F1E1] border-[#DFD2B7] text-[#2F261D]'
        : 'bg-white border-stone-200 text-stone-900';

  const handleArticleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 4) {
      setScrollProgress(100);
    } else {
      setScrollProgress(Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100)));
    }
  };

  const roundedScrollProgress = Math.round(scrollProgress);

  const markHighlightClass =
    zenMode && zenTheme === 'night'
      ? 'bg-sky-400/25 text-[#F0F7FF] border-b border-sky-300/60 rounded-[2px] px-0.5 cursor-pointer hover:bg-sky-400/40 transition-colors'
      : zenMode && zenTheme === 'sepia'
        ? 'bg-[#D9B66A]/45 text-[#2F261D] rounded-[2px] px-0.5 cursor-pointer hover:bg-[#D9B66A]/65 transition-colors'
        : zenMode && zenTheme === 'paper'
          ? 'bg-amber-200/75 text-stone-900 rounded-[2px] px-0.5 cursor-pointer hover:bg-amber-300/75 transition-colors'
          : 'bg-amber-200/75 dark:bg-sky-400/25 text-stone-900 dark:text-sky-100 rounded-[2px] px-0.5 cursor-pointer hover:bg-amber-300/75 dark:hover:bg-sky-400/40 transition-colors';

  const findQuoteSpanInParagraph = (
    paragraphText: string,
    quoteText: string
  ): { start: number; end: number } | null => {
    const directIdx = paragraphText.indexOf(quoteText);
    if (directIdx !== -1) {
      return { start: directIdx, end: directIdx + quoteText.length };
    }
    const normChars: string[] = [];
    const origStarts: number[] = [];
    let prevWasSpace = false;
    for (let i = 0; i < paragraphText.length; i++) {
      const ch = paragraphText[i];
      if (/\s/.test(ch)) {
        if (!prevWasSpace && normChars.length > 0) {
          normChars.push(' ');
          origStarts.push(i);
          prevWasSpace = true;
        }
      } else {
        normChars.push(ch);
        origStarts.push(i);
        prevWasSpace = false;
      }
    }
    const normalizedParagraph = normChars.join('');
    const normMatchIdx = normalizedParagraph.indexOf(quoteText);
    if (normMatchIdx === -1) return null;
    const start = origStarts[normMatchIdx];
    const lastNormIdx = normMatchIdx + quoteText.length - 1;
    const end =
      lastNormIdx + 1 < origStarts.length
        ? origStarts[lastNormIdx] + 1
        : paragraphText.length;
    return { start, end };
  };

  const renderHighlightedParagraph = (paragraphText: string, paragraphIdx: number) => {
    const quotesInPara = activeChapterQuotes.filter((q) => q.paragraphIndex === paragraphIdx);
    if (quotesInPara.length === 0) return paragraphText;

    const spans: Array<{ start: number; end: number; quote: StoryQuote }> = [];
    for (const q of quotesInPara) {
      const found = findQuoteSpanInParagraph(paragraphText, q.quoteText);
      if (found && found.end > found.start) {
        spans.push({ start: found.start, end: found.end, quote: q });
      }
    }
    if (spans.length === 0) return paragraphText;

    spans.sort((a, b) => a.start - b.start || b.end - a.end);
    const nonOverlapping: Array<{ start: number; end: number; quote: StoryQuote }> = [];
    let cursor = 0;
    for (const s of spans) {
      if (s.start >= cursor) {
        nonOverlapping.push(s);
        cursor = s.end;
      }
    }

    const nodes: React.ReactNode[] = [];
    let pos = 0;
    for (const item of nonOverlapping) {
      if (item.start > pos) {
        nodes.push(
          <React.Fragment key={`t-${paragraphIdx}-${pos}`}>
            {paragraphText.slice(pos, item.start)}
          </React.Fragment>
        );
      }
      const slice = paragraphText.slice(item.start, item.end);
      nodes.push(
        <mark
          key={item.quote.quoteId}
          role="button"
          tabIndex={0}
          title="Passage enregistré dans vos citations favorites — Cliquer pour gérer"
          onClick={(e) => {
            const currentSel = window.getSelection();
            if (currentSel && !currentSel.isCollapsed) return;
            e.stopPropagation();
            setPendingSelection(null);
            setActiveQuotePopover(item.quote);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setPendingSelection(null);
              setActiveQuotePopover(item.quote);
            }
          }}
          className={markHighlightClass}
        >
          {slice}
        </mark>
      );
      pos = item.end;
    }
    if (pos < paragraphText.length) {
      nodes.push(
        <React.Fragment key={`t-${paragraphIdx}-${pos}`}>
          {paragraphText.slice(pos)}
        </React.Fragment>
      );
    }
    return nodes;
  };

  const showQuoteFeedback = (kind: 'success' | 'error', message: string) => {
    setQuoteFeedback({ kind, message });
    window.setTimeout(() => {
      setQuoteFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const handleSaveHighlight = async () => {
    if (!pendingSelection || quoteBusy) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setQuoteBusy(true);
    try {
      await createStoryQuote({
        userId: user.uid,
        story,
        chapterNumber: currentChapterNumber,
        chapterTitle: activeFollowupChapter?.title,
        paragraphIndex: pendingSelection.paragraphIndex,
        quoteText: pendingSelection.text,
      });
      window.getSelection()?.removeAllRanges();
      setPendingSelection(null);
      showQuoteFeedback(
        'success',
        'Ajouté à vos citations favorites dans Mon carnet.'
      );
    } catch (err) {
      showQuoteFeedback(
        'error',
        formatFriendlyFirestoreError(err, 'Impossible d’enregistrer cette citation.')
      );
    } finally {
      setQuoteBusy(false);
    }
  };

  const handleDeleteHighlight = async (quoteId: string) => {
    if (!user || quoteBusy) return;
    setQuoteBusy(true);
    try {
      await deleteStoryQuote(user.uid, quoteId);
      window.getSelection()?.removeAllRanges();
      setPendingSelection(null);
      setActiveQuotePopover((prev) => (prev?.quoteId === quoteId ? null : prev));
      showQuoteFeedback('success', 'Surlignage retiré de vos citations.');
    } catch (err) {
      showQuoteFeedback(
        'error',
        formatFriendlyFirestoreError(err, 'Impossible de retirer ce surlignage.')
      );
    } finally {
      setQuoteBusy(false);
    }
  };

  const handleCopyQuoteText = async (quote: StoryQuote) => {
    try {
      await navigator.clipboard.writeText(
        `« ${quote.quoteText} » — ${quote.storyTitle} (${quote.storyAuthorName})`
      );
      setQuoteCopiedId(quote.quoteId);
      window.setTimeout(() => {
        setQuoteCopiedId((prev) => (prev === quote.quoteId ? null : prev));
      }, 2200);
    } catch {
      showQuoteFeedback('error', 'Copie dans le presse-papiers impossible.');
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-center ${
        zenMode
          ? `items-stretch p-0 overflow-hidden ${zenSurfaceClass}`
          : 'items-center bg-stone-900/45 p-0 sm:p-6 overflow-y-auto'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reader-story-title"
    >
      <div
        className={`overflow-hidden flex flex-col transition-all duration-200 motion-reduce:transition-none ${
          zenMode
            ? `relative w-full h-full max-w-none border-0 rounded-none ${zenSurfaceClass}`
            : 'relative bg-[#FBF9F5] dark:bg-stone-950 w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92vh] border-0 sm:border sm:border-stone-200 dark:sm:border-stone-800 sm:rounded-2xl shadow-2xl my-auto'
        }`}
      >
        {audioController.renderHiddenStreams()}

        <div
          className={`relative z-10 flex-1 min-h-0 flex flex-col ${
            zenMode ? zenSurfaceClass : 'bg-[#FBF9F5] dark:bg-stone-950'
          }`}
        >
          {/* Fine reading progress bar pinned at the top edge of the modal */}
          <div
            role="progressbar"
            aria-label="Progression de lecture"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedScrollProgress}
            className={`h-[3px] w-full shrink-0 ${
              zenMode ? 'bg-black/15' : 'bg-stone-200/80 dark:bg-stone-800'
            }`}
          >
          <div
            style={{ width: `${scrollProgress}%` }}
            className={`h-full transition-[width] duration-150 ease-out motion-reduce:transition-none ${
              zenMode && zenTheme === 'night' ? 'bg-sky-300/90' : 'bg-[#1B365D] dark:bg-sky-400'
            }`}
          />
        </div>

        {zenMode ? (
          <>
            {/* Minimal Zen Control Strip: hides distracting chrome, exposes only Aa, Music & Exit */}
            <header
              className={`border-b px-3 sm:px-6 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2 backdrop-blur-sm shrink-0 ${zenControlBarClass}`}
            >
              <div className="min-w-0 flex-1 flex items-center gap-2 overflow-hidden">
                {isRoman && totalChapters > 1 && (
                  <span className="text-[11px] opacity-75 tabular-nums whitespace-nowrap shrink-0">
                    Ch. {activeChapterIdx + 1}/{totalChapters}
                  </span>
                )}
                {isRoman && totalChapters > 1 && currentStoryQuotes.length > 0 && (
                  <span className="opacity-35 shrink-0" aria-hidden="true">·</span>
                )}
                {currentStoryQuotes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowStoryQuotesDrawer((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] opacity-85 hover:opacity-100 underline underline-offset-2 whitespace-nowrap tabular-nums shrink-0"
                  >
                    <Highlighter className="w-3 h-3" />
                    <span>
                      {currentStoryQuotes.length} citation{currentStoryQuotes.length > 1 ? 's' : ''}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowZenAppearance((prev) => !prev);
                    setShowMusicPanel(false);
                  }}
                  aria-label="Régler la typographie et l’ambiance"
                  aria-expanded={showZenAppearance}
                  className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    showZenAppearance
                      ? zenTheme === 'night'
                        ? 'border-sky-200 bg-sky-200 text-slate-950'
                        : 'border-[#1B365D] bg-[#1B365D] text-white'
                      : 'border-current/25 hover:border-current/50'
                  }`}
                >
                  Aa
                </button>

                {audioController.activeTrack && (
                  <button
                    type="button"
                    onClick={() => void audioController.togglePlayPause()}
                    aria-label={
                      audioController.isPlaying
                        ? 'Mettre la musique en pause'
                        : 'Reprendre la musique'
                    }
                    className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      zenTheme === 'night'
                        ? 'border-sky-300/40 bg-sky-300/15 text-sky-100'
                        : 'border-[#1B365D]/30 bg-[#1B365D]/10 text-[#1B365D]'
                    }`}
                  >
                    {audioController.isPlaying ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-current" />
                    )}
                    <span className="max-w-[90px] truncate hidden sm:inline">
                      {audioController.activeTrack.title}
                    </span>
                  </button>
                )}

                {audioController.isExternalEmbedActive && (
                  <button
                    type="button"
                    onClick={audioController.toggleEmbedBackground}
                    aria-label={
                      audioController.embedBackground
                        ? 'Afficher le lecteur vidéo'
                        : 'Mettre la vidéo en arrière-plan'
                    }
                    title={
                      audioController.embedBackground
                        ? 'Afficher la vidéo'
                        : 'Mettre en arrière-plan'
                    }
                    className="min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md border border-current/25 hover:border-current/50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    {audioController.embedBackground ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Vidéo</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Arrière-plan</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowMusicPanel(false);
                    setShowZenAppearance(false);
                    if (audioDescController.isPlaying) {
                      setShowAudioDescriptionPanel((prev) => !prev);
                    } else {
                      setAudioSetupDefaultCar(false);
                      setShowAudioSetupModal(true);
                    }
                  }}
                  aria-label="Lecture audio, voix et audiodescription"
                  aria-expanded={showAudioDescriptionPanel}
                  className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showAudioDescriptionPanel || audioDescController.isPlaying
                      ? 'border-[#1B365D] bg-[#1B365D] text-white'
                      : 'border-current/25 hover:border-current/50'
                  }`}
                >
                  {audioDescController.isPlaying ? (
                    <AudioLines className="w-3.5 h-3.5" />
                  ) : (
                    <Headphones className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden md:inline">Audio</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMusicPanel((prev) => !prev);
                    setShowAudioDescriptionPanel(false);
                    setShowZenAppearance(false);
                  }}
                  aria-label="Musique et bruitages de lecture"
                  aria-expanded={showMusicPanel}
                  className={`min-h-[34px] px-2 sm:px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showMusicPanel || audioController.isPlaying || audioController.ambient.activeCount > 0
                      ? 'border-[#1B365D] bg-[#1B365D] text-white'
                      : 'border-current/25 hover:border-current/50'
                  }`}
                >
                  {audioController.isPlaying ? (
                    <Disc3 className="w-3.5 h-3.5 lisiere-disc-spin" />
                  ) : (
                    <Music2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden min-[350px]:inline">
                    Musique{audioController.ambient.activeCount > 0 ? ` +${audioController.ambient.activeCount}` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowZenAppearance(false);
                    setZenMode(false);
                  }}
                  aria-label="Quitter le mode lecture zen"
                  aria-pressed={true}
                  className="min-h-[34px] px-2.5 sm:px-3 py-1 rounded-md border border-current/25 hover:border-current/50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Quitter</span>
                </button>
              </div>
            </header>

            {showZenAppearance && (
              <div
                role="region"
                aria-label="Réglages typographiques et ambiance"
                className={`fixed top-[calc(3.5rem+env(safe-area-inset-top))] right-3 sm:top-[calc(4rem+env(safe-area-inset-top))] sm:right-6 z-20 w-[min(92vw,300px)] rounded-lg border shadow-xl p-4 space-y-4 ${zenPopoverClass}`}
              >
                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-widest opacity-65">
                    Typographie
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZenFontFamily('serif')}
                      className={`min-h-[34px] px-3 py-1 rounded border text-xs font-display transition-colors ${
                        zenFontFamily === 'serif'
                          ? zenTheme === 'night'
                            ? 'bg-sky-200 text-slate-950 border-sky-200'
                            : 'bg-[#1B365D] text-white border-[#1B365D]'
                          : 'border-current/20 opacity-80 hover:opacity-100'
                      }`}
                    >
                      Littéraire (Serif)
                    </button>
                    <button
                      type="button"
                      onClick={() => setZenFontFamily('sans')}
                      className={`min-h-[34px] px-3 py-1 rounded border text-xs font-sans transition-colors ${
                        zenFontFamily === 'sans'
                          ? zenTheme === 'night'
                            ? 'bg-sky-200 text-slate-950 border-sky-200'
                            : 'bg-[#1B365D] text-white border-[#1B365D]'
                          : 'border-current/20 opacity-80 hover:opacity-100'
                      }`}
                    >
                      Épurée (Sans)
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-widest opacity-65">
                    Taille du texte
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'sm', label: 'A-' },
                        { id: 'md', label: 'Normal' },
                        { id: 'lg', label: 'A+' },
                      ] as const
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        onClick={() => setZenFontSize(sz.id)}
                        className={`min-h-[34px] px-2 py-1 rounded border text-xs font-medium transition-colors ${
                          zenFontSize === sz.id
                            ? zenTheme === 'night'
                              ? 'bg-sky-200 text-slate-950 border-sky-200'
                              : 'bg-[#1B365D] text-white border-[#1B365D]'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] uppercase tracking-widest opacity-65">
                    Ambiance papier
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'paper', label: 'Papier' },
                        { id: 'sepia', label: 'Sépia' },
                        { id: 'night', label: 'Nuit' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setZenTheme(opt.id)}
                        aria-pressed={zenTheme === opt.id}
                        className={`min-h-[34px] px-2 py-1 rounded border text-xs font-medium transition-colors ${
                          zenTheme === opt.id
                            ? zenTheme === 'night'
                              ? 'bg-sky-200 text-slate-950 border-sky-200'
                              : 'bg-[#1B365D] text-white border-[#1B365D]'
                            : 'border-current/20 opacity-80 hover:opacity-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {showMusicPanel && (
              <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] right-3 sm:top-[calc(4rem+env(safe-area-inset-top))] sm:right-6 z-20 w-[min(92vw,420px)] max-h-[75vh] overflow-y-auto">
                <ReadingMusicPanel
                  controller={audioController}
                  authorName={publicAuthorLabel}
                  authorFavoriteMusic={authorPinnedMusic}
                  compactPopover={true}
                  onClose={() => setShowMusicPanel(false)}
                />
              </div>
            )}

            {showAudioDescriptionPanel && !isReadingBlocked && (
              <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] right-3 sm:top-[calc(4rem+env(safe-area-inset-top))] sm:right-6 z-20 w-[min(92vw,480px)] shadow-xl">
                <ReadingAudioDescriptionBar
                  controller={audioDescController}
                  paragraphFocusMode={paragraphFocusMode}
                  onToggleParagraphFocusMode={() => setParagraphFocusMode((p) => !p)}
                  onOpenSetup={() => {
                    setAudioSetupDefaultCar(false);
                    setShowAudioSetupModal(true);
                  }}
                  onOpenListeningScreen={() => {
                    setShowAudioDescriptionPanel(false);
                    setShowAudioScreen(true);
                  }}
                  zenNight={zenTheme === 'night'}
                  zenSepia={zenTheme === 'sepia'}
                  onClose={() => setShowAudioDescriptionPanel(false)}
                />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1 flex items-center gap-2 overflow-hidden">
                  {hasOriginSalon ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (story.customSalonId && onEnterCustomSalon) {
                          onEnterCustomSalon(story.customSalonId);
                        } else if (onEnterSalon) {
                          onEnterSalon(story.theme);
                        }
                      }}
                      title={`Salon d’origine : ${originSalonLabel} — Cliquer pour ouvrir ce salon`}
                      aria-label={`Ouvrir le salon d’origine : ${originSalonLabel}`}
                      style={{
                        ['--pill-bg' as string]: originPalette?.softBg ?? '#F4F0E8',
                        borderColor: originPalette?.borderTint ?? '#D6D3D1',
                        color: originPalette?.textAccent ?? '#1B365D',
                      }}
                      className="group relative inline-flex items-center gap-1 px-2.5 py-1 rounded border bg-[var(--pill-bg)] dark:bg-stone-800 text-[11px] font-medium hover:brightness-95 transition max-w-full cursor-pointer dark:brightness-125"
                    >
                      <span className="truncate">{originSalonLabel}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0 opacity-80 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                    </button>
                  ) : onOpenPeleMele ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPeleMele();
                      }}
                      title="Histoire libre publiée hors salon — Voir tout Pêle-mêle"
                      className="group relative inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 text-[11px] font-medium hover:border-stone-400 transition max-w-full cursor-pointer"
                    >
                      <span className="truncate">{originSalonLabel}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 text-[11px] font-medium truncate max-w-full">
                      {originSalonLabel}
                    </span>
                  )}
                  {(story.customSalonVisibility === 'private' || story.visibility === 'private') && (
                    <span className="hidden sm:inline text-[11px] text-[#1E3A8A] dark:text-sky-300 font-medium whitespace-nowrap shrink-0">
                      {story.customSalonVisibility === 'private' ? 'Salon privé' : 'Brouillon'}
                    </span>
                  )}
                  <MatureContentBadge
                    minAge={story.minAge}
                    isMature={story.isMature}
                    adultCharterBypass={story.adultCharterBypass}
                    preventionFlags={story.preventionFlags}
                  />
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {audioController.activeTrack && (
                    <button
                      type="button"
                      onClick={() => void audioController.togglePlayPause()}
                      aria-label={
                        audioController.isPlaying
                          ? 'Mettre la musique en pause'
                          : 'Reprendre la musique'
                      }
                      title={audioController.isPlaying ? 'Pause' : 'Lecture'}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-md text-xs font-medium text-[#1B365D] dark:text-sky-200 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center gap-1.5 transition-colors shrink-0"
                    >
                      {audioController.isPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                      <span className="max-w-[100px] truncate hidden md:inline">
                        {audioController.activeTrack.title}
                      </span>
                    </button>
                  )}
                  {audioController.isExternalEmbedActive && (
                    <button
                      type="button"
                      onClick={audioController.toggleEmbedBackground}
                      aria-label={
                        audioController.embedBackground
                          ? 'Afficher le lecteur vidéo'
                          : 'Mettre la vidéo en arrière-plan'
                      }
                      title={
                        audioController.embedBackground
                          ? 'Afficher la vidéo'
                          : 'Mettre en arrière-plan'
                      }
                      className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:border-stone-400 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      {audioController.embedBackground ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">Vidéo</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span className="hidden md:inline">Arrière-plan</span>
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMusicPanel((prev) => !prev)}
                    aria-label="Musique et bruitages de lecture"
                    aria-expanded={showMusicPanel}
                    className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      showMusicPanel || audioController.isPlaying || audioController.ambient.activeCount > 0
                        ? 'border-[#1B365D] bg-[#1B365D] text-white'
                        : 'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:text-stone-900 dark:hover:text-white hover:border-stone-400'
                    }`}
                  >
                    {audioController.isPlaying ? (
                      <Disc3 className="w-3.5 h-3.5 lisiere-disc-spin" />
                    ) : (
                      <Music2 className="w-3.5 h-3.5" />
                    )}
                    <span className="max-w-[140px] truncate hidden sm:inline">
                      {audioController.activeTrack ? 'Changer' : 'Musique'}
                      {audioController.ambient.activeCount > 0
                        ? ` · +${audioController.ambient.activeCount}`
                        : ''}
                    </span>
                  </button>
                  {!isReadingBlocked && (
                    <button
                      type="button"
                      onClick={() => setZenMode(true)}
                      aria-label="Activer le Mode lecture zen"
                      aria-pressed={false}
                      className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-md border border-[#1B365D]/35 dark:border-sky-400/40 bg-[#F3F6FA] dark:bg-stone-800 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:bg-[#1B365D] hover:text-white dark:hover:bg-sky-600 dark:hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Zen</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fermer la lecture"
                    className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-md text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {showMusicPanel && (
              <div className="max-h-[42vh] overflow-y-auto shrink-0">
                <ReadingMusicPanel
                  controller={audioController}
                  authorName={publicAuthorLabel}
                  authorFavoriteMusic={authorPinnedMusic}
                  onClose={() => setShowMusicPanel(false)}
                />
              </div>
            )}
          </>
        )}

        <div
          ref={scrollContainerRef}
          onScroll={handleArticleScroll}
          className={
            zenMode
              ? 'flex-1 min-h-0 overflow-y-auto px-5 sm:px-12 pt-12 pb-32 sm:pt-20 sm:pb-40'
              : 'flex-1 min-h-0 overflow-y-auto px-4 sm:px-12 pt-8 pb-12 sm:pt-12 sm:pb-16'
          }
        >
          <article className={`mx-auto ${zenMode ? 'max-w-[60ch]' : 'max-w-prose'}`}>
            {(() => {
              const categoryBanner = !zenMode ? (
                <div
                  className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] uppercase tracking-widest font-semibold ${
                    isRoman
                      ? 'text-[#1B365D] dark:text-[#93B4E2]'
                      : 'text-[#9A3B29] dark:text-[#E59887]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isRoman ? (
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Feather className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{isRoman ? 'Roman' : 'Confession'}</span>
                  </span>
                  {isRoman && story.novelGenre && (
                    <>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="text-stone-700 dark:text-stone-300">
                        {NOVEL_GENRE_LABELS[story.novelGenre]}
                      </span>
                    </>
                  )}
                  {isRoman && totalChapters > 1 && (
                    <>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="tabular-nums text-stone-600 dark:text-stone-400">
                        Ch. {activeChapterIdx + 1}/{totalChapters}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="opacity-45">
                    ·
                  </span>
                  <span className="tabular-nums text-stone-500 dark:text-stone-400 font-normal normal-case tracking-normal">
                    {displayedMinutes} min
                  </span>
                </div>
              ) : null;

              if (!zenMode && isRoman) {
                return (
                  <div className="flex flex-col sm:flex-row items-start gap-5 mb-5">
                    <NovelCoverArt
                      coverUrl={story.coverUrl}
                      title={story.title}
                      genre={story.novelGenre}
                      size="lg"
                      showFallbackWhenMissing={true}
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      {categoryBanner}
                      {story.promptQuestion && (
                        <p className="text-xs text-stone-500 dark:text-stone-400 italic">
                          « {story.promptQuestion} »
                        </p>
                      )}
                      <h1
                        id="reader-story-title"
                        className="font-display text-3xl sm:text-4xl font-medium leading-tight text-stone-900 dark:text-stone-100"
                        style={{ textWrap: 'balance' }}
                      >
                        {story.title}
                      </h1>
                    </div>
                  </div>
                );
              }

              return (
                <div className={zenMode ? 'mb-8 sm:mb-10' : 'mb-4 space-y-2'}>
                  {categoryBanner}
                  {!zenMode && story.promptQuestion && (
                    <p className="text-xs text-stone-500 dark:text-stone-400 italic">
                      « {story.promptQuestion} »
                    </p>
                  )}

                  <h1
                    id="reader-story-title"
                    className={`font-display text-3xl sm:text-4xl font-medium leading-tight ${
                      zenMode
                        ? zenTheme === 'night'
                          ? 'text-[#F5F0E6]'
                          : 'text-stone-900'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                    style={{ textWrap: 'balance' }}
                  >
                    {story.title}
                  </h1>
                </div>
              );
            })()}

            {!zenMode && (
              <div className="pb-5 border-b border-stone-200 dark:border-stone-800 mb-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-stone-600 dark:text-stone-400">
                  <div className="flex flex-wrap items-center gap-2">
                    {isAnonymousStory ? (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <span className="font-medium text-stone-700 dark:text-stone-300 inline-flex items-center gap-1.5">
                          <EyeOff className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                          <span>
                            Auteur anonyme{isAuthor ? ' (votre texte)' : ''}
                          </span>
                        </span>
                        {isAuthor && !confirmClaimAnon && (
                          <button
                            type="button"
                            onClick={() => {
                              setClaimError(null);
                              setConfirmClaimAnon(true);
                            }}
                            className="px-2.5 py-0.5 rounded border border-[#CBD6E6] dark:border-stone-700 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 text-xs font-medium hover:bg-[#E7EEF7] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Revendiquer cet écrit</span>
                          </button>
                        )}
                      </span>
                    ) : (
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenMemberWall(story.authorId);
                          }}
                          className="font-medium text-stone-900 dark:text-stone-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline inline-flex items-center gap-1.5"
                        >
                          <UserIcon className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                          <span>{story.authorName}</span>
                        </button>
                        <RoleBadgesRow
                          isAdmin={Boolean(
                            authorProfile?.isAdmin || adminUserIds?.has(story.authorId)
                          )}
                          isModerator={storySalonModeratorIds.has(story.authorId)}
                          profileBadges={
                            authorProfile?.badges ?? profilesByUserId.get(story.authorId)?.badges
                          }
                          engagementBadges={engagementByAuthor.get(story.authorId)?.badges}
                          compact
                          iconOnly
                        />
                        {!isAuthor && (
                          <button
                            type="button"
                            disabled={favAuthorBusy}
                            onClick={async () => {
                              if (!user) {
                                await signInWithGoogle();
                                return;
                              }
                              setFavAuthorBusy(true);
                              try {
                                await toggleFavoriteAuthor(
                                  user.uid,
                                  story.authorId,
                                  story.authorName
                                );
                              } catch (err) {
                                console.error('Erreur auteur favori:', err);
                              } finally {
                                setFavAuthorBusy(false);
                              }
                            }}
                            aria-pressed={favoriteAuthors.some((a) => a.authorId === story.authorId)}
                            title={
                              favoriteAuthors.some((a) => a.authorId === story.authorId)
                                ? 'Retirer des auteurs favoris'
                                : 'Suivre cet auteur dans Pour vous'
                            }
                            className={`px-2 py-0.5 rounded border text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                              favoriteAuthors.some((a) => a.authorId === story.authorId)
                                ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300'
                                : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:border-[#1B365D] hover:text-[#1B365D]'
                            } disabled:opacity-50`}
                          >
                            <Star
                              className={`w-3 h-3 ${
                                favoriteAuthors.some((a) => a.authorId === story.authorId)
                                  ? 'fill-current'
                                  : ''
                              }`}
                            />
                            <span>
                              {favoriteAuthors.some((a) => a.authorId === story.authorId)
                                ? 'Suivi'
                                : 'Suivre'}
                            </span>
                          </button>
                        )}
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatFrenchDate(story.createdAt?.toDate() ?? null)}</span>
                    {isRoman && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{RELEASE_CADENCE_LABELS[story.releaseCadence ?? 'hebdomadaire']}</span>
                        <span aria-hidden="true">·</span>
                        <span>{SERIES_STATUS_LABELS[story.seriesStatus ?? 'en-cours']}</span>
                      </>
                    )}
                  </div>

                  <TaggedMembersRow
                    story={story}
                    onOpenMemberWall={(uid) => {
                      onClose();
                      onOpenMemberWall(uid);
                    }}
                  />

                  {isRoman && isAuthor && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={statusToggleBusy}
                        onClick={() => void handleToggleSeriesStatus()}
                        className="min-h-[34px] px-3 py-1 text-xs font-medium text-stone-800 dark:text-stone-200 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {story.seriesStatus === 'termine'
                            ? 'Rouvrir en cours'
                            : 'Marquer terminé'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowChapterForm((prev) => !prev)}
                        className="min-h-[34px] px-3 py-1 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Publier le chapitre {totalChapters + 1}</span>
                      </button>
                    </div>
                  )}
                </div>
                {statusToggleError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                    {statusToggleError}
                  </p>
                )}

                {isAuthor && isAnonymousStory && confirmClaimAnon && (
                  <div className="rounded-md border border-[#CBD6E6] dark:border-stone-700 bg-[#F3F6FA] dark:bg-stone-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 text-stone-800 dark:text-stone-200">
                      <p className="font-medium text-stone-900 dark:text-stone-100">
                        Revendiquer la paternité de cet écrit ?
                      </p>
                      <p className="text-stone-600 dark:text-stone-400">
                        Votre nom ({profile?.displayName || user?.displayName || 'Auteur'}) remplace « Auteur anonyme » sur ce récit et le relie à votre profil.
                      </p>
                      {claimError && (
                        <p role="alert" className="text-red-700 dark:text-red-400 pt-1">
                          {claimError}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={claimBusy}
                        onClick={() => void handleClaimAnonymousInReader()}
                        className="min-h-[34px] px-3 py-1 rounded bg-[#1B365D] dark:bg-sky-700 text-white font-medium hover:bg-[#132744] disabled:opacity-50 whitespace-nowrap"
                      >
                        {claimBusy ? 'Publication…' : 'Confirmer'}
                      </button>
                      <button
                        type="button"
                        disabled={claimBusy}
                        onClick={() => {
                          setConfirmClaimAnon(false);
                          setClaimError(null);
                        }}
                        className="min-h-[34px] px-3 py-1 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:border-stone-500 whitespace-nowrap"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

                {/* Audio Description, Listening Screen & Focus Animation Bar */}
                {!isReadingBlocked && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setParagraphFocusMode((prev) => !prev)}
                        aria-pressed={paragraphFocusMode}
                        className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          paragraphFocusMode
                            ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300'
                            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-[#1B365D]'
                        }`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Focus</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (audioDescController.isPlaying) {
                            setShowAudioDescriptionPanel((prev) => !prev);
                          } else {
                            setAudioSetupDefaultCar(false);
                            setShowAudioSetupModal(true);
                          }
                        }}
                        aria-expanded={showAudioDescriptionPanel}
                        className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                          showAudioDescriptionPanel || audioDescController.isPlaying
                            ? 'border-[#1B365D] dark:border-sky-500 bg-[#1B365D] dark:bg-sky-700 text-white'
                            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] hover:text-[#1B365D]'
                        }`}
                      >
                        <Headphones className="w-3.5 h-3.5" />
                        <span>
                          {audioDescController.isPlaying ? 'Audio actif' : 'Lecture audio'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (audioDescController.isPlaying) {
                            setShowAudioScreen(true);
                          } else {
                            setAudioSetupDefaultCar(true);
                            setShowAudioSetupModal(true);
                          }
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-[#1B365D] hover:text-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                      >
                        <CarFront className="w-3.5 h-3.5" />
                        <span>Écoute</span>
                      </button>
                      {activeChapterThemeTrack &&
                        activeChapterThemeKey &&
                        !audioController.activeTrack && (
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = parseMusicSource(activeChapterThemeTrack.mediaUrl);
                              const safeArtist =
                                activeChapterThemeTrack.artist ||
                                (isAnonymousStory ? 'Proposé par l’auteur' : story.authorName);
                              setThemeDecisionByKey((prev) => ({
                                ...prev,
                                [activeChapterThemeKey]: 'accepted',
                              }));
                              void audioController.playTrack(
                                parsed.type === 'audio' && parsed.originalUrl
                                  ? {
                                      id: `chapter_theme_${activeChapterThemeKey}`,
                                      title: activeChapterThemeTrack.title,
                                      artist: safeArtist,
                                      source: 'link',
                                      externalUrl: parsed.originalUrl,
                                      streamUrl: parsed.originalUrl,
                                    }
                                  : {
                                      id: `chapter_theme_${activeChapterThemeKey}`,
                                      title: activeChapterThemeTrack.title,
                                      artist: safeArtist,
                                      source: parsed.type === 'youtube' ? 'youtube' : 'link',
                                      externalUrl: activeChapterThemeTrack.mediaUrl,
                                    }
                              );
                            }}
                            className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#1B365D]/35 dark:border-sky-500/40 bg-[#F3F6FA] dark:bg-stone-800 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:bg-[#E7EEF7] dark:hover:bg-stone-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Music2 className="w-3.5 h-3.5" />
                            <span className="max-w-[150px] truncate">
                              {activeChapterThemeTrack.title}
                            </span>
                          </button>
                        )}
                      {authorPinnedMusic &&
                        !audioController.activeTrack &&
                        authorPinnedMusic.mediaUrl !== activeChapterThemeTrack?.mediaUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            void audioController.playAuthorMusic(
                              authorPinnedMusic,
                              publicAuthorLabel
                            )
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-[#1B365D] hover:text-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span className="max-w-[140px] truncate">
                            {authorPinnedMusic.title}
                          </span>
                        </button>
                      )}
                    </div>

                    {showAudioDescriptionPanel && (
                      <ReadingAudioDescriptionBar
                        controller={audioDescController}
                        paragraphFocusMode={paragraphFocusMode}
                        onToggleParagraphFocusMode={() => setParagraphFocusMode((p) => !p)}
                        onOpenSetup={() => {
                          setAudioSetupDefaultCar(false);
                          setShowAudioSetupModal(true);
                        }}
                        onOpenListeningScreen={() => {
                          setShowAudioDescriptionPanel(false);
                          setShowAudioScreen(true);
                        }}
                        onClose={() => setShowAudioDescriptionPanel(false)}
                      />
                    )}
                  </div>
                )}

                {currentStoryQuotes.length > 0 && (
                  <div className="flex items-center justify-end text-xs">
                    <button
                      type="button"
                      onClick={() => setShowStoryQuotesDrawer((prev) => !prev)}
                      className="font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums"
                    >
                      <Quote className="w-3.5 h-3.5" />
                      <span>
                        {currentStoryQuotes.length} citation{currentStoryQuotes.length > 1 ? 's' : ''}
                      </span>
                    </button>
                  </div>
                )}

                {showStoryQuotesDrawer && currentStoryQuotes.length > 0 && (
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
                        Vos citations de ce récit ({currentStoryQuotes.length})
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowStoryQuotesDrawer(false)}
                        className="text-xs text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Masquer
                      </button>
                    </div>
                    <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                      {currentStoryQuotes.map((q) => (
                        <li
                          key={q.quoteId}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <p className="font-display text-sm text-stone-900 dark:text-stone-100 leading-relaxed">
                              « {q.quoteText} »
                            </p>
                            {isRoman && (
                              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                                Chapitre {q.chapterNumber}
                                {q.chapterTitle ? ` · ${q.chapterTitle}` : ''}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setQuoteCardDraft({
                                  quoteText: q.quoteText,
                                  storyTitle: q.storyTitle,
                                  authorDisplayName: q.storyAuthorName,
                                })
                              }
                              title="Créer une carte de citation illustrée"
                              aria-label="Créer une carte de citation illustrée"
                              className="px-2 py-1 rounded border border-stone-200 dark:border-stone-700 text-[11px] font-medium text-[#1B365D] dark:text-sky-300 hover:border-[#1B365D] inline-flex items-center gap-1"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Carte</span>
                            </button>
                            <button
                              type="button"
                              disabled={quoteBusy}
                              onClick={() => void handleDeleteHighlight(q.quoteId)}
                              aria-label="Retirer cette citation"
                              className="p-1.5 text-stone-400 hover:text-red-700 dark:hover:text-red-400 rounded transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {!zenMode && isAuthor && !formatCompliance.compliant && (
              <div className="mb-6 bg-amber-50/90 dark:bg-sky-950/35 border border-amber-300 dark:border-sky-800/70 rounded-lg p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-950 dark:text-sky-200">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-sky-400 shrink-0" />
                  <span>
                    Régulation rétroactive : {formatCompliance.shortReason}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-amber-950 dark:text-sky-100 leading-relaxed">
                  {story.visibility === 'public'
                    ? `Ce récit publié avant l’entrée en vigueur des nouveaux seuils est actuellement masqué des salons publics. ${formatCompliance.detailReason}`
                    : formatCompliance.detailReason}
                </p>
                {privatizeError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                    {privatizeError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {onEditStory && (
                    <button
                      type="button"
                      onClick={() => onEditStory(story)}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Compléter pour republier</span>
                    </button>
                  )}
                  {story.visibility === 'public' && (
                    <button
                      type="button"
                      disabled={privatizeBusy}
                      onClick={async () => {
                        setPrivatizeError(null);
                        setPrivatizeBusy(true);
                        try {
                          await updateStoryVisibility(story.storyId, 'private');
                          onClose();
                        } catch (err) {
                          setPrivatizeError(
                            formatFriendlyFirestoreError(
                              err,
                              'Impossible de passer ce récit en brouillon privé.'
                            )
                          );
                        } finally {
                          setPrivatizeBusy(false);
                        }
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-md border border-amber-300 dark:border-sky-700 bg-white dark:bg-stone-900 text-amber-950 dark:text-sky-200 text-xs font-medium hover:border-amber-500 inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {privatizeBusy ? 'En cours…' : 'Passer en brouillon privé'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {isBlockedByRetroactiveRule ? (
              <div className="my-4 bg-white dark:bg-stone-900 border border-amber-300 dark:border-sky-800/70 rounded-lg p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-sky-400 shrink-0" />
                  <h2 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100">
                    Publication suspendue par régulation rétroactive
                  </h2>
                </div>
                <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                  Lisière exige désormais plus de 3 lignes pour les confessions et au moins 2 pages par chapitre de roman, y compris sur les récits publiés avant la mise à jour. Ce texte ne remplit pas encore ce seuil ({formatCompliance.shortReason}) et reste retiré des salons tant que son auteur ne l’a pas complété.
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-md hover:border-stone-500"
                  >
                    Revenir aux récits
                  </button>
                </div>
              </div>
            ) : ageBlockReason !== null ? (
              <div className="my-4 bg-white dark:bg-stone-900 border border-rose-200 dark:border-rose-900/70 rounded-xl p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0" />
                  <h2 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100">
                    {isAdult18Story(story)
                      ? 'Catégorie +18 · Public avisé'
                      : 'Contenu protégé par limite d’âge'}
                  </h2>
                  <MatureContentBadge
                    minAge={story.minAge}
                    isMature={story.isMature}
                    adultCharterBypass={story.adultCharterBypass}
                    preventionFlags={story.preventionFlags}
                  />
                </div>
                <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">{ageBlockReason}</p>
                {isAdult18Story(story) && (
                  <div className="rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 space-y-2">
                    <p className="text-xs font-medium text-rose-950 dark:text-rose-200">
                      Avertissements & indicateurs de prévention :
                    </p>
                    <AdultPreventionFlagsRow
                      minAge={story.minAge}
                      isMature={story.isMature}
                      adultCharterBypass={story.adultCharterBypass}
                      preventionFlags={story.preventionFlags}
                      matureReason={story.matureReason}
                    />
                  </div>
                )}
                {user && viewerAge === null && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const parsed = Number(inlineAgeInput);
                      if (
                        !Number.isFinite(parsed) ||
                        parsed < FIELD_LIMITS.userAge.min ||
                        parsed > FIELD_LIMITS.userAge.max
                      ) {
                        setInlineAgeError(
                          `Indiquez un âge compris entre ${FIELD_LIMITS.userAge.min} et ${FIELD_LIMITS.userAge.max} ans.`
                        );
                        return;
                      }
                      setInlineAgeError(null);
                      setInlineAgeBusy(true);
                      try {
                        await updateUserAgeProfile(user.uid, parsed);
                      } catch (err) {
                        setInlineAgeError(
                          formatFriendlyFirestoreError(
                            err,
                            'Impossible d’enregistrer votre âge pour le moment.'
                          )
                        );
                      } finally {
                        setInlineAgeBusy(false);
                      }
                    }}
                    className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-950 p-3.5 space-y-2.5"
                  >
                    <label
                      htmlFor="reader-inline-age-input"
                      className="block text-xs font-medium text-stone-800 dark:text-stone-200"
                    >
                      Renseigner directement votre âge ({FIELD_LIMITS.userAge.min}–{FIELD_LIMITS.userAge.max} ans)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="reader-inline-age-input"
                        type="number"
                        min={FIELD_LIMITS.userAge.min}
                        max={FIELD_LIMITS.userAge.max}
                        value={inlineAgeInput}
                        onChange={(e) => {
                          setInlineAgeInput(e.target.value);
                          setInlineAgeError(null);
                        }}
                        placeholder="Votre âge"
                        className="w-28 min-h-[38px] px-3 py-1.5 rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        disabled={inlineAgeBusy}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] disabled:opacity-60 whitespace-nowrap"
                      >
                        {inlineAgeBusy ? 'Enregistrement…' : 'Confirmer mon âge'}
                      </button>
                    </div>
                    {inlineAgeError && (
                      <p role="alert" className="text-xs text-rose-700 dark:text-rose-300">
                        {inlineAgeError}
                      </p>
                    )}
                  </form>
                )}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {!user ? (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] whitespace-nowrap"
                    >
                      Se connecter avec Google
                    </button>
                  ) : (
                    onOpenAgeSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAgeSettings();
                        }}
                        className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-800 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-md hover:border-stone-500 whitespace-nowrap"
                      >
                        Paramètres d’âge
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-md hover:border-stone-500 whitespace-nowrap"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            ) : needsMatureGate ? (
              <div
                className={`my-4 bg-white dark:bg-stone-900 rounded-xl p-6 sm:p-8 space-y-4 border ${
                  isAdult18Story(story)
                    ? 'border-rose-200 dark:border-rose-900/70'
                    : 'border-amber-300 dark:border-sky-800/70'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <ShieldAlert
                    className={`w-5 h-5 shrink-0 ${
                      isAdult18Story(story)
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-amber-700 dark:text-sky-400'
                    }`}
                  />
                  <h2 className="font-display text-xl sm:text-2xl font-medium text-stone-900 dark:text-stone-100">
                    {isAdult18Story(story)
                      ? 'Catégorie +18 · Public avisé'
                      : 'Avertissement · Contenu mature'}
                  </h2>
                  <MatureContentBadge
                    minAge={story.minAge}
                    isMature={story.isMature}
                    adultCharterBypass={story.adultCharterBypass}
                    preventionFlags={story.preventionFlags}
                  />
                </div>

                {isAdult18Story(story) ? (
                  <>
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/75 dark:bg-rose-950/35 p-4 space-y-3">
                      <p className="font-display text-lg font-medium text-rose-950 dark:text-rose-100 leading-snug">
                        Cette histoire et ce contenu sont destinés à un public avisé (+18). Voulez-vous vraiment le lire ?
                      </p>
                      <p className="text-xs text-rose-900/90 dark:text-rose-200/90 leading-relaxed">
                        Classé en catégorie +18, ce récit outrepasse les restrictions habituelles de ton et de registre de la charte éditoriale (tout en restant soumis aux règles absolues de sécurité). Prenez connaissance des indicateurs de prévention ci-dessous avant d’ouvrir le texte.
                      </p>
                      <AdultPreventionFlagsRow
                        minAge={story.minAge}
                        isMature={story.isMature}
                        adultCharterBypass={story.adultCharterBypass}
                        preventionFlags={story.preventionFlags}
                        matureReason={story.matureReason}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                      Même si ce récit est adapté à votre tranche d’âge, il aborde des thèmes sensibles ou matures. Prenez connaissance de cet avertissement avant de poursuivre la lecture.
                    </p>
                    {(story.matureReason || (story.preventionFlags && story.preventionFlags.length > 0)) && (
                      <div className="rounded-lg border border-amber-200 dark:border-sky-800 bg-amber-50/75 dark:bg-sky-950/40 px-3.5 py-2.5 space-y-2">
                        <AdultPreventionFlagsRow
                          minAge={story.minAge}
                          isMature={story.isMature}
                          adultCharterBypass={story.adultCharterBypass}
                          preventionFlags={story.preventionFlags}
                          matureReason={story.matureReason}
                        />
                      </div>
                    )}
                  </>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setMatureAcknowledged(true)}
                    className={`min-h-[42px] px-5 py-2 text-xs font-medium text-white rounded-full transition-opacity hover:opacity-95 whitespace-nowrap ${
                      isAdult18Story(story)
                        ? 'bg-rose-800 dark:bg-rose-700'
                        : 'bg-[#1B365D] dark:bg-sky-700'
                    }`}
                  >
                    {isAdult18Story(story)
                      ? 'Oui, je veux vraiment le lire (+18)'
                      : 'J’ai compris — Afficher le récit'}
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-full hover:border-stone-500 whitespace-nowrap"
                  >
                    {isAdult18Story(story) ? 'Non, revenir aux récits' : 'Revenir aux récits'}
                  </button>
                </div>
              </div>
            ) : capsuleState.isLockedForViewer ? (
              <div className="my-4 bg-white dark:bg-stone-900 border border-[#CBD6E6] dark:border-sky-800/70 rounded-xl p-6 sm:p-8 space-y-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#1B365D] dark:bg-sky-800 text-white flex items-center justify-center shrink-0">
                      {capsuleState.isTimeLocked ? (
                        <Clock className="w-5 h-5" />
                      ) : (
                        <KeyRound className="w-5 h-5" />
                      )}
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] uppercase tracking-widest text-[#1B365D] dark:text-sky-300 font-semibold">
                        {capsuleState.isTimeLocked && capsuleState.isRiddleLocked
                          ? 'Capsule temporelle & message secret'
                          : capsuleState.isTimeLocked
                            ? 'Capsule temporelle scellée'
                            : 'Message protégé par énigme'}
                      </p>
                      <h2 className="font-display text-xl sm:text-2xl font-medium text-stone-900 dark:text-stone-100">
                        {capsuleState.isTimeLocked
                          ? `Ouverture prévue ${capsuleState.countdownLabel.toLowerCase()}`
                          : 'Répondez à l’énigme pour découvrir le texte'}
                      </h2>
                    </div>
                  </div>
                </div>

                {capsuleState.isTimeLocked && (
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-950 p-4 space-y-1.5">
                    <p className="text-xs font-medium text-stone-900 dark:text-stone-100">
                      Date d’ouverture : {capsuleState.unlockDateLabel}
                    </p>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      L’auteur a scellé cet écrit jusqu’à cette date. Revenez à l’ouverture pour découvrir l’intégralité du texte.
                    </p>
                  </div>
                )}

                {capsuleState.isRiddleLocked && story.riddleQuestion && (
                  <form onSubmit={handleUnlockRiddle} className="space-y-3.5 pt-1">
                    <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-950 p-4 space-y-2">
                      <p className="text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400">
                        Énigme de l’auteur
                      </p>
                      <p className="font-display text-lg text-stone-900 dark:text-stone-100 leading-snug">
                        « {story.riddleQuestion} »
                      </p>
                      {story.riddleHint && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowRiddleHint((prev) => !prev)}
                            className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                          >
                            <HelpCircle className="w-3.5 h-3.5" />
                            <span>
                              {showRiddleHint ? 'Masquer l’indice' : 'Afficher l’indice'}
                            </span>
                          </button>
                          {showRiddleHint && (
                            <p className="mt-2 text-xs text-stone-700 dark:text-stone-300 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded px-3 py-2">
                              Indice : {story.riddleHint}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={riddleAttempt}
                        onChange={(e) => setRiddleAttempt(e.target.value)}
                        placeholder="Votre réponse…"
                        aria-label="Réponse à l’énigme"
                        className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        disabled={riddleChecking}
                        className="min-h-[44px] px-5 py-2 rounded-lg bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-semibold hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
                      >
                        <Unlock className="w-4 h-4" />
                        <span>{riddleChecking ? 'Vérification…' : 'Ouvrir le message'}</span>
                      </button>
                    </div>

                    {riddleError && (
                      <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                        {riddleError}
                      </p>
                    )}
                  </form>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    Par {publicAuthorLabel}
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-md hover:border-stone-500"
                  >
                    Revenir aux récits
                  </button>
                </div>
              </div>
            ) : (
              <>
                {!zenMode && capsuleState.isAuthorBypass && (
                  <div className="mb-5 px-3.5 py-2.5 rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 text-xs text-[#1B365D] dark:text-sky-200 flex flex-wrap items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>
                      Aperçu auteur : ce texte est actuellement{' '}
                      {capsuleState.isTimeLocked
                        ? `scellé jusqu’au ${capsuleState.unlockDateLabel}`
                        : ''}
                      {capsuleState.isTimeLocked && capsuleState.isRiddleLocked ? ' et ' : ''}
                      {capsuleState.isRiddleLocked ? 'protégé par votre énigme' : ''}.
                    </span>
                  </div>
                )}

                {!zenMode && storyIsMature && (
                  <div
                    className={`mb-6 px-3.5 py-2.5 rounded-lg border text-xs space-y-1.5 ${
                      isAdult18Story(story)
                        ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/75 dark:bg-rose-950/35 text-rose-950 dark:text-rose-200'
                        : 'border-amber-200 dark:border-sky-800/70 bg-amber-50/75 dark:bg-sky-950/35 text-amber-950 dark:text-sky-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldAlert
                        className={`w-4 h-4 shrink-0 ${
                          isAdult18Story(story)
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-sky-400'
                        }`}
                      />
                      <span className="font-semibold">
                        {isAdult18Story(story)
                          ? 'Catégorie +18 · Public avisé'
                          : 'Contenu mature'}
                      </span>
                      {story.matureReason && !isAdult18Story(story) && (
                        <span>· {story.matureReason}</span>
                      )}
                    </div>
                    {isAdult18Story(story) && (
                      <AdultPreventionFlagsRow
                        minAge={story.minAge}
                        isMature={story.isMature}
                        adultCharterBypass={story.adultCharterBypass}
                        preventionFlags={story.preventionFlags}
                        matureReason={story.matureReason}
                        compact
                      />
                    )}
                  </div>
                )}

            {/* Chapter Navigation Rail for Serialized Novels */}
            {!zenMode && isRoman && (
              <div className="mb-8 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                  <span className="uppercase tracking-widest inline-flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    Table des chapitres
                  </span>
                  <span className="tabular-nums">
                    {totalChapters} chapitre{totalChapters > 1 ? 's' : ''}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveChapterIdx(0)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded border transition-colors ${
                      activeChapterIdx === 0
                        ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                        : 'bg-[#FBF9F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                    }`}
                  >
                    Chapitre 1
                  </button>
                  {chapters.map((chap, idx) => {
                    const chapIdx = idx + 1;
                    const active = activeChapterIdx === chapIdx;
                    return (
                      <button
                        key={chap.chapterId}
                        type="button"
                        onClick={() => setActiveChapterIdx(chapIdx)}
                        className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded border transition-colors ${
                          active
                            ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                            : 'bg-[#FBF9F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                        }`}
                      >
                        Ch. {chap.chapterNumber} · {chap.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Author Next-Chapter Form */}
            {!zenMode && isRoman && isAuthor && showChapterForm && (
              <form
                onSubmit={handleAddChapter}
                className="mb-8 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-md p-5 space-y-4"
              >
                <h2 className="font-display text-lg font-medium text-stone-900 dark:text-stone-100">
                  Publier le chapitre {totalChapters + 1}
                </h2>
                <div>
                  <label htmlFor="chap-title" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Titre du chapitre
                  </label>
                  <input
                    id="chap-title"
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.chapterTitle.max}
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="Ex. La gare du matin…"
                    className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                  />
                </div>
                <div>
                  <label htmlFor="chap-content" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Texte du chapitre
                  </label>
                  <textarea
                    id="chap-content"
                    rows={8}
                    required
                    maxLength={FIELD_LIMITS.chapterContent.max}
                    value={chapterContent}
                    onChange={(e) => setChapterContent(e.target.value)}
                    placeholder="Poursuivez votre histoire (minimum 2 pages / 3 000 caractères)…"
                    className="w-full px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm leading-relaxed text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                  />
                  <div
                    className={`mt-1.5 px-3 py-1.5 rounded border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                      inlineChapterLengthEval.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50/70 dark:bg-sky-950/40 border-amber-200 dark:border-sky-800 text-amber-900 dark:text-sky-200'
                    }`}
                  >
                    <span>
                      {inlineChapterLengthEval.ok
                        ? 'Longueur conforme (2 pages min.)'
                        : 'Minimum 2 pages (3 000 car.) par chapitre'}
                    </span>
                    <span className="tabular-nums">
                      {inlineChapterLengthEval.estimatedPages.toFixed(1).replace('.', ',')} / 2,0 p. ·{' '}
                      {inlineChapterLengthEval.chars.toLocaleString('fr-FR')} /{' '}
                      {inlineChapterLengthEval.minChars.toLocaleString('fr-FR')} car.
                    </span>
                  </div>
                </div>
                <ChapterMusicThemePicker
                  authorId={user?.uid ?? story.authorId}
                  value={inlineChapterThemeTrack}
                  onChange={setInlineChapterThemeTrack}
                  label={`Son à thème du chapitre ${totalChapters + 1} (facultatif)`}
                  helperText="Choisissez une musique en ligne ou depuis votre téléphone."
                  compact
                />

                <div>
                  <label htmlFor="chap-note" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Mot de fin pour les lecteurs (facultatif)
                  </label>
                  <input
                    id="chap-note"
                    type="text"
                    maxLength={FIELD_LIMITS.chapterNote.max}
                    value={chapterNote}
                    onChange={(e) => setChapterNote(e.target.value)}
                    placeholder="Ex. Prochain chapitre dimanche prochain !"
                    className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300">
                  <input
                    type="checkbox"
                    checked={markCompleted}
                    onChange={(e) => setMarkCompleted(e.target.checked)}
                    className="rounded border-stone-300 dark:border-stone-600"
                  />
                  <span>Marquer ce roman comme terminé après ce chapitre</span>
                </label>

                {chapterPlagiarismCheck &&
                  (chapterPlagiarismCheck.isSuspicious ||
                    chapterPlagiarismCheck.isModerateOverlap) &&
                  !chapterPlagiarismCheck.matchedIsOwnStory && (
                    <div
                      role="status"
                      className={`rounded-md border px-3 py-2 text-xs flex items-start gap-2 ${
                        chapterPlagiarismCheck.isSuspicious
                          ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                          : 'bg-amber-50 dark:bg-sky-950/40 border-amber-200 dark:border-sky-800 text-amber-900 dark:text-sky-200'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {chapterPlagiarismCheck.isSuspicious
                          ? `Similitude très élevée (${chapterPlagiarismCheck.similarityPercent} %) détectée avec « ${chapterPlagiarismCheck.matchedStoryTitle} ». Publiez un chapitre original.`
                          : `Attention : ${chapterPlagiarismCheck.similarityPercent} % de passages proches de « ${chapterPlagiarismCheck.matchedStoryTitle} ».`}
                      </span>
                    </div>
                  )}

                <label className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={chapterPlagiarismAttested}
                    onChange={(e) => setChapterPlagiarismAttested(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 dark:border-stone-600 text-[#1B365D]"
                  />
                  <span>
                    Je certifie que ce chapitre est une création originale conforme à la politique anti-plagiat des romans de Lisière.
                  </span>
                </label>

                {chapterError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                    {chapterError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowChapterForm(false)}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={chapterBusy}
                    className="min-h-[38px] px-4 py-1.5 text-xs font-medium text-white bg-[#1B365D] dark:bg-[#2C4F82] rounded-md hover:bg-[#132744] dark:hover:bg-[#3A639E] disabled:opacity-60"
                  >
                    {chapterBusy ? 'Publication…' : `Publier le chapitre ${totalChapters + 1}`}
                  </button>
                </div>
              </form>
            )}

            {activeFollowupChapter && (
              <div
                className={`mb-6 pb-4 border-b ${
                  zenMode && zenTheme === 'night'
                    ? 'border-stone-800'
                    : 'border-stone-200 dark:border-stone-800'
                }`}
              >
                <p
                  className={`text-xs uppercase tracking-widest ${
                    zenMode && zenTheme === 'night'
                      ? 'text-sky-200/80'
                      : 'text-[#1B365D] dark:text-[#93B4E2]'
                  }`}
                >
                  Chapitre {activeFollowupChapter.chapterNumber}
                </p>
                <h2
                  className={`font-display text-2xl font-medium mt-1 ${
                    zenMode && zenTheme === 'night'
                      ? 'text-[#F5F0E6]'
                      : 'text-stone-900 dark:text-stone-100'
                  }`}
                >
                  {activeFollowupChapter.title}
                </h2>
              </div>
            )}

            {activeFollowupChapter &&
            activeFollowupChapterEval &&
            !activeFollowupChapterEval.ok &&
            !isAuthor ? (
              <div className="my-4 bg-white dark:bg-stone-900 border border-amber-300 dark:border-sky-800/70 rounded-lg p-6 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-sky-200">
                  <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-sky-400 shrink-0" />
                  <span>
                    Chapitre {activeFollowupChapter.chapterNumber} suspendu par régulation rétroactive
                  </span>
                </div>
                <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                  Ce chapitre antérieur à la mise à jour contient moins de 2 pages ({activeFollowupChapterEval.estimatedPages.toFixed(1).replace('.', ',')} p. / 2 p. minimum) et n’est plus affiché aux lecteurs.
                </p>
              </div>
            ) : (
              <>
                {activeFollowupChapter &&
                  activeFollowupChapterEval &&
                  !activeFollowupChapterEval.ok &&
                  isAuthor && (
                    <div className="mb-5 px-3.5 py-2.5 rounded-md border border-amber-300 dark:border-sky-800/70 bg-amber-50 dark:bg-sky-950/40 text-xs text-amber-950 dark:text-sky-200">
                      Attention (auteur) : ce chapitre {activeFollowupChapter.chapterNumber} fait moins de 2 pages ({activeFollowupChapterEval.estimatedPages.toFixed(1).replace('.', ',')} p.) et est masqué aux visiteurs sous l’effet de la régulation rétroactive.
                    </div>
                  )}
                <div
                  key={`${story.storyId}-ch-${activeChapterIdx}`}
                  ref={storyParagraphsRef}
                  onMouseUp={inspectSelection}
                  onTouchEnd={() => window.setTimeout(inspectSelection, 120)}
                  className={`lisiere-chapter-enter ${
                    zenMode
                      ? `space-y-8 select-text ${zenTypefaceClass} ${zenFontClass} ${zenBodyTextClass}`
                      : 'space-y-6 select-text text-base sm:text-[17px] leading-[1.85] text-stone-800 dark:text-stone-200'
                  }`}
                >
                  {paragraphs.map((para, idx) => {
                    const activeIdx =
                      audioDescController.activeParagraphIndex !== null
                        ? audioDescController.activeParagraphIndex
                        : paragraphFocusMode
                          ? focusedParagraphIdx
                          : null;
                    const isHighlighted = activeIdx === idx;
                    const isDimmed = activeIdx !== null && activeIdx !== idx;
                    const highlightStyle =
                      zenMode && zenTheme === 'night'
                        ? 'border-l-2 border-sky-300 bg-sky-300/10 pl-3.5 py-1.5 rounded-r-md'
                        : zenMode && zenTheme === 'sepia'
                          ? 'border-l-2 border-[#8C4D0E] bg-[#EADAB8]/60 pl-3.5 py-1.5 rounded-r-md'
                          : 'border-l-2 border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA]/85 dark:bg-stone-900/90 pl-3.5 py-1.5 rounded-r-md';

                    const paraReactions = passageReactionsByParagraph.get(idx) ?? [];
                    const emotionCounts = new Map<PassageReactionEmotion, number>();
                    let notesCount = 0;
                    for (const item of paraReactions) {
                      emotionCounts.set(item.emotion, (emotionCounts.get(item.emotion) ?? 0) + 1);
                      if (item.note.trim()) notesCount += 1;
                    }
                    const myParaReaction = user
                      ? paraReactions.find((r) => r.authorId === user.uid)
                      : undefined;

                    return (
                      <div key={idx} className="group/para space-y-1.5">
                        <p
                          data-paragraph-index={idx}
                          style={{ animationDelay: `${Math.min(idx, 10) * 42}ms` }}
                          onClick={() => {
                            const sel = window.getSelection();
                            if (sel && !sel.isCollapsed) return;
                            if (audioDescController.isPlaying) {
                              audioDescController.playFromParagraph(idx);
                            } else if (paragraphFocusMode) {
                              setFocusedParagraphIdx((prev) => (prev === idx ? null : idx));
                            }
                          }}
                          className={`lisiere-paragraph-reveal lisiere-reading-paragraph ${
                            idx === 0 ? 'editorial-drop-cap' : ''
                          } ${
                            isHighlighted
                              ? `${highlightStyle} opacity-100`
                              : isDimmed
                                ? 'opacity-45'
                                : 'opacity-100'
                          } ${
                            paragraphFocusMode || audioDescController.isPlaying
                              ? 'cursor-pointer'
                              : ''
                          }`}
                        >
                          {renderHighlightedParagraph(para, idx)}
                        </p>

                        {story.visibility === 'public' && (
                          <div
                            className={`flex flex-wrap items-center gap-1.5 transition-opacity ${
                              paraReactions.length > 0
                                ? 'opacity-95'
                                : 'opacity-65 sm:opacity-0 sm:group-hover/para:opacity-100 sm:focus-within:opacity-100'
                            }`}
                          >
                            {Array.from(emotionCounts.entries()).map(([emotionId, count]) => {
                              const meta = PASSAGE_EMOTION_MAP[emotionId];
                              const isMine = myParaReaction?.emotion === emotionId;
                              return (
                                <button
                                  key={emotionId}
                                  type="button"
                                  onClick={() => openPassageModal(idx)}
                                  title={`${meta.label} (${count}) — Voir ou réagir à ce passage`}
                                  className={`px-2 py-0.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 tabular-nums transition-colors ${
                                    zenMode && zenTheme === 'night'
                                      ? isMine
                                        ? 'border-sky-300 bg-sky-300/20 text-sky-100'
                                        : 'border-slate-700 bg-slate-800/70 text-slate-300'
                                      : isMine
                                        ? 'ring-1 ring-[#1B365D]/40 dark:ring-sky-400/50 ' + meta.chipClass
                                        : meta.chipClass
                                  }`}
                                >
                                  <span aria-hidden="true">{meta.glyph}</span>
                                  <span>{count}</span>
                                </button>
                              );
                            })}

                            {notesCount > 0 && (
                              <button
                                type="button"
                                onClick={() => openPassageModal(idx)}
                                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 tabular-nums ${
                                  zenMode && zenTheme === 'night'
                                    ? 'border-slate-700 bg-slate-800/70 text-slate-300 hover:border-slate-500'
                                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:border-stone-400'
                                }`}
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>
                                  {notesCount} note{notesCount > 1 ? 's' : ''}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openPassageModal(idx)}
                              aria-label={`Réagir au paragraphe ${idx + 1}`}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
                                zenMode && zenTheme === 'night'
                                  ? 'text-slate-400 hover:text-sky-200 hover:bg-slate-800/80'
                                  : 'text-stone-500 dark:text-stone-400 hover:text-[#1B365D] dark:hover:text-sky-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                              }`}
                            >
                              <SmilePlus className="w-3 h-3" />
                              <span>{myParaReaction ? 'Ma réaction' : 'Réagir'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {!zenMode && activeFollowupChapter?.authorNote && (
              <div className="mt-8 p-4 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md text-sm text-stone-700 dark:text-stone-300 italic">
                {isAnonymousStory ? 'Note de l’auteur' : `Note de ${story.authorName}`} : «{' '}
                {activeFollowupChapter.authorNote} »
              </div>
            )}

            {isRoman && totalChapters > 1 && (
              <div
                className={`mt-8 pt-5 border-t flex items-center justify-between gap-4 ${
                  zenMode && zenTheme === 'night'
                    ? 'border-slate-800'
                    : 'border-stone-200 dark:border-slate-800'
                }`}
              >
                <button
                  type="button"
                  disabled={activeChapterIdx === 0}
                  onClick={() => {
                    setActiveChapterIdx((prev) => Math.max(0, prev - 1));
                    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border disabled:opacity-40 ${
                    zenMode && zenTheme === 'night'
                      ? 'bg-[#1A2332] text-[#E6ECF5] border-slate-700 hover:border-slate-500'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-stone-400 dark:hover:border-stone-500'
                  }`}
                >
                  Chapitre précédent
                </button>
                <span className="text-xs opacity-70 tabular-nums">
                  Chapitre {activeChapterIdx + 1} / {totalChapters}
                </span>
                <button
                  type="button"
                  disabled={activeChapterIdx >= totalChapters - 1}
                  onClick={() => {
                    setActiveChapterIdx((prev) => Math.min(totalChapters - 1, prev + 1));
                    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md disabled:opacity-40 ${
                    zenMode && zenTheme === 'night'
                      ? 'bg-sky-200 text-slate-950 hover:bg-sky-100'
                      : 'bg-[#1B365D] dark:bg-[#2C4F82] text-white hover:bg-[#132744] dark:hover:bg-[#3A639E]'
                  }`}
                >
                  Chapitre suivant
                </button>
              </div>
            )}

            {!zenMode &&
              !isAnonymousStory &&
              authorProfile &&
              (authorProfile.bio || authorProfile.listeningNote) && (
              <div className="mt-10 p-5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5">
                    À propos de {authorProfile.displayName}
                  </p>
                  {authorProfile.bio && (
                    <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">{authorProfile.bio}</p>
                  )}
                  {authorProfile.listeningNote && (
                    <p className="text-sm text-stone-600 dark:text-stone-400 mt-2">
                      <span className="font-medium text-stone-800 dark:text-stone-200">Disponibilité d’échange :</span>{' '}
                      {authorProfile.listeningNote}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMemberWall(story.authorId);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-300 border border-[#CBD6E6] dark:border-stone-700 bg-[#F3F6FA] dark:bg-stone-800 rounded-md hover:bg-[#E7EEF7] dark:hover:bg-stone-700 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  Voir son mur
                </button>
              </div>
            )}

            {/* Social Action Bar */}
            {!zenMode && (
              <div className="mt-10 pt-6 border-t border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleResonate}
                    disabled={resonateBusy || story.visibility !== 'public'}
                    className={`min-h-[40px] px-4 py-2 text-sm font-medium rounded-md border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      hasResonated
                        ? 'bg-[#1E3A8A] dark:bg-sky-700 text-white border-[#1E3A8A] dark:border-sky-600'
                        : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-stone-500'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${hasResonated ? 'fill-current' : ''}`} />
                    <span>Cela résonne</span>
                    <span className="tabular-nums opacity-80">({story.resonanceCount})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleBookmark?.(story)}
                    aria-pressed={isBookmarked}
                    className={`min-h-[40px] px-3.5 py-2 text-sm font-medium rounded-md border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      isBookmarked
                        ? 'bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 border-[#1B365D] dark:border-sky-400'
                        : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-stone-500'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
                    <span>{isBookmarked ? 'Enregistré' : 'Lire plus tard'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenRepost?.(story)}
                    aria-pressed={isReposted}
                    className={`min-h-[40px] px-3.5 py-2 text-sm font-medium rounded-md border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                      isReposted
                        ? 'bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 border-[#1B365D] dark:border-sky-400'
                        : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-stone-500'
                    }`}
                  >
                    <Repeat2 className="w-4 h-4" />
                    <span>{isReposted ? 'Repartagé' : 'Repartager'}</span>
                  </button>

                  {canSharePublicLink && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onShareStory) onShareStory(story);
                        else setShowSharePanel(true);
                      }}
                      className="min-h-[40px] px-3.5 py-2 text-sm font-medium rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] dark:hover:border-sky-400 hover:text-[#1B365D] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Partager</span>
                    </button>
                  )}

                  {!isAuthor && !isAnonymousStory && story.visibility === 'public' && (
                    existingExchange ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenExchange(existingExchange.exchangeId);
                        }}
                        className="min-h-[40px] px-4 py-2 text-sm font-medium rounded-md border border-[#1E3A8A] dark:border-sky-400 text-[#1E3A8A] dark:text-sky-300 bg-white dark:bg-stone-900 hover:bg-[#1E3A8A]/5 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Poursuivre en privé</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) {
                            await signInWithGoogle();
                            return;
                          }
                          setShowBridgeBox((prev) => !prev);
                        }}
                        className="min-h-[40px] px-4 py-2 text-sm font-medium rounded-md border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 bg-white dark:bg-stone-900 hover:border-[#1E3A8A] hover:text-[#1E3A8A] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Écrire en privé à l’auteur</span>
                      </button>
                    )
                  )}

                  {!isAuthor && story.visibility === 'public' && onOpenReport && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenReport({
                          targetUserId: story.authorId,
                          targetUserName: publicAuthorLabel,
                          targetType: 'story',
                          targetId: story.storyId,
                          targetContextId: story.storyId,
                          targetExcerpt: activeFollowupChapter
                            ? activeFollowupChapter.content.slice(0, 600)
                            : story.excerpt || story.content.slice(0, 600),
                          targetSummaryLabel: `Signaler « ${story.title} »`,
                          isAnonymousTarget: isAnonymousStory,
                        });
                      }}
                      className="min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 hover:border-red-300 hover:text-red-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Signaler</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {story.visibility === 'public' && (
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {story.viewCount ?? 0} vue{(story.viewCount ?? 0) > 1 ? 's' : ''}
                    </span>
                  )}
                  <span>
                    {visibleEchoes.length} commentaire{visibleEchoes.length > 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            )}

            {/* Quick Social Share Bar under public stories */}
            {!zenMode && canSharePublicLink && (
              <div className="mt-4 p-3.5 rounded-md border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-[11px] uppercase tracking-widest font-medium text-stone-500 dark:text-stone-400">
                    Partage rapide sur les réseaux
                  </span>

                  {canUseNativeShare && !quickShareFallbackNotice ? (
                    <button
                      type="button"
                      onClick={() => void handleQuickLinkedInShare()}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Partager sur LinkedIn</span>
                    </button>
                  ) : (
                    <a
                      href={linkedInShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        try {
                          void navigator.clipboard.writeText(`${shareSummaryText}\n${directStoryUrl}`);
                        } catch {
                          // Ignore clipboard restriction
                        }
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Share2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Partager sur LinkedIn</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-85" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {socialShareTargets
                    .filter((target) => target.id !== 'linkedin')
                    .map((target) => (
                      <a
                        key={target.id}
                        href={target.href}
                        target={target.isExternal ? '_blank' : undefined}
                        rel={target.isExternal ? 'noopener noreferrer' : undefined}
                        className="min-h-[32px] px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 hover:border-[#1B365D] dark:hover:border-sky-400 text-xs font-medium text-stone-700 dark:text-stone-200 inline-flex items-center gap-1 transition-colors"
                      >
                        <span>{target.label}</span>
                        <ArrowUpRight className="w-3 h-3 text-stone-400" />
                      </a>
                    ))}
                </div>
              </div>
            )}

            {/* Novel Originality Charter & Reader Plagiarism Reporting */}
            {!zenMode && isRoman && story.visibility === 'public' && (
              <div className="mt-5 p-3.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-300">
                    <ShieldCheck className="w-4 h-4 text-[#1B365D] dark:text-sky-300 shrink-0" />
                    <span>
                      {story.plagiarismAttested
                        ? 'Œuvre originale certifiée · Charte anti-plagiat des romans'
                        : 'Soumis à la charte anti-plagiat des romans de Lisière'}
                    </span>
                  </span>

                  {!isAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          void signInWithGoogle();
                          return;
                        }
                        setReportError(null);
                        setShowReportForm((prev) => !prev);
                      }}
                      className="text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-red-800 dark:hover:text-red-300 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>
                        {reportSubmitted
                          ? 'Signalement transmis'
                          : showReportForm
                            ? 'Fermer'
                            : 'Signaler un plagiat'}
                      </span>
                    </button>
                  )}
                </div>

                {reportSubmitted && !showReportForm && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded px-3 py-2">
                    Merci. Votre signalement pour plagiat a bien été enregistré pour vérification.
                  </p>
                )}

                {showReportForm && !isAuthor && (
                  <form
                    onSubmit={handleSubmitPlagiarismReport}
                    className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-3"
                  >
                    <p className="text-xs text-stone-700 dark:text-stone-300 font-medium">
                      Signaler une atteinte aux droits d’auteur sur ce roman
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="plagiarism-reason"
                          className="block text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1"
                        >
                          Motif
                        </label>
                        <LisiereSelect
                          id="plagiarism-reason"
                          sheetTitle="Motif du signalement"
                          value={reportReason}
                          onChange={(val) => setReportReason(val as PlagiarismReportReason)}
                          options={[
                            {
                              value: 'oeuvre-publiee',
                              label: 'Copie d’une œuvre publiée ailleurs',
                            },
                            {
                              value: 'copie-interne',
                              label: 'Copie d’un autre texte sur Lisière',
                            },
                            {
                              value: 'autre',
                              label: 'Autre infraction aux droits d’auteur',
                            },
                          ]}
                          className="w-full min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="plagiarism-ref"
                          className="block text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1"
                        >
                          Lien ou source originale (facultatif)
                        </label>
                        <input
                          id="plagiarism-ref"
                          type="text"
                          maxLength={FIELD_LIMITS.plagiarismRefUrl.max}
                          value={reportRefUrl}
                          onChange={(e) => setReportRefUrl(e.target.value)}
                          placeholder="Titre du livre, auteur ou URL…"
                          className="w-full min-h-[36px] px-2.5 py-1 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="plagiarism-details"
                        className="block text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1"
                      >
                        Précisions (passages concernés, contexte)
                      </label>
                      <textarea
                        id="plagiarism-details"
                        rows={3}
                        required
                        maxLength={FIELD_LIMITS.plagiarismDetails.max}
                        value={reportDetails}
                        onChange={(e) => setReportDetails(e.target.value)}
                        placeholder="Indiquez quel passage ou ouvrage semble copié…"
                        className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                      />
                    </div>

                    {reportError && (
                      <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                        {reportError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowReportForm(false)}
                        className="min-h-[34px] px-3 py-1 text-xs text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                      >
                        Annuler
                      </button>
                      <button
                        type="submit"
                        disabled={reportBusy}
                        className="min-h-[34px] px-3.5 py-1 text-xs font-medium text-white bg-red-800 rounded hover:bg-red-900 disabled:opacity-60"
                      >
                        {reportBusy ? 'Envoi…' : 'Envoyer le signalement'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {!zenMode && resonateError && (
              <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-400">
                {resonateError}
              </p>
            )}

            {!zenMode && showBridgeBox && !isAuthor && !isAnonymousStory && (
              <form
                onSubmit={handleOpenBridge}
                className="mt-6 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-5 space-y-4"
              >
                <div>
                  <h3 className="font-display text-lg font-medium text-stone-900 dark:text-stone-100">
                    Écrire en tête-à-tête à {story.authorName}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-stone-400 mt-1">
                    Votre premier message s’appuiera sur ce récit pour commencer une conversation calme et privée.
                  </p>
                </div>
                <textarea
                  rows={3}
                  maxLength={FIELD_LIMITS.messageContent.max}
                  value={bridgeMessage}
                  onChange={(e) => setBridgeMessage(e.target.value)}
                  placeholder={`Bonjour ${story.authorName}, votre texte m’a particulièrement touché parce que…`}
                  className="w-full px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-sky-400"
                />
                {bridgeError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                    {bridgeError}
                  </p>
                )}
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowBridgeBox(false)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={bridgeBusy}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] dark:bg-sky-700 rounded-md hover:bg-[#172D6B] dark:hover:bg-sky-600 disabled:opacity-60 whitespace-nowrap"
                  >
                    {bridgeBusy ? 'Ouverture…' : 'Envoyer en privé'}
                  </button>
                </div>
              </form>
            )}

            {/* Comments Section */}
            {!zenMode && story.visibility === 'public' && (
              <section
                className="mt-10 pt-8 border-t border-stone-200 dark:border-stone-800"
                aria-label="Commentaires des lecteurs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
                  <div>
                    <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100">
                      Commentaires
                    </h2>
                    <p className="text-sm text-stone-600 dark:text-stone-400 mt-1">
                      Réactions et retours de lecture sous cette histoire.
                    </p>
                  </div>
                  {isAuthor && user && (
                    <button
                      type="button"
                      disabled={commentsToggleBusy}
                      aria-pressed={effectiveCommentsDisabled}
                      onClick={async () => {
                        if (commentsToggleBusy) return;
                        setCommentsToggleBusy(true);
                        try {
                          await updateProfileCommentsDisabled(user.uid, !effectiveCommentsDisabled);
                          setAuthorCommentsDisabled(!effectiveCommentsDisabled);
                        } catch {
                          // Handled by listener
                        } finally {
                          setCommentsToggleBusy(false);
                        }
                      }}
                      className={`min-h-[34px] px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
                        effectiveCommentsDisabled
                          ? 'border-[#9A3B29]/45 bg-[#FDF3F1] dark:bg-sky-950/40 text-[#9A3B29] dark:text-sky-300'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-[#1B365D]'
                      }`}
                    >
                      <MessageSquareOff className="w-3.5 h-3.5" />
                      <span>
                        {effectiveCommentsDisabled
                          ? 'Réactiver les commentaires'
                          : 'Désactiver les commentaires sur mon profil'}
                      </span>
                    </button>
                  )}
                </div>

                {visibleEchoes.length === 0 ? (
                  <p className="text-sm text-stone-500 dark:text-stone-400 italic py-4">
                    Aucun commentaire pour l’instant.
                    {!effectiveCommentsDisabled
                      ? ' Soyez la première personne à commenter cette histoire.'
                      : ''}
                  </p>
                ) : (
                  <div className="divide-y divide-stone-200 dark:divide-stone-800 mb-8">
                    {visibleEchoes.map((echo) => {
                      const commenterProfile = profilesByUserId.get(echo.authorId);
                      return (
                      <div key={echo.echoId} className="py-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400 mb-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenMemberWall(echo.authorId);
                              }}
                              className="font-semibold text-stone-900 dark:text-stone-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline"
                            >
                              {echo.authorName}
                            </button>
                            <RoleBadgesRow
                              isAdmin={Boolean(
                                commenterProfile?.isAdmin || adminUserIds?.has(echo.authorId)
                              )}
                              isModerator={storySalonModeratorIds.has(echo.authorId)}
                              profileBadges={commenterProfile?.badges}
                              engagementBadges={engagementByAuthor.get(echo.authorId)?.badges}
                              compact
                            />
                            <span aria-hidden="true">·</span>
                            <span>{formatFrenchDate(echo.createdAt?.toDate() ?? null)}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            {onOpenReport && echo.authorId !== user?.uid && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenReport({
                                    targetUserId: echo.authorId,
                                    targetUserName: echo.authorName,
                                    targetType: 'echo',
                                    targetId: echo.echoId,
                                    targetContextId: story.storyId,
                                    targetExcerpt: echo.content,
                                    targetSummaryLabel: `Signaler le commentaire de ${echo.authorName}`,
                                  })
                                }
                                title="Signaler ce commentaire"
                                aria-label="Signaler ce commentaire"
                                className="text-stone-400 hover:text-red-700 p-1 rounded"
                              >
                                <Flag className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isGlobalAdmin && (
                              <button
                                type="button"
                                onClick={() => void deleteStoryEcho(story.storyId, echo.echoId)}
                                title="Supprimer ce commentaire (administration)"
                                aria-label="Supprimer ce commentaire"
                                className="text-stone-400 hover:text-red-700 p-1 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200 whitespace-pre-line">
                          {echo.content}
                        </p>
                      </div>
                      );
                    })}
                  </div>
                )}

                {effectiveCommentsDisabled ? (
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <MessageSquareOff className="w-4 h-4 text-[#9A3B29] dark:text-sky-300 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          Commentaires désactivés par l’auteur
                        </p>
                        <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                          L’auteur de ce récit a choisi de désactiver les commentaires sur l’ensemble de ses écrits depuis son profil.
                        </p>
                      </div>
                    </div>
                    {isAuthor && user && (
                      <button
                        type="button"
                        disabled={commentsToggleBusy}
                        onClick={async () => {
                          setCommentsToggleBusy(true);
                          try {
                            await updateProfileCommentsDisabled(user.uid, false);
                            setAuthorCommentsDisabled(false);
                          } finally {
                            setCommentsToggleBusy(false);
                          }
                        }}
                        className="min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-800 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] whitespace-nowrap shrink-0"
                      >
                        Réactiver
                      </button>
                    )}
                  </div>
                ) : (
                  <form
                    onSubmit={handleEchoSubmit}
                    className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-5 space-y-3.5"
                  >
                    <label
                      htmlFor="reader-comment-input"
                      className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400"
                    >
                      Laisser un commentaire
                    </label>

                    {user ? (
                      <>
                        <textarea
                          id="reader-comment-input"
                          rows={3}
                          maxLength={FIELD_LIMITS.echoContent.max}
                          value={echoText}
                          onChange={(e) => setEchoText(e.target.value)}
                          placeholder="Écrivez votre commentaire sous cette histoire…"
                          className="w-full px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-sky-400"
                        />
                        {echoError && (
                          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                            {echoError}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-xs text-stone-500 dark:text-stone-400">
                            Visible par les lecteurs · Modéré par le bot anti-haine Lisière.
                          </span>
                          <button
                            type="submit"
                            disabled={echoBusy}
                            className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] dark:bg-sky-700 rounded-md hover:bg-[#172D6B] dark:hover:bg-sky-600 disabled:opacity-60 whitespace-nowrap shrink-0"
                          >
                            {echoBusy ? 'Vérification…' : 'Publier le commentaire'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <p className="text-xs text-stone-600 dark:text-stone-400">
                          Connectez-vous avec Google pour commenter ou écrire en privé à l’auteur.
                        </p>
                        <button
                          type="button"
                          onClick={signInWithGoogle}
                          className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] dark:bg-sky-700 rounded-md hover:bg-[#172D6B] whitespace-nowrap shrink-0"
                        >
                          Se connecter
                        </button>
                      </div>
                    )}
                  </form>
                )}
              </section>
            )}
              </>
            )}
          </article>
        </div>

        {/* Floating Selection Highlight Bar & Existing Highlight Action Bar */}
        {(pendingSelection || activeQuotePopover || quoteFeedback) && (
          <div className="pointer-events-none fixed bottom-4 inset-x-0 z-[60] flex justify-center px-4">
            <div className="pointer-events-auto max-w-xl w-full sm:w-auto flex flex-col gap-2">
              {quoteFeedback && (
                <div
                  role="status"
                  className={`mx-auto px-3.5 py-2 rounded-md border text-xs font-medium shadow-md flex items-center gap-2 ${
                    quoteFeedback.kind === 'error'
                      ? 'bg-red-50 dark:bg-red-950/90 border-red-200 dark:border-red-800/70 text-red-900 dark:text-red-200'
                      : 'bg-stone-900 dark:bg-stone-800 border-stone-800 dark:border-stone-700 text-[#FBF9F5]'
                  }`}
                >
                  {quoteFeedback.kind === 'success' && <Check className="w-3.5 h-3.5 text-sky-300 shrink-0" />}
                  <span>{quoteFeedback.message}</span>
                </div>
              )}

              {pendingSelection && (
                <div
                  onMouseDown={(e) => e.preventDefault()}
                  className={`rounded-lg border shadow-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                    zenMode && zenTheme === 'night'
                      ? 'bg-[#1A2332] border-sky-300/35 text-[#E6ECF5]'
                      : 'bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-display italic text-xs sm:text-sm truncate">
                      « {pendingSelection.text} »
                    </p>
                    {pendingSelection.truncated && (
                      <p className="text-[11px] opacity-70">
                        Extrait ajusté à 800 caractères maximum.
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {matchingPendingQuote ? (
                      <button
                        type="button"
                        disabled={quoteBusy}
                        onClick={() => void handleDeleteHighlight(matchingPendingQuote.quoteId)}
                        className="min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800/70 hover:bg-red-100 dark:hover:bg-red-950/80 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Retirer le surlignage</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={quoteBusy}
                        onClick={() => void handleSaveHighlight()}
                        className="min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium bg-[#1B365D] dark:bg-[#2C4F82] text-white hover:bg-[#132744] dark:hover:bg-[#3A639E] disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Highlighter className="w-3.5 h-3.5 text-sky-300" />
                        <span>
                          {quoteBusy ? 'Enregistrement…' : 'Surligner · Citations favorites'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        window.getSelection()?.removeAllRanges();
                        setPendingSelection(null);
                      }}
                      aria-label="Annuler la sélection"
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md opacity-70 hover:opacity-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {!pendingSelection && activeQuotePopover && (
                <div
                  className={`rounded-lg border shadow-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 ${
                    zenMode && zenTheme === 'night'
                      ? 'bg-[#1A2332] border-sky-300/35 text-[#E6ECF5]'
                      : 'bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] uppercase tracking-widest opacity-65">
                      Citation favorite
                    </p>
                    <p className="font-display italic text-xs sm:text-sm truncate">
                      « {activeQuotePopover.quoteText} »
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setQuoteCardDraft({
                          quoteText: activeQuotePopover.quoteText,
                          storyTitle: activeQuotePopover.storyTitle,
                          authorDisplayName: activeQuotePopover.storyAuthorName,
                        })
                      }
                      className="min-h-[34px] px-2.5 py-1 rounded-md border border-[#1B365D]/30 dark:border-sky-500/40 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap hover:border-[#1B365D]"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Carte illustrée</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyQuoteText(activeQuotePopover)}
                      className="min-h-[34px] px-2.5 py-1 rounded-md border border-current/20 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap hover:border-current/45"
                    >
                      {quoteCopiedId === activeQuotePopover.quoteId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Copié</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copier</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={quoteBusy}
                      onClick={() => void handleDeleteHighlight(activeQuotePopover.quoteId)}
                      className="min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800/70 hover:bg-red-100 dark:hover:bg-red-950/80 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Retirer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveQuotePopover(null)}
                      aria-label="Fermer"
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md opacity-70 hover:opacity-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        </div>
        {showSharePanel && canSharePublicLink && (
          <div
            className="absolute inset-0 z-40 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
            onClick={() => setShowSharePanel(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="share-story-dialog-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#171412] shadow-2xl overflow-hidden text-stone-900 dark:text-stone-100"
            >
              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-[#141210] space-y-2.5">
                <div
                  aria-hidden="true"
                  className="w-10 h-1 rounded-full bg-stone-300 dark:bg-stone-700 mx-auto sm:hidden"
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400">
                      Lien direct &amp; réseaux
                    </p>
                    <h2
                      id="share-story-dialog-title"
                      className="font-display text-lg sm:text-xl font-medium text-stone-900 dark:text-stone-100 leading-snug"
                    >
                      Partager « {story.title} »
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {isAnonymousStory
                        ? 'Auteur anonyme — le lien préserve strictement l’anonymat.'
                        : `Par ${story.authorName}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSharePanel(false)}
                    aria-label="Fermer la fenêtre de partage"
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5">
                <div className="space-y-2">
                  <label
                    htmlFor="direct-story-share-url"
                    className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                  >
                    Lien direct vers le récit
                  </label>
                  <div className="flex items-stretch gap-2">
                    <input
                      id="direct-story-share-url"
                      type="text"
                      readOnly
                      value={directStoryUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 px-3 py-2 text-xs bg-white dark:bg-stone-950 border border-stone-300 dark:border-stone-700 rounded-xl text-stone-800 dark:text-stone-100 select-all"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyDirectLink()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {shareLinkCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copié</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copier</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {canUseNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 text-xs font-medium hover:bg-[#E7EEF7] dark:hover:bg-stone-700 inline-flex items-center justify-center gap-2"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Partager via les applications de l’appareil…</span>
                  </button>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-stone-700 dark:text-stone-300">Partager sur un réseau</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {socialShareTargets.map((target) => (
                      <a
                        key={target.id}
                        href={target.href}
                        target={target.isExternal ? '_blank' : undefined}
                        rel={target.isExternal ? 'noopener noreferrer' : undefined}
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-stone-400 inline-flex items-center justify-between gap-1.5"
                      >
                        <span>{target.label}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-stone-400" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <AppModal
          open={showThemeMusicPrompt}
          onClose={() => {
            if (!activeChapterThemeKey) return;
            setThemeDecisionByKey((prev) => ({
              ...prev,
              [activeChapterThemeKey]: 'declined',
            }));
          }}
          size="sm"
          zIndexClass="z-[75]"
          titleId="theme-music-prompt-title"
          kicker="Ambiance musicale"
          title={
            isRoman
              ? 'Ce chapitre est proposé avec un son à thème'
              : 'Ce récit est proposé avec un son à thème'
          }
          subtitle={
            isRoman
              ? `Chapitre ${activeChapterIdx + 1}${activeFollowupChapter?.title ? ` · ${activeFollowupChapter.title}` : ''}`
              : story.title
          }
          iconSlot={
            <div className="w-10 h-10 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white flex items-center justify-center shadow-sm">
              <Music2 className="w-5 h-5" />
            </div>
          }
          footer={
            activeChapterThemeTrack && activeChapterThemeKey ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const parsed = parseMusicSource(activeChapterThemeTrack.mediaUrl);
                    const safeArtist =
                      activeChapterThemeTrack.artist ||
                      (isAnonymousStory ? 'Proposé par l’auteur' : story.authorName);
                    setThemeDecisionByKey((prev) => ({
                      ...prev,
                      [activeChapterThemeKey]: 'accepted',
                    }));
                    void audioController.playTrack(
                      parsed.type === 'audio' && parsed.originalUrl
                        ? {
                            id: `chapter_theme_${activeChapterThemeKey}`,
                            title: activeChapterThemeTrack.title,
                            artist: safeArtist,
                            source: 'link',
                            externalUrl: parsed.originalUrl,
                            streamUrl: parsed.originalUrl,
                          }
                        : {
                            id: `chapter_theme_${activeChapterThemeKey}`,
                            title: activeChapterThemeTrack.title,
                            artist: safeArtist,
                            source: parsed.type === 'youtube' ? 'youtube' : 'link',
                            externalUrl: activeChapterThemeTrack.mediaUrl,
                          }
                    );
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>OK · Lancer avec le son</span>
                </button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setThemeDecisionByKey((prev) => ({
                        ...prev,
                        [activeChapterThemeKey]: 'declined',
                      }));
                      if (audioController.activeTrack?.id.startsWith('chapter_theme_')) {
                        void audioController.stopTrack();
                      }
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-stone-500 text-xs font-medium inline-flex items-center justify-center whitespace-nowrap"
                  >
                    Non · Lire sans son
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setThemeDecisionByKey((prev) => ({
                        ...prev,
                        [activeChapterThemeKey]: 'declined',
                      }));
                      if (audioController.activeTrack?.id.startsWith('chapter_theme_')) {
                        void audioController.stopTrack();
                      }
                      setZenMode(true);
                      setShowMusicPanel(true);
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#1B365D]/35 dark:border-sky-500/40 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 hover:bg-[#E7EEF7] dark:hover:bg-stone-700 text-xs font-medium inline-flex items-center justify-center whitespace-nowrap"
                  >
                    Choisir mon son (Zen)
                  </button>
                </div>
              </div>
            ) : undefined
          }
        >
          {activeChapterThemeTrack && (
            <div className="space-y-3">
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-1">
                <p className="font-display text-base font-medium text-stone-900 dark:text-stone-100 leading-snug">
                  {activeChapterThemeTrack.title}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-400">
                  <span>
                    {activeChapterThemeTrack.artist ||
                      (isAnonymousStory ? 'Proposé par l’auteur' : story.authorName)}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {activeChapterThemeTrack.source === 'device'
                      ? 'Audio de l’auteur'
                      : 'Musique en ligne'}
                  </span>
                </p>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Vous pourrez couper ou mettre la musique en pause à tout moment pendant votre lecture, ou passer en mode lecture zen pour choisir votre propre morceau.
              </p>
            </div>
          )}
        </AppModal>

        <AudioReadingSetupModal
          open={showAudioSetupModal && !isReadingBlocked}
          onClose={() => setShowAudioSetupModal(false)}
          storyTitle={story.title}
          controller={audioDescController}
          paragraphFocusMode={paragraphFocusMode}
          defaultOpenListeningScreen={audioSetupDefaultCar}
          isUpdatingActiveSession={audioDescController.isPlaying}
          onConfirmLaunch={({ openListeningScreen, paragraphFocus }) => {
            setParagraphFocusMode(paragraphFocus);
            setShowAudioSetupModal(false);
            if (openListeningScreen) {
              setShowAudioDescriptionPanel(false);
              setShowAudioScreen(true);
            } else {
              setShowAudioDescriptionPanel(true);
            }
          }}
        />

        {showAudioScreen && !isReadingBlocked && (
          <AudioListeningScreen
            title={story.title}
            authorLabel={publicAuthorLabel}
            salonLabel={originSalonLabel}
            isRoman={isRoman}
            currentChapterNumber={activeChapterIdx + 1}
            totalChapters={totalChapters}
            chapterTitle={activeFollowupChapter?.title}
            controller={audioDescController}
            paragraphFocusMode={paragraphFocusMode}
            onChangeParagraphFocusMode={setParagraphFocusMode}
            onPrevChapter={() => setActiveChapterIdx((prev) => Math.max(0, prev - 1))}
            onNextChapter={() =>
              setActiveChapterIdx((prev) => Math.min(totalChapters - 1, prev + 1))
            }
            onClose={() => setShowAudioScreen(false)}
          />
        )}

        <AppModal
          open={activePassageIdx !== null && !isReadingBlocked && story.visibility === 'public'}
          onClose={() => setActivePassageIdx(null)}
          size="md"
          zIndexClass="z-[80]"
          titleId="passage-reaction-modal-title"
          kicker="Réaction sur le passage"
          title={
            activePassageIdx !== null
              ? `Paragraphe ${activePassageIdx + 1}`
              : 'Passage'
          }
          subtitle={
            activePassageIdx !== null && paragraphs[activePassageIdx]
              ? `« ${paragraphs[activePassageIdx].slice(0, 120)}${
                  paragraphs[activePassageIdx].length > 120 ? '…' : ''
                } »`
              : undefined
          }
          iconSlot={
            <div className="w-10 h-10 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white flex items-center justify-center shadow-sm">
              <SmilePlus className="w-5 h-5" />
            </div>
          }
        >
          <div className="space-y-4">
            {activePassageList.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400">
                  Émotions &amp; notes des lecteurs ({activePassageList.length})
                </p>
                <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                  {activePassageList.map((item) => {
                    const meta = PASSAGE_EMOTION_MAP[item.emotion];
                    return (
                      <div
                        key={item.reactionId}
                        className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3.5 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-stone-900 dark:text-stone-100">
                            {item.authorName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-medium inline-flex items-center gap-1 ${meta.chipClass}`}
                          >
                            <span aria-hidden="true">{meta.glyph}</span>
                            <span>{meta.label}</span>
                          </span>
                        </div>
                        {item.note.trim() && (
                          <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                            {item.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {effectiveCommentsDisabled ? (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 px-4 py-3 text-xs text-stone-600 dark:text-stone-400">
                L’auteur a désactivé les commentaires et notes de marge sur son profil.
              </div>
            ) : !user ? (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-stone-700 dark:text-stone-300">
                  Connectez-vous pour déposer une émotion ou une courte note sur ce paragraphe.
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium"
                >
                  Se connecter
                </button>
              </div>
            ) : (
              <form onSubmit={handleSavePassageReaction} className="space-y-3.5 pt-2 border-t border-stone-200 dark:border-stone-800">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    Votre émotion sur ce passage
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {PASSAGE_EMOTIONS.map((emo) => {
                      const active = selectedPassageEmotion === emo.id;
                      return (
                        <button
                          key={emo.id}
                          type="button"
                          onClick={() => setSelectedPassageEmotion(emo.id)}
                          aria-pressed={active}
                          className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                            active
                              ? 'border-[#1B365D] dark:border-sky-400 bg-[#1B365D] dark:bg-sky-700 text-white'
                              : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-stone-400'
                          }`}
                        >
                          <span aria-hidden="true">{emo.glyph}</span>
                          <span>{emo.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="passage-margin-note"
                      className="font-medium text-stone-700 dark:text-stone-300"
                    >
                      Note de marge (facultative)
                    </label>
                    <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                      {passageNoteDraft.length}/{FIELD_LIMITS.passageNote.max}
                    </span>
                  </div>
                  <textarea
                    id="passage-margin-note"
                    rows={2}
                    maxLength={FIELD_LIMITS.passageNote.max}
                    value={passageNoteDraft}
                    onChange={(e) => setPassageNoteDraft(e.target.value)}
                    placeholder="Un mot sur ce passage précis…"
                    className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                  />
                </div>

                {passageReactionError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                    {passageReactionError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {existingUserPassageReaction ? (
                    <button
                      type="button"
                      disabled={passageReactionBusy}
                      onClick={() => void handleDeletePassageReaction()}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Retirer ma réaction</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActivePassageIdx(null)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-200"
                    >
                      Fermer
                    </button>
                    <button
                      type="submit"
                      disabled={passageReactionBusy}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-semibold hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-60"
                    >
                      {passageReactionBusy
                        ? 'Enregistrement…'
                        : existingUserPassageReaction
                          ? 'Mettre à jour'
                          : 'Déposer sur ce passage'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </AppModal>

        <QuoteCardModal draft={quoteCardDraft} onClose={() => setQuoteCardDraft(null)} />
      </div>
    </div>
  );
}
