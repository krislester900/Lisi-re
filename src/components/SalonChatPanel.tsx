import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Flag, MessageSquare, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { checkLocalContentHygiene } from '../lib/contentRegulation';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import {
  deleteSalonMessage,
  fetchOlderSalonMessages,
  formatFriendlyFirestoreError,
  PaginationCursor,
  runAutomatedContentBotGuard,
  sendSalonMessage,
  subscribeToSalonMessages,
} from '../lib/storyService';
import { mergeOlderChronologicalItems } from '../lib/paginationUtils';
import { formatFrenchDate, THEME_MAP } from '../lib/themes';
import { stripSharedStoryUrlFromText } from '../lib/storyShare';
import { FIELD_LIMITS, PublicProfile, SalonMessage, Story, StoryThemeId } from '../types/story';
import type { ReportDraft } from './ReportModal';
import { RoleBadgesRow } from './RoleBadge';
import { SharedStoryPreviewCard } from './SharedStoryPreviewCard';

interface SalonChatPanelProps {
  salonId: StoryThemeId;
  stories?: Story[];
  hiddenUserIds?: Set<string>;
  adminUserIds?: Set<string>;
  moderatorIds?: Set<string>;
  profilesByUserId?: Map<string, PublicProfile>;
  canModerate?: boolean;
  onOpenMemberWall: (userId: string) => void;
  onReadStory?: (story: Story) => void;
  onOpenStoryById?: (storyId: string) => void;
  onOpenReport?: (draft: ReportDraft) => void;
}

export function SalonChatPanel({
  salonId,
  stories = [],
  hiddenUserIds,
  adminUserIds,
  moderatorIds,
  profilesByUserId,
  canModerate = false,
  onOpenMemberWall,
  onReadStory,
  onOpenStoryById,
  onOpenReport,
}: SalonChatPanelProps) {
  const { user, profile, signInWithGoogle } = useAuth();
  const isGlobalAdmin = isModerationAdminEmail(user?.email);
  const [liveMessages, setLiveMessages] = useState<SalonMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<SalonMessage[]>([]);
  const [liveCursor, setLiveCursor] = useState<PaginationCursor>(null);
  const [liveHasMore, setLiveHasMore] = useState(false);
  const [olderCursor, setOlderCursor] = useState<PaginationCursor>(null);
  const [olderHasMore, setOlderHasMore] = useState(false);
  const [hasLoadedOlder, setHasLoadedOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const lastNewestMessageIdRef = useRef<string | null>(null);

  const salon = THEME_MAP[salonId];

  useEffect(() => {
    setError(null);
    setOlderMessages([]);
    setLiveCursor(null);
    setLiveHasMore(false);
    setOlderCursor(null);
    setOlderHasMore(false);
    setHasLoadedOlder(false);
    lastNewestMessageIdRef.current = null;
    if (!user) {
      setLiveMessages([]);
      setLoaded(true);
      return;
    }

    setLoaded(false);
    const unsub = subscribeToSalonMessages(salonId, (list, meta) => {
      setLiveMessages(list);
      setLiveCursor(meta?.lastDoc ?? null);
      setLiveHasMore(Boolean(meta?.hasMore));
      setLoaded(true);
    });
    return () => unsub();
  }, [salonId, user]);

  const messages = useMemo(
    () => mergeOlderChronologicalItems(olderMessages, liveMessages, (m) => m.messageId),
    [olderMessages, liveMessages]
  );

  const canLoadOlder = hasLoadedOlder ? olderHasMore : liveHasMore;

  const handleLoadOlderMessages = async () => {
    const cursor = hasLoadedOlder ? olderCursor : liveCursor;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await fetchOlderSalonMessages(salonId, cursor);
      setOlderMessages((prev) =>
        mergeOlderChronologicalItems(res.items, prev, (m) => m.messageId)
      );
      setOlderCursor(res.lastDoc);
      setOlderHasMore(res.hasMore);
      setHasLoadedOlder(true);
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible de charger les messages précédents.'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const visibleMessages = useMemo(() => {
    if (!hiddenUserIds || hiddenUserIds.size === 0) return messages;
    return messages.filter((m) => !hiddenUserIds.has(m.senderId));
  }, [messages, hiddenUserIds]);

  useEffect(() => {
    const newestId = visibleMessages[visibleMessages.length - 1]?.messageId ?? null;
    if (newestId && newestId !== lastNewestMessageIdRef.current) {
      lastNewestMessageIdRef.current = newestId;
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleMessages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setError(null);
    if (!draft.trim()) return;

    const hygiene = checkLocalContentHygiene(draft, {
      label: 'Votre message',
      minWords: 1,
      strictSentenceQuality: false,
    });
    if (!hygiene.ok) {
      setError(hygiene.reason ?? 'Message non conforme à la charte.');
      return;
    }

    setSending(true);
    try {
      const verdict = await runAutomatedContentBotGuard({
        kind: 'chat',
        title: salon.shortSalonName,
        text: draft,
      });
      if (!verdict.allowed) {
        setError(
          verdict.blockedReason ||
            'Le bot de régulation a bloqué ce message (propos offensants, haineux ou incompréhensibles).'
        );
        return;
      }

      const senderName = profile?.displayName || user.displayName || 'Auteur';
      await sendSalonMessage({
        salonId,
        senderId: user.uid,
        senderName,
        rawContent: draft,
      });
      setDraft('');
    } catch (err) {
      setError(formatFriendlyFirestoreError(err, 'Impossible d’envoyer ce message.'));
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <section
        aria-label={`Chat textuel de ${salon.salonName}`}
        className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-8 sm:p-10 text-center space-y-4"
      >
        <MessageSquare className="w-7 h-7 text-stone-400 mx-auto" />
        <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100">
          Discussion ouverte de {salon.salonName}
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-400 max-w-xl mx-auto leading-relaxed">
          Un chat calme et uniquement écrit (sans appel ni message vocal) pour échanger en direct avec les autres membres autour des thèmes de ce salon.
        </p>
        <button
          type="button"
          onClick={signInWithGoogle}
          style={{ backgroundColor: salon.palette.accent }}
          className="min-h-[42px] px-5 py-2 text-sm font-medium text-white rounded-md hover:opacity-90 transition-opacity"
        >
          Se connecter pour rejoindre le chat
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={`Chat textuel de ${salon.salonName}`}
      className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg overflow-hidden flex flex-col"
    >
      <div className="px-6 py-4 border-b border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FBF9F5] dark:bg-stone-950">
        <div>
          <h2 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100">
            Chat écrit de {salon.salonName}
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
            Discussion collective entre membres · Texte uniquement, sans appel ni vocal · Cliquez sur un prénom pour voir son mur
          </p>
        </div>
        <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap shrink-0">
          {visibleMessages.length} message{visibleMessages.length > 1 ? 's' : ''}
        </span>
      </div>

      <div className="h-[420px] overflow-y-auto p-6 space-y-4 bg-[#FBF9F5]/50 dark:bg-stone-950/60">
        {!loaded ? (
          <p className="text-sm text-stone-500 dark:text-stone-400 italic text-center py-12">
            Ouverture du fil de discussion…
          </p>
        ) : visibleMessages.length === 0 ? (
          <div className="text-center py-14 space-y-2">
            <p className="font-display text-lg text-stone-800 dark:text-stone-200">
              Le salon est silencieux pour l’instant
            </p>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Déposez quelques mots ci-dessous pour saluer les autres membres ou réagir au thème du salon.
            </p>
          </div>
        ) : (
          <>
            {canLoadOlder && (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  disabled={loadingOlder}
                  onClick={() => void handleLoadOlderMessages()}
                  className="min-h-[32px] px-3.5 py-1 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-full hover:border-stone-400 disabled:opacity-60 transition-colors"
                >
                  {loadingOlder ? 'Chargement…' : 'Charger les messages précédents'}
                </button>
              </div>
            )}
            {visibleMessages.map((msg) => {
            const isMine = msg.senderId === user.uid;
            const canDeleteMsg = isMine || canModerate || isGlobalAdmin;
            const senderProfile = profilesByUserId?.get(msg.senderId);
            const isMsgAdmin = Boolean(senderProfile?.isAdmin || adminUserIds?.has(msg.senderId));
            const isMsgMod = Boolean(moderatorIds?.has(msg.senderId));
            return (
              <div
                key={msg.messageId}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 mb-1">
                  <button
                    type="button"
                    onClick={() => onOpenMemberWall(msg.senderId)}
                    className="font-semibold text-stone-800 dark:text-stone-200 hover:underline"
                  >
                    {msg.senderName}
                  </button>
                  <RoleBadgesRow
                    isAdmin={isMsgAdmin}
                    isModerator={isMsgMod}
                    profileBadges={senderProfile?.badges}
                    compact
                  />
                  <span aria-hidden="true">·</span>
                  <span>{formatFrenchDate(msg.createdAt?.toDate() ?? null)}</span>
                  {!isMine && onOpenReport && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenReport({
                          targetUserId: msg.senderId,
                          targetUserName: msg.senderName,
                          targetType: 'salon_message',
                          targetId: msg.messageId,
                          targetContextId: salonId,
                          targetExcerpt: msg.content,
                          targetSummaryLabel: `Signaler un message dans ${salon.shortSalonName}`,
                        })
                      }
                      title="Signaler ce message"
                      aria-label="Signaler ce message"
                      className="text-stone-400 hover:text-red-700 p-0.5 ml-0.5"
                    >
                      <Flag className="w-3 h-3" />
                    </button>
                  )}
                  {canDeleteMsg && (
                    <button
                      type="button"
                      onClick={() => void deleteSalonMessage(salonId, msg.messageId)}
                      title={
                        isMine ? 'Supprimer ce message' : 'Supprimer ce message (modération)'
                      }
                      aria-label="Supprimer ce message"
                      className="text-stone-400 hover:text-red-700 p-0.5 ml-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div
                  style={isMine ? { backgroundColor: salon.palette.accent } : undefined}
                  className={`max-w-[82%] px-4 py-2.5 rounded-lg text-sm leading-relaxed whitespace-pre-line border ${
                    isMine
                      ? 'text-white border-transparent'
                      : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                  }`}
                >
                  {stripSharedStoryUrlFromText(msg.content) || msg.content}
                  <SharedStoryPreviewCard
                    content={msg.content}
                    stories={stories}
                    onReadStory={onReadStory}
                    onOpenStoryById={onOpenStoryById}
                    isMineBubble={isMine}
                  />
                </div>
              </div>
            );
          })}
          </>
        )}
        <div ref={listEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="p-4 border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 space-y-2">
        <div className="flex items-end gap-3">
          <textarea
            rows={2}
            maxLength={FIELD_LIMITS.salonChatContent.max}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            placeholder={`Écrire dans ${salon.shortSalonName}… (Entrée pour envoyer)`}
            className="flex-1 px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400 resize-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            style={{ backgroundColor: salon.palette.accent }}
            className="min-h-[42px] px-4 py-2 text-sm font-medium text-white rounded-md hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-[opacity,transform] duration-150 ease-out active:scale-[0.96]"
          >
            <Send className="w-4 h-4" />
            <span>Envoyer</span>
          </button>
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300 shrink-0" />
            <span>Échanges régulés : aucun propos haineux, insultant ni spam.</span>
          </span>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
