import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, MessageCircle, Sparkles, X } from 'lucide-react';
import {
  getWelcomeTimestampMs,
  readDismissedWelcomeKey,
  writeDismissedWelcomeKey,
} from '../lib/announcementsService';
import { useLisiereNotifications } from '../lib/notificationsService';
import { formatFrenchDate } from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import { MemberWelcome } from '../types/story';

interface WelcomeAnnouncementBannerProps {
  welcomes: MemberWelcome[];
  currentUserId?: string | null;
  currentUserName?: string | null;
  hiddenMemberIds?: Set<string>;
  onOpenProfile: (userId: string) => void;
  onGreetMember: (welcome: MemberWelcome) => void;
  onOpenAnnouncements: () => void;
}

const OWN_WELCOME_MAX_AGE_MS = 72 * 60 * 60 * 1000;
const COMMUNITY_WELCOME_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export function WelcomeAnnouncementBanner({
  welcomes,
  currentUserId = null,
  currentUserName = null,
  hiddenMemberIds,
  onOpenProfile,
  onGreetMember,
  onOpenAnnouncements,
}: WelcomeAnnouncementBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string>(() =>
    readDismissedWelcomeKey(currentUserId)
  );
  const [avatarFailed, setAvatarFailed] = useState(false);
  const {
    supported: notifSupported,
    permission: notifPermission,
    isActive: notifActive,
    requesting: notifRequesting,
    requestPermission,
    updatePreferences,
  } = useLisiereNotifications(currentUserId);

  useEffect(() => {
    setDismissedKey(readDismissedWelcomeKey(currentUserId));
    setAvatarFailed(false);
  }, [currentUserId]);

  const nowMs = Date.now();

  const ownWelcome = currentUserId
    ? welcomes.find((w) => {
        if (w.userId !== currentUserId) return false;
        const ts = getWelcomeTimestampMs(w);
        return ts === 0 || nowMs - ts <= OWN_WELCOME_MAX_AGE_MS;
      })
    : undefined;

  const latestOtherWelcome = welcomes.find((w) => {
    if (currentUserId && w.userId === currentUserId) return false;
    if (hiddenMemberIds?.has(w.userId)) return false;
    const ts = getWelcomeTimestampMs(w);
    return ts === 0 || nowMs - ts <= COMMUNITY_WELCOME_MAX_AGE_MS;
  });

  const activeWelcome = ownWelcome || latestOtherWelcome;
  if (!activeWelcome) return null;

  const isOwn = Boolean(currentUserId && activeWelcome.userId === currentUserId);
  const activeKey = `${activeWelcome.userId}:${getWelcomeTimestampMs(activeWelcome)}`;
  if (dismissedKey === activeKey) return null;

  const displayName =
    (isOwn && currentUserName ? currentUserName : activeWelcome.displayName) || 'Nouveau membre';
  const avatarUrl = sanitizeMediaUrl(activeWelcome.avatarUrl || '');
  const dateLabel = formatFrenchDate(
    (activeWelcome.createdAt || activeWelcome.updatedAt)?.toDate() ?? null
  );

  const handleDismiss = () => {
    writeDismissedWelcomeKey(currentUserId, activeKey);
    setDismissedKey(activeKey);
  };

  return (
    <aside
      aria-label={isOwn ? 'Annonce de bienvenue' : `Bienvenue à ${displayName}`}
      className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/80 dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 transition-colors"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {avatarUrl && !avatarFailed ? (
            <img
              src={avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="w-10 h-10 rounded-full object-cover shrink-0 mt-0.5 border border-stone-200/80 dark:border-white/10"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-stone-900/[0.06] dark:bg-white/[0.08] text-stone-800 dark:text-slate-100 font-display text-base flex items-center justify-center shrink-0 mt-0.5">
              {isOwn ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                displayName.slice(0, 1).toUpperCase()
              )}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-stone-400 dark:text-slate-500 font-medium">
              {isOwn ? 'Bienvenue sur Lisière' : `Nouveau membre · ${dateLabel}`}
            </p>
            <h2 className="font-display text-lg sm:text-xl font-medium text-stone-900 dark:text-slate-100 leading-snug">
              {isOwn
                ? `Heureux de vous accueillir, ${displayName}`
                : `Bienvenue sur Lisière, ${displayName}`}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {isOwn
                ? 'Installez-vous dans les salons littéraires, personnalisez votre profil et activez les notifications pour suivre les messages et les arrivées de la communauté.'
                : `${displayName} vient de rejoindre Lisière. Souhaitez-lui la bienvenue ou découvrez son profil.`}
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1.5">
              {isOwn ? (
                <>
                  {notifSupported && !notifActive && notifPermission !== 'denied' && (
                    <button
                      type="button"
                      disabled={notifRequesting}
                      onClick={() => {
                        if (notifPermission === 'granted') {
                          updatePreferences({
                            enabled: true,
                            messages: true,
                            announcements: true,
                          });
                        } else {
                          void requestPermission();
                        }
                      }}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>
                        {notifRequesting ? 'Autorisation…' : 'Activer les notifications'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenAnnouncements}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-stone-200/80 dark:border-white/[0.10] text-xs font-medium text-stone-700 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>Voir les annonces</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onGreetMember(activeWelcome)}
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Souhaiter la bienvenue</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenProfile(activeWelcome.userId)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-stone-200/80 dark:border-white/[0.10] text-xs font-medium text-stone-700 dark:text-slate-200 hover:bg-stone-900/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>Voir le profil</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAnnouncements}
                    className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>Toutes les annonces</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Masquer cette annonce de bienvenue"
          className="min-h-[36px] min-w-[36px] -mt-1 -mr-1 rounded-full text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center shrink-0 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
