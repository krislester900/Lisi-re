import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Bug,
  Camera,
  Check,
  Globe,
  Info,
  Lock,
  MessageCircle,
  MessageSquareOff,
  Moon,
  Music2,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  computeMemberEngagementBadges,
  computeMemberEngagementStats,
  ENGAGEMENT_BADGE_DEFINITIONS,
  getProfileBadges,
  MEMBER_BADGE_DEFINITIONS,
  MemberEngagementStats,
} from '../lib/memberBadges';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import { compressAvatarForProfile } from '../lib/storageService';
import {
  formatFriendlyFirestoreError,
  syncUserRepostsVisibility,
  updatePublicProfile,
  updateUserAgeProfile,
} from '../lib/storyService';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  AppAnnouncement,
  AppFeedbackReport,
  EngagementBadgeId,
  Exchange,
  FIELD_LIMITS,
  MemberWelcome,
  Story,
  StoryRepost,
} from '../types/story';
import { AccountSwitcherSection } from './AccountSwitcherSection';
import { AnnouncementsSettingsSection } from './AnnouncementsSettingsSection';
import { FeedbackReportsSettingsSection } from './FeedbackReportsSettingsSection';
import { KrisNdriCorpMark } from './KrisNdriCorpMark';
import { MusicCatalogPicker } from './MusicCatalogPicker';
import { NotificationPermissionCard } from './NotificationPermissionCard';
import { EngagementBadgeChip, ProfileBadgeChip } from './RoleBadge';

export type ProfileSettingsTab =
  | 'profile'
  | 'achievements'
  | 'announcements'
  | 'feedback'
  | 'about';

interface ProfileSettingsPanelProps {
  reposts: StoryRepost[];
  memberStories?: Story[];
  existingExchanges?: Exchange[];
  themeMode?: 'light' | 'dark';
  onToggleTheme?: () => void;
  onSavedSuccess?: () => void;
  announcements?: AppAnnouncement[];
  memberWelcomes?: MemberWelcome[];
  hiddenMemberIds?: Set<string>;
  unreadAnnouncementsCount?: number;
  lastSeenAnnouncementMs?: number;
  onMarkAnnouncementsSeen?: () => void;
  onGreetMember?: (welcome: MemberWelcome) => void;
  onOpenMemberProfile?: (userId: string) => void;
  appFeedbackReports?: AppFeedbackReport[];
  unreadFeedbackCount?: number;
  defaultFeedbackArea?: string;
  initialTab?:
    | ProfileSettingsTab
    | { tab: ProfileSettingsTab; nonce: number }
    | null;
}

function getEngagementProgressLabel(
  badgeId: EngagementBadgeId,
  stats: MemberEngagementStats
): string {
  const interactions = stats.totalResonances + stats.totalEchoes;
  switch (badgeId) {
    case 'contributeur_bienveillant':
      return `${interactions}/3 interactions · ${stats.activeExchangesCount}/2 passerelles`;
    case 'romancier_prolifique':
      return `${stats.novelCount}/2 romans · ${stats.totalNovelChapters}/3 chapitres`;
    case 'plume_reguliere':
      return `${stats.publicStoriesCount}/3 récits publics`;
    case 'voix_des_salons':
      return `${stats.distinctSalonsCount}/2 salons distincts`;
  }
}

export function ProfileSettingsPanel({
  reposts,
  memberStories = [],
  existingExchanges = [],
  themeMode = 'light',
  onToggleTheme,
  onSavedSuccess,
  announcements = [],
  memberWelcomes = [],
  hiddenMemberIds,
  unreadAnnouncementsCount = 0,
  lastSeenAnnouncementMs = 0,
  onMarkAnnouncementsSeen,
  onGreetMember,
  onOpenMemberProfile,
  appFeedbackReports = [],
  unreadFeedbackCount = 0,
  defaultFeedbackArea = 'Général',
  initialTab = null,
}: ProfileSettingsPanelProps) {
  const { user, profile, privateInfo } = useAuth();
  const [settingsTab, setSettingsTab] = useState<ProfileSettingsTab>(() => {
    if (!initialTab) return 'profile';
    return typeof initialTab === 'string' ? initialTab : initialTab.tab;
  });
  const [announcementCutoffMs, setAnnouncementCutoffMs] = useState<number>(lastSeenAnnouncementMs);
  const lastSeenRef = useRef<number>(lastSeenAnnouncementMs);
  lastSeenRef.current = lastSeenAnnouncementMs;

  useEffect(() => {
    if (!initialTab) return;
    const nextTab = typeof initialTab === 'string' ? initialTab : initialTab.tab;
    setSettingsTab(nextTab);
    if (nextTab === 'announcements') {
      setAnnouncementCutoffMs(lastSeenRef.current);
      onMarkAnnouncementsSeen?.();
    }
  }, [initialTab, onMarkAnnouncementsSeen]);

  const handleSelectSettingsTab = (nextTab: ProfileSettingsTab) => {
    if (nextTab === 'announcements') {
      setAnnouncementCutoffMs(lastSeenRef.current);
      onMarkAnnouncementsSeen?.();
    }
    setSettingsTab(nextTab);
  };

  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarPreviewFailed, setAvatarPreviewFailed] = useState(false);
  const [bio, setBio] = useState('');
  const [listeningNote, setListeningNote] = useState('');
  const [favoriteTrackTitle, setFavoriteTrackTitle] = useState('');
  const [favoriteTrackArtist, setFavoriteTrackArtist] = useState('');
  const [favoriteTrackUrl, setFavoriteTrackUrl] = useState('');
  const [showMusicSearch, setShowMusicSearch] = useState(false);
  const [favoriteNovel, setFavoriteNovel] = useState('');
  const [interests, setInterests] = useState('');
  const [discoverable, setDiscoverable] = useState(true);
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [syncRepostsOnSave, setSyncRepostsOnSave] = useState(true);
  const [declaredAgeInput, setDeclaredAgeInput] = useState('');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    setAvatarPreviewFailed(false);
    if (profile) {
      setDisplayName(profile.displayName);
      setAvatarUrl(profile.avatarUrl ?? '');
      setBio(profile.bio);
      setListeningNote(profile.listeningNote);
      setFavoriteTrackTitle(profile.favoriteTrackTitle ?? '');
      setFavoriteTrackArtist(profile.favoriteTrackArtist ?? '');
      setFavoriteTrackUrl(profile.favoriteTrackUrl ?? '');
      setFavoriteNovel(profile.favoriteNovel ?? '');
      setInterests(profile.interests ?? '');
      setDiscoverable(profile.discoverable !== false);
      setCommentsDisabled(profile.commentsDisabled === true);
    } else if (user) {
      setDisplayName(user.displayName || 'Auteur');
      setAvatarUrl(user.photoURL ?? '');
      setBio('');
      setListeningNote('');
      setFavoriteTrackTitle('');
      setFavoriteTrackArtist('');
      setFavoriteTrackUrl('');
      setFavoriteNovel('');
      setInterests('');
      setDiscoverable(true);
      setCommentsDisabled(false);
    }
  }, [profile, user]);

  useEffect(() => {
    if (typeof privateInfo?.declaredAge === 'number' && Number.isFinite(privateInfo.declaredAge)) {
      setDeclaredAgeInput(String(privateInfo.declaredAge));
    } else {
      setDeclaredAgeInput('');
    }
  }, [privateInfo?.declaredAge]);

  if (!user) return null;

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileError(null);
    setProfileMessage(null);
    setAvatarBusy(true);
    try {
      const compressed = await compressAvatarForProfile(file, user.uid);
      setAvatarUrl(compressed);
      setAvatarPreviewFailed(false);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Impossible de préparer cette photo de profil.'
      );
    } finally {
      setAvatarBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileMessage(null);
    const trimmedAge = declaredAgeInput.trim();
    let parsedAge: number | null = null;
    if (trimmedAge !== '') {
      const n = Number(trimmedAge);
      if (
        !Number.isFinite(n) ||
        !Number.isInteger(n) ||
        n < FIELD_LIMITS.userAge.min ||
        n > FIELD_LIMITS.userAge.max
      ) {
        setProfileError(
          `Indiquez votre âge en nombre entier entre ${FIELD_LIMITS.userAge.min} et ${FIELD_LIMITS.userAge.max} ans.`
        );
        return;
      }
      parsedAge = n;
    }

    setSavingProfile(true);
    try {
      const wasDiscoverable = profile?.discoverable !== false;
      await updatePublicProfile(user.uid, {
        displayName,
        avatarUrl,
        bio,
        listeningNote,
        favoriteTrackTitle,
        favoriteTrackArtist,
        favoriteTrackUrl,
        favoriteNovel,
        interests,
        discoverable,
        commentsDisabled,
      });

      if (parsedAge !== null) {
        await updateUserAgeProfile(user.uid, parsedAge);
      }

      let syncNote = '';
      if (syncRepostsOnSave && (wasDiscoverable !== discoverable || reposts.length > 0)) {
        const { updated, keptPrivate } = await syncUserRepostsVisibility(
          user.uid,
          discoverable ? 'public' : 'private'
        );
        if (updated > 0) {
          syncNote = discoverable
            ? ` ${updated} repartage${updated > 1 ? 's' : ''} passé${updated > 1 ? 's' : ''} en public.`
            : ` ${updated} repartage${updated > 1 ? 's' : ''} passé${updated > 1 ? 's' : ''} en privé.`;
        }
        if (keptPrivate > 0) {
          syncNote += ` (${keptPrivate} issu${keptPrivate > 1 ? 's' : ''} de salons privés conservé${keptPrivate > 1 ? 's' : ''} en privé.)`;
        }
      }

      setProfileMessage(
        `Votre profil, votre musique et vos réglages de confidentialité ont bien été enregistrés.${syncNote}`
      );
      onSavedSuccess?.();
    } catch (err) {
      setProfileError(
        formatFriendlyFirestoreError(err, 'Impossible d’enregistrer votre présentation.')
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const safeAvatarUrl = sanitizeMediaUrl(avatarUrl);
  const engagementStats = useMemo(
    () => computeMemberEngagementStats(memberStories, existingExchanges, user.uid),
    [memberStories, existingExchanges, user.uid]
  );
  const earnedEngagement = useMemo(
    () => new Set<EngagementBadgeId>(computeMemberEngagementBadges(engagementStats)),
    [engagementStats]
  );
  const manualBadges = getProfileBadges(profile);
  const isUserAdmin = Boolean(profile?.isAdmin || isModerationAdminEmail(user.email));

  return (
    <section className="max-w-4xl bg-white dark:bg-[#1A1815] border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-8 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-stone-800">
        <div>
          <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100">
            Paramètres
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
            Profil, confidentialité, nouveautés de l’application et retours d’amélioration.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Catégories de paramètres"
          className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-stone-900 rounded-lg self-start lg:self-auto max-w-full overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'profile'}
            onClick={() => handleSelectSettingsTab('profile')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              settingsTab === 'profile'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            Profil &amp; réglages
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'achievements'}
            onClick={() => handleSelectSettingsTab('achievements')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              settingsTab === 'achievements'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Accomplissements</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'announcements'}
            onClick={() => handleSelectSettingsTab('announcements')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              settingsTab === 'announcements'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Nouveautés</span>
            {unreadAnnouncementsCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded-full bg-[#1B365D] text-white dark:bg-sky-600 tabular-nums">
                {unreadAnnouncementsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'feedback'}
            onClick={() => handleSelectSettingsTab('feedback')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              settingsTab === 'feedback'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Retours &amp; bugs</span>
            {unreadFeedbackCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] leading-none font-semibold rounded-full bg-amber-600 text-white tabular-nums">
                {unreadFeedbackCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={settingsTab === 'about'}
            onClick={() => handleSelectSettingsTab('about')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              settingsTab === 'about'
                ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            <span>À propos</span>
          </button>
        </div>
      </div>

      {settingsTab === 'announcements' ? (
        <AnnouncementsSettingsSection
          announcements={announcements}
          memberWelcomes={memberWelcomes}
          hiddenMemberIds={hiddenMemberIds}
          unreadCutoffMs={announcementCutoffMs}
          hasUnread={unreadAnnouncementsCount > 0}
          onMarkAllRead={() => {
            setAnnouncementCutoffMs(Date.now());
            onMarkAnnouncementsSeen?.();
          }}
          onGreetMember={onGreetMember}
          onOpenMemberProfile={onOpenMemberProfile}
        />
      ) : settingsTab === 'feedback' ? (
        <FeedbackReportsSettingsSection
          reports={appFeedbackReports}
          defaultArea={defaultFeedbackArea}
        />
      ) : settingsTab === 'about' ? (
        <div className="space-y-5">
          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.16em] text-stone-400 dark:text-slate-500">
              Maison d’édition participative
            </p>
            <h3 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100">
              À propos de Lisière
            </h3>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed max-w-2xl">
              Lisière est un espace calme d’écriture, de lecture et d’échanges littéraires créé par{' '}
              <span className="font-medium text-stone-900 dark:text-stone-100">
                Kris Ivan N’dri
              </span>
              , pensé pour relier les voix à travers des salons thématiques, des confessions libres et des passerelles privées.
            </p>
          </div>

          <KrisNdriCorpMark variant="about" />
        </div>
      ) : settingsTab === 'achievements' ? (
        <div className="space-y-6">
          {/* Automatic Engagement Badges (earned & locked with progress) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-stone-800 dark:text-stone-200 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-sky-400" />
                <span>Badges d’engagement</span>
              </p>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {earnedEngagement.size}/{ENGAGEMENT_BADGE_DEFINITIONS.length} obtenus
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ENGAGEMENT_BADGE_DEFINITIONS.map((def) => {
                const unlocked = earnedEngagement.has(def.id);
                const progressText = getEngagementProgressLabel(def.id, engagementStats);
                return (
                  <div
                    key={def.id}
                    className={`rounded-lg border p-4 flex flex-col justify-between gap-2.5 ${
                      unlocked
                        ? 'border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900'
                        : 'border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 opacity-85'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EngagementBadgeChip badgeId={def.id} iconOnly />
                          <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                            {def.label}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            unlocked
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-stone-500 dark:text-stone-400'
                          }`}
                        >
                          {unlocked ? 'Obtenu' : 'À débloquer'}
                        </span>
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                        {def.description}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-stone-200/70 dark:border-stone-800 flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      <span>{def.criteriaLabel}</span>
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        {progressText}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Editorial Distinctions */}
          <div className="space-y-3 pt-4 border-t border-stone-200 dark:border-stone-800">
            <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
              Distinctions de la maison (attribuées par l’équipe)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MEMBER_BADGE_DEFINITIONS.map((def) => {
                const unlocked =
                  manualBadges.includes(def.id) ||
                  (def.id === 'administrateur' && isUserAdmin);
                return (
                  <div
                    key={def.id}
                    className={`rounded-lg border p-3.5 flex items-start gap-3 ${
                      unlocked
                        ? 'border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900'
                        : 'border-stone-200/80 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-950/60 opacity-75'
                    }`}
                  >
                    <ProfileBadgeChip badgeId={def.id} iconOnly />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                          {def.label}
                        </span>
                        {unlocked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            <Check className="w-3 h-3" />
                            <span>Obtenu</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
                            Non obtenu
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                        {def.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveProfile} className="space-y-5">
          {onToggleTheme && (
            <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                  Apparence de l’application
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {themeMode === 'dark' ? 'Thème sombre activé' : 'Thème clair activé'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-pressed={themeMode === 'dark'}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-medium text-stone-800 dark:text-sky-300 inline-flex items-center gap-2 whitespace-nowrap hover:border-[#1B365D]"
              >
                {themeMode === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4" />
                    <span>Passer en clair</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4" />
                    <span>Passer en sombre</span>
                  </>
                )}
              </button>
            </div>
          )}

          <NotificationPermissionCard variant="full" context="general" />

          <AccountSwitcherSection variant="full" />

        {/* Profile Photo Uploader */}
        <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md flex flex-col sm:flex-row sm:items-center gap-4">
          {safeAvatarUrl && !avatarPreviewFailed ? (
            <img
              src={safeAvatarUrl}
              alt={displayName || 'Votre photo de profil'}
              referrerPolicy="no-referrer"
              onError={() => setAvatarPreviewFailed(true)}
              className="w-16 h-16 rounded-full object-cover border border-stone-300 dark:border-stone-700 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#F3F6FA] dark:bg-stone-800 border border-[#CBD6E6] dark:border-stone-700 flex items-center justify-center text-[#1B365D] dark:text-sky-300 font-display text-2xl shrink-0">
              {(displayName || 'A').slice(0, 1).toUpperCase()}
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-2">
            <div>
              <p className="text-xs font-medium text-stone-800 dark:text-stone-200">Photo de profil</p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Affichée sur votre profil, votre portrait et dans l’annuaire.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
                <Camera className="w-3.5 h-3.5" />
                <span>{avatarBusy ? 'Préparation…' : 'Choisir une photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="sr-only"
                />
              </label>

              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl('');
                    setAvatarPreviewFailed(false);
                  }}
                  className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-md hover:border-red-300 hover:text-red-700 dark:hover:text-red-300 whitespace-nowrap"
                >
                  Retirer
                </button>
              )}
            </div>

            <input
              type="text"
              aria-label="Lien d’image pour la photo de profil"
              value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
              onChange={(e) => {
                setAvatarUrl(e.target.value);
                setAvatarPreviewFailed(false);
              }}
              placeholder="Ou coller un lien d’image (https://…)"
              className="w-full px-3 py-1.5 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Prénom ou nom de plume
            </label>
            <input
              id="profile-name"
              type="text"
              required
              maxLength={FIELD_LIMITS.displayName.max}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="profile-novel"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Roman ou livre préféré du moment
            </label>
            <input
              id="profile-novel"
              type="text"
              maxLength={FIELD_LIMITS.favoriteNovel.max}
              value={favoriteNovel}
              onChange={(e) => setFavoriteNovel(e.target.value)}
              placeholder="Ex. Le Petit Prince, Kafka sur le rivage…"
              className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>
        </div>

        <div>
          <label htmlFor="profile-bio" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
            Quelques mots sur vous
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            maxLength={FIELD_LIMITS.bio.max}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Ex. Étudiant qui aime écrire le soir, écouter du piano et discuter calmement…"
            className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
          />
        </div>

        <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
                Musique préférée épinglée sur votre profil
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                Cherchez sur Audius (gratuit), Spotify, Deezer ou collez un lien audio.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowMusicSearch((prev) => !prev)}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-300 bg-white dark:bg-stone-800 border border-[#1B365D]/40 dark:border-sky-400/40 rounded-md hover:border-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>{showMusicSearch ? 'Masquer le catalogue' : 'Chercher / Connecter un service'}</span>
            </button>
          </div>

          {showMusicSearch && (
            <div className="pt-2 border-t border-stone-200 dark:border-stone-800">
              <MusicCatalogPicker
                selectedUrl={favoriteTrackUrl}
                selectedTitle={favoriteTrackTitle}
                maxUrlLength={FIELD_LIMITS.favoriteTrackUrl.max}
                onSelectTrack={(picked) => {
                  setFavoriteTrackTitle(picked.title);
                  setFavoriteTrackArtist(picked.artist);
                  setFavoriteTrackUrl(picked.mediaUrl);
                  setProfileMessage(null);
                }}
                onManualUrlChange={(url) => setFavoriteTrackUrl(url)}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-track-title"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Titre de la musique préférée
              </label>
              <input
                id="profile-track-title"
                type="text"
                maxLength={FIELD_LIMITS.favoriteTrackTitle.max}
                value={favoriteTrackTitle}
                onChange={(e) => setFavoriteTrackTitle(e.target.value)}
                placeholder="Ex. Experience"
                className="w-full px-3.5 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
              />
            </div>
            <div>
              <label
                htmlFor="profile-track-artist"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
              >
                Artiste
              </label>
              <input
                id="profile-track-artist"
                type="text"
                maxLength={FIELD_LIMITS.favoriteTrackArtist.max}
                value={favoriteTrackArtist}
                onChange={(e) => setFavoriteTrackArtist(e.target.value)}
                placeholder="Ex. Ludovico Einaudi"
                className="w-full px-3.5 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-track-url"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Lien audio enregistré (Audius, Spotify, Deezer ou MP3)
            </label>
            <input
              id="profile-track-url"
              type="text"
              maxLength={FIELD_LIMITS.favoriteTrackUrl.max}
              value={favoriteTrackUrl}
              onChange={(e) => setFavoriteTrackUrl(e.target.value)}
              placeholder="https://… ou /api/music/audius/stream/…"
              className="w-full px-3.5 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="profile-interests"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Passions et goûts personnels
            </label>
            <input
              id="profile-interests"
              type="text"
              maxLength={FIELD_LIMITS.interests.max}
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              placeholder="Ex. Cinéma japonais, photographie argentique, romans…"
              className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>

          <div>
            <label
              htmlFor="profile-note"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
            >
              Ce dont vous aimez échanger
            </label>
            <input
              id="profile-note"
              type="text"
              maxLength={FIELD_LIMITS.listeningNote.max}
              value={listeningNote}
              onChange={(e) => setListeningNote(e.target.value)}
              placeholder="Ex. Musique, projets créatifs, conseils de lecture…"
              className="w-full px-3.5 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
            />
          </div>
        </div>

        <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
                <span>Votre âge (strictement privé · filtre d’accès)</span>
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5 leading-relaxed">
                Jamais affiché aux autres membres. Sert à proposer des récits et fils adaptés à votre âge et à activer les alertes « Contenu mature ».
              </p>
            </div>
            <div className="sm:w-36 shrink-0">
              <label htmlFor="profile-declared-age" className="sr-only">
                Votre âge (en années)
              </label>
              <input
                id="profile-declared-age"
                type="number"
                min={FIELD_LIMITS.userAge.min}
                max={FIELD_LIMITS.userAge.max}
                step={1}
                value={declaredAgeInput}
                onChange={(e) => setDeclaredAgeInput(e.target.value)}
                placeholder="Ex. 24"
                className="w-full px-3 py-2 bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
              />
            </div>
          </div>
        </div>

        <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
              Confidentialité du profil & des repartages
            </p>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
              Choisissez si votre compte et vos histoires repartagées apparaissent en public ou restent privés.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setDiscoverable(true)}
              className={`p-3.5 rounded-lg border text-left transition-colors space-y-1 ${
                discoverable
                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-stone-400'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                <Globe className="w-4 h-4 text-[#1B365D] dark:text-sky-300" />
                <span>Profil public</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                Apparaît dans l’annuaire des profils. Vos repartages sont publics sur votre mur par défaut.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setDiscoverable(false)}
              className={`p-3.5 rounded-lg border text-left transition-colors space-y-1 ${
                !discoverable
                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-stone-400'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                <Lock className="w-4 h-4 text-[#1B365D] dark:text-sky-300" />
                <span>Profil privé</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                Masqué de l’annuaire. Vos repartages restent privés sur votre compte par défaut.
              </p>
            </button>
          </div>

          {reposts.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={syncRepostsOnSave}
                onChange={(e) => setSyncRepostsOnSave(e.target.checked)}
                className="rounded border-stone-300 text-[#1B365D] focus:ring-[#1B365D]"
              />
              <span>
                Mettre mes repartages publics ou privés en mode {discoverable ? 'public' : 'privé'} lors de l’enregistrement (les repartages limités aux contacts ou à une sélection sont conservés)
              </span>
            </label>
          )}
        </div>

        <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-3">
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
              Commentaires sur vos écrits (profil, confessions &amp; romans)
            </p>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5 leading-relaxed">
              Permet à tout auteur ou personne publiant des confessions de bloquer les nouveaux commentaires sur l’ensemble de ses écrits.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              aria-pressed={!commentsDisabled}
              onClick={() => setCommentsDisabled(false)}
              className={`p-3.5 rounded-lg border text-left transition-colors space-y-1 ${
                !commentsDisabled
                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-stone-400'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                <MessageCircle className="w-4 h-4 text-[#1B365D] dark:text-sky-300" />
                <span>Commentaires autorisés</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                Les lecteurs peuvent commenter vos histoires, confessions et chapitres.
              </p>
            </button>

            <button
              type="button"
              aria-pressed={commentsDisabled}
              onClick={() => setCommentsDisabled(true)}
              className={`p-3.5 rounded-lg border text-left transition-colors space-y-1 ${
                commentsDisabled
                  ? 'border-[#9A3B29] dark:border-sky-400 bg-[#FDF3F1] dark:bg-stone-800'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-stone-400'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                <MessageSquareOff className="w-4 h-4 text-[#9A3B29] dark:text-sky-300" />
                <span>Commentaires désactivés</span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                Aucun nouveau commentaire ne peut être posté sous vos textes (anonymat inclus).
              </p>
            </button>
          </div>
        </div>

        {profileError && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {profileError}
          </p>
        )}
        {profileMessage && (
          <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded px-3 py-2">
            {profileMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={savingProfile}
          className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#132744] disabled:opacity-60 transition-colors whitespace-nowrap"
        >
          {savingProfile ? 'Enregistrement…' : 'Enregistrer mon profil'}
        </button>

        <KrisNdriCorpMark variant="settings" />
      </form>
      )}
    </section>
  );
}
