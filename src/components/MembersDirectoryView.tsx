import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  MessageCircle,
  Music2,
  Search,
  Sparkles,
  Star,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getWelcomeTimestampMs } from '../lib/announcementsService';
import {
  buildCommonConnectionSuggestions,
  loadCommonSalonPeers,
} from '../lib/communitySuggestions';
import {
  AnyProfileBadgeId,
  buildEngagementBadgesByUser,
  ENGAGEMENT_BADGE_DEFINITIONS,
  getProfileBadges,
  isValidEngagementBadgeId,
  MEMBER_BADGE_DEFINITIONS,
  profileMatchesBadgeQuery,
} from '../lib/memberBadges';
import { isModerationAdminEmail } from '../lib/moderationLabels';
import { toggleFavoriteAuthor } from '../lib/storyService';
import { formatFrenchDate, STORY_THEMES, THEME_MAP } from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  AppAnnouncement,
  AppFeedbackReport,
  CustomSalon,
  EngagementBadgeId,
  Exchange,
  MemberBadgeId,
  MemberWelcome,
  PredefinedSalonModerator,
  PublicProfile,
  Story,
  StoryRepost,
  StoryThemeId,
  UserRelationship,
} from '../types/story';
import { ProfileSettingsPanel, ProfileSettingsTab } from './ProfileSettingsPanel';
import { ProfileWallView } from './ProfileWallView';
import type { ReportDraft } from './ReportModal';
import { EngagementBadgeChip, ProfileBadgeChip, RoleBadgesRow } from './RoleBadge';

export type ProfilesPageTab = 'directory' | 'my-profile' | 'edit-profile';

interface MembersDirectoryViewProps {
  profiles: PublicProfile[];
  profilesLoaded: boolean;
  hasMoreProfiles?: boolean;
  loadingMoreProfiles?: boolean;
  onLoadMoreProfiles?: () => void;
  selectedMemberId: string | null;
  subTab?: ProfilesPageTab;
  initialSubTab?: ProfilesPageTab;
  onChangeSubTab?: (tab: ProfilesPageTab) => void;
  publicStories: Story[];
  myStories?: Story[];
  myReposts?: StoryRepost[];
  existingExchanges: Exchange[];
  customSalons?: CustomSalon[];
  relationships?: UserRelationship[];
  adminUserIds?: Set<string>;
  predefinedSalonModerators?: Record<StoryThemeId, PredefinedSalonModerator[]>;
  onSelectMember: (userId: string | null) => void;
  onReadStory: (story: Story) => void;
  onOpenStoryById?: (storyId: string) => void;
  onShareStory?: (story: Story) => void;
  onEditRepost?: (repost: StoryRepost) => void;
  onOpenExchange: (exchangeId: string) => void;
  onStartDirectChat: (member: PublicProfile) => void;
  onOpenReport?: (draft: ReportDraft) => void;
  themeMode?: 'light' | 'dark';
  onToggleTheme?: () => void;
  announcements?: AppAnnouncement[];
  memberWelcomes?: MemberWelcome[];
  unreadAnnouncementsCount?: number;
  lastSeenAnnouncementMs?: number;
  onMarkAnnouncementsSeen?: () => void;
  onGreetMember?: (welcome: MemberWelcome) => void;
  appFeedbackReports?: AppFeedbackReport[];
  unreadFeedbackCount?: number;
  initialSettingsTab?:
    | ProfileSettingsTab
    | { tab: ProfileSettingsTab; nonce: number }
    | null;
  defaultFeedbackArea?: string;
}

export function MembersDirectoryView({
  profiles,
  profilesLoaded,
  hasMoreProfiles = false,
  loadingMoreProfiles = false,
  onLoadMoreProfiles,
  selectedMemberId,
  subTab: controlledSubTab,
  initialSubTab = 'directory',
  onChangeSubTab,
  publicStories,
  myStories = [],
  myReposts = [],
  existingExchanges,
  customSalons = [],
  relationships = [],
  adminUserIds,
  predefinedSalonModerators,
  onSelectMember,
  onReadStory,
  onOpenStoryById,
  onShareStory,
  onEditRepost,
  onOpenExchange,
  onStartDirectChat,
  onOpenReport,
  themeMode = 'light',
  onToggleTheme,
  announcements = [],
  memberWelcomes = [],
  unreadAnnouncementsCount = 0,
  lastSeenAnnouncementMs = 0,
  onMarkAnnouncementsSeen,
  onGreetMember,
  appFeedbackReports = [],
  unreadFeedbackCount = 0,
  initialSettingsTab = null,
  defaultFeedbackArea = 'Général',
}: MembersDirectoryViewProps) {
  const { user, profile: currentProfile, privateInfo, favoriteAuthors, signInWithGoogle } =
    useAuth();
  const [internalSubTab, setInternalSubTab] = useState<ProfilesPageTab>(initialSubTab);
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (next: ProfilesPageTab) => {
    setInternalSubTab(next);
    onChangeSubTab?.(next);
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [badgeFilter, setBadgeFilter] = useState<'all' | AnyProfileBadgeId>('all');
  const [showOnlyFollowed, setShowOnlyFollowed] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const [favBusyId, setFavBusyId] = useState<string | null>(null);
  const [commonSalonPeers, setCommonSalonPeers] = useState<Map<string, Set<string>>>(
    () => new Map()
  );

  const favoriteAuthorIdSet = useMemo(
    () => new Set(favoriteAuthors.map((a) => a.authorId)),
    [favoriteAuthors]
  );

  const handleToggleFavorite = async (member: PublicProfile) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (user.uid === member.userId || favBusyId) return;
    setFavBusyId(member.userId);
    try {
      await toggleFavoriteAuthor(user.uid, member.userId, member.displayName);
    } catch (err) {
      console.error('Erreur auteur favori:', err);
    } finally {
      setFavBusyId(null);
    }
  };

  useEffect(() => {
    setInternalSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!user?.uid || customSalons.length === 0 || subTab !== 'directory' || selectedMemberId) {
      return;
    }
    let cancelled = false;
    void loadCommonSalonPeers(user.uid, customSalons)
      .then((map) => {
        if (!cancelled) setCommonSalonPeers(map);
      })
      .catch(() => {
        if (!cancelled) setCommonSalonPeers(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, customSalons, subTab, selectedMemberId]);

  const storyCountByAuthor = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of publicStories) {
      if (s.isAnonymous) continue;
      map[s.authorId] = (map[s.authorId] || 0) + 1;
    }
    return map;
  }, [publicStories]);

  const hiddenMemberIds = useMemo(
    () => new Set(relationships.map((r) => r.targetUserId)),
    [relationships]
  );

  const visibleProfiles = useMemo(
    () => profiles.filter((p) => p.userId !== user?.uid && !hiddenMemberIds.has(p.userId)),
    [profiles, hiddenMemberIds, user?.uid]
  );

  const recentCommunityWelcomes = useMemo(() => {
    const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    return memberWelcomes
      .filter((w) => {
        if (user?.uid && w.userId === user.uid) return false;
        if (hiddenMemberIds.has(w.userId)) return false;
        const ts = getWelcomeTimestampMs(w);
        return ts === 0 || nowMs - ts <= maxAgeMs;
      })
      .slice(0, 6);
  }, [memberWelcomes, user?.uid, hiddenMemberIds]);

  const moderatedSalonsByUser = useMemo(() => {
    const map: Record<string, string[]> = {};
    if (!predefinedSalonModerators) return map;
    for (const theme of STORY_THEMES) {
      const mods = predefinedSalonModerators[theme.id] ?? [];
      for (const mod of mods) {
        if (!map[mod.userId]) map[mod.userId] = [];
        map[mod.userId].push(THEME_MAP[theme.id]?.shortSalonName ?? theme.shortSalonName);
      }
    }
    return map;
  }, [predefinedSalonModerators]);

  const engagementByAuthor = useMemo(
    () => buildEngagementBadgesByUser(publicStories, existingExchanges),
    [publicStories, existingExchanges]
  );

  const memberHasBadge = (
    member: PublicProfile,
    targetBadge: AnyProfileBadgeId
  ): boolean => {
    if (isValidEngagementBadgeId(targetBadge)) {
      const earned = engagementByAuthor.get(member.userId)?.badges ?? [];
      return earned.includes(targetBadge as EngagementBadgeId);
    }
    const badges = getProfileBadges(member);
    if (badges.includes(targetBadge as MemberBadgeId)) return true;
    if (
      targetBadge === 'administrateur' &&
      (member.isAdmin ||
        adminUserIds?.has(member.userId) ||
        (member.userId === user?.uid && isModerationAdminEmail(user?.email)))
    ) {
      return true;
    }
    if (
      targetBadge === 'moderateur' &&
      (moderatedSalonsByUser[member.userId]?.length ?? 0) > 0
    ) {
      return true;
    }
    return false;
  };

  const availableBadgeFilters = useMemo(() => {
    const manualFilters = MEMBER_BADGE_DEFINITIONS.filter((def) =>
      visibleProfiles.some((member) => memberHasBadge(member, def.id))
    ).map((def) => ({ id: def.id as AnyProfileBadgeId, kind: 'manual' as const }));

    const engagementFilters = ENGAGEMENT_BADGE_DEFINITIONS.filter((def) =>
      visibleProfiles.some((member) => memberHasBadge(member, def.id))
    ).map((def) => ({ id: def.id as AnyProfileBadgeId, kind: 'engagement' as const }));

    return [...engagementFilters, ...manualFilters];
  }, [
    visibleProfiles,
    engagementByAuthor,
    adminUserIds,
    moderatedSalonsByUser,
    user?.uid,
    user?.email,
  ]);

  const suggestedConnections = useMemo(() => {
    if (!user?.uid) return [];
    return buildCommonConnectionSuggestions({
      currentUserId: user.uid,
      currentProfile: currentProfile ?? null,
      currentFavoriteThemes: privateInfo?.favoriteThemes ?? [],
      candidateProfiles: visibleProfiles,
      publicStories,
      commonSalonPeers,
      hiddenMemberIds,
      maxResults: 6,
    });
  }, [
    user?.uid,
    currentProfile,
    privateInfo?.favoriteThemes,
    visibleProfiles,
    publicStories,
    commonSalonPeers,
    hiddenMemberIds,
  ]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleProfiles.filter((p) => {
      if (showOnlyFollowed && !favoriteAuthorIdSet.has(p.userId)) return false;
      if (badgeFilter !== 'all' && !memberHasBadge(p, badgeFilter)) return false;
      if (!q) return true;
      const extraRoles = [
        ...(adminUserIds?.has(p.userId) ? ['Administrateur'] : []),
        ...((moderatedSalonsByUser[p.userId]?.length ?? 0) > 0 ? ['Modérateur'] : []),
      ];
      const earnedEngagement = engagementByAuthor.get(p.userId)?.badges ?? [];
      return (
        p.displayName.toLowerCase().includes(q) ||
        (p.bio || '').toLowerCase().includes(q) ||
        (p.favoriteTrackTitle || '').toLowerCase().includes(q) ||
        (p.favoriteNovel || '').toLowerCase().includes(q) ||
        (p.interests || '').toLowerCase().includes(q) ||
        profileMatchesBadgeQuery(p, q, extraRoles, earnedEngagement)
      );
    });
  }, [
    visibleProfiles,
    showOnlyFollowed,
    favoriteAuthorIdSet,
    engagementByAuthor,
    searchQuery,
    badgeFilter,
    adminUserIds,
    moderatedSalonsByUser,
    user?.uid,
    user?.email,
  ]);

  if (selectedMemberId) {
    const isOwnSelected = Boolean(user && user.uid === selectedMemberId);
    const memberStories = isOwnSelected
      ? myStories
      : publicStories.filter((s) => s.authorId === selectedMemberId && !s.isAnonymous);

    return (
      <ProfileWallView
        memberId={selectedMemberId}
        memberStories={memberStories}
        existingExchanges={existingExchanges}
        relationships={relationships}
        adminUserIds={adminUserIds}
        moderatedSalonNames={moderatedSalonsByUser[selectedMemberId] ?? []}
        onBack={() => {
          setSubTab('directory');
          onSelectMember(null);
        }}
        onEditProfile={
          isOwnSelected
            ? () => {
                onSelectMember(null);
                setSubTab('edit-profile');
              }
            : undefined
        }
        onReadStory={onReadStory}
        onOpenStoryById={onOpenStoryById}
        onShareStory={onShareStory}
        onEditRepost={onEditRepost}
        onOpenMemberWall={(uid) => onSelectMember(uid)}
        unreadAnnouncementsCount={unreadAnnouncementsCount}
        unreadFeedbackCount={unreadFeedbackCount}
        onOpenExchange={onOpenExchange}
        onOpenReport={onOpenReport}
      />
    );
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16">
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-8 sm:p-10">
          <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-3">
            Profils · Murs & affinités
          </p>
          <h1 className="font-display text-3xl font-medium text-stone-900 dark:text-stone-100 mb-3">
            Découvrir les profils par leurs musiques, photos et lectures
          </h1>
          <p className="text-base text-stone-600 dark:text-stone-400 leading-relaxed mb-6">
            Chaque membre dispose d’une page de profil dédiée où partager ses photos, sa musique préférée, ses romans et ses histoires repartagées. Connectez-vous pour visiter les profils ou composer le vôtre.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 transition-colors whitespace-nowrap"
          >
            Se connecter avec Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header shown only for directory and settings views (my-profile opens directly on the profile card) */}
      {subTab !== 'my-profile' && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-stone-200 dark:border-stone-800">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
              {subTab === 'directory'
                ? 'Communauté · Membres'
                : 'Compte · Paramètres & accomplissements'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-medium text-stone-900 dark:text-stone-100">
              {subTab === 'edit-profile' ? 'Paramètres' : 'Profils'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {subTab === 'edit-profile' && (
              <button
                type="button"
                onClick={() => setSubTab('my-profile')}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à mon profil</span>
              </button>
            )}

            {subTab === 'directory' && (
              <button
                type="button"
                onClick={() => setSubTab('my-profile')}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <UserIcon className="w-3.5 h-3.5" />
                <span>Mon profil</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Tab 1: Community Profiles Directory */}
      {subTab === 'directory' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {filteredProfiles.length} profil{filteredProfiles.length > 1 ? 's' : ''} public
                {filteredProfiles.length > 1 ? 's' : ''}
              </p>
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Chercher un nom, badge, musique, livre…"
                  aria-label="Rechercher un profil"
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md text-sm text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
                />
              </div>
            </div>

            {(availableBadgeFilters.length > 0 || favoriteAuthors.length > 0) && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap sm:overflow-visible">
                <button
                  type="button"
                  onClick={() => {
                    setBadgeFilter('all');
                    setShowOnlyFollowed(false);
                  }}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    badgeFilter === 'all' && !showOnlyFollowed
                      ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  Tous les membres
                </button>
                {favoriteAuthors.length > 0 && (
                  <button
                    type="button"
                    aria-pressed={showOnlyFollowed}
                    onClick={() => setShowOnlyFollowed((prev) => !prev)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      showOnlyFollowed
                        ? 'bg-[#1B365D] dark:bg-sky-700 text-white border-[#1B365D] dark:border-sky-600'
                        : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${showOnlyFollowed ? 'fill-current' : ''}`} />
                    <span>Mes suivis ({favoriteAuthors.length})</span>
                  </button>
                )}
                {availableBadgeFilters.map((item) => {
                  const active = badgeFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setBadgeFilter(active ? 'all' : item.id)}
                      aria-pressed={active}
                      className={`min-h-[32px] px-2 py-1 rounded-md border transition-colors inline-flex items-center gap-1 shrink-0 ${
                        active
                          ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 ring-1 ring-[#1B365D]/30 dark:ring-sky-400/30'
                          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-stone-400'
                      }`}
                    >
                      {item.kind === 'engagement' ? (
                        <EngagementBadgeChip
                          badgeId={item.id as EngagementBadgeId}
                          compact
                        />
                      ) : (
                        <ProfileBadgeChip badgeId={item.id as MemberBadgeId} compact />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Member Welcomes Strip */}
          {!searchQuery.trim() &&
            badgeFilter === 'all' &&
            !showOnlyFollowed &&
            recentCommunityWelcomes.length > 0 && (
              <section
                aria-label="Nouveaux arrivants à accueillir"
                className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/80 dark:border-white/[0.08] rounded-xl p-4 sm:p-5 space-y-3"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-stone-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-stone-700 dark:text-slate-300" />
                    <span>Nouveaux arrivants · Bienvenue sur Lisière</span>
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-slate-400">
                    Les derniers membres venus rejoindre la communauté. Envoyez un mot d’accueil ou visitez leur profil.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {recentCommunityWelcomes.map((welcome) => {
                    const safeUrl = sanitizeMediaUrl(welcome.avatarUrl || '');
                    const dateLabel = formatFrenchDate(
                      (welcome.createdAt || welcome.updatedAt)?.toDate() ?? null
                    );
                    const handleGreet = () => {
                      if (onGreetMember) {
                        onGreetMember(welcome);
                        return;
                      }
                      const matched = profiles.find((p) => p.userId === welcome.userId);
                      onStartDirectChat(
                        matched ?? {
                          userId: welcome.userId,
                          displayName: welcome.displayName,
                          avatarUrl: welcome.avatarUrl ?? '',
                          bio: '',
                          listeningNote: '',
                          discoverable: true,
                          createdAt: welcome.createdAt,
                          updatedAt: welcome.updatedAt,
                        }
                      );
                    };

                    return (
                      <div
                        key={welcome.userId}
                        className="bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/80 dark:border-white/[0.07] rounded-lg p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {safeUrl && !failedAvatars[`welcome-${welcome.userId}`] ? (
                            <img
                              src={safeUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAvatars((prev) => ({
                                  ...prev,
                                  [`welcome-${welcome.userId}`]: true,
                                }))
                              }
                              className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-stone-900/[0.06] dark:bg-white/[0.08] flex items-center justify-center text-stone-800 dark:text-slate-100 font-display text-sm shrink-0">
                              {welcome.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                              {welcome.displayName}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-slate-400">
                              Arrivé · {dateLabel}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/60 dark:border-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => onSelectMember(welcome.userId)}
                            className="text-xs font-medium text-stone-700 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>Voir le profil</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={handleGreet}
                            className="min-h-[30px] px-2.5 py-1 text-[11px] font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity"
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>Accueillir</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

          {/* Privacy-preserving Common Suggestions (strictly non-follow signals) */}
          {!searchQuery.trim() &&
            badgeFilter === 'all' &&
            !showOnlyFollowed &&
            suggestedConnections.length > 0 && (
              <section
                aria-label="Personnes en commun"
                className="bg-[#FAF8F4] dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 rounded-xl p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-400" />
                      <span>Personnes en commun · Suggestions</span>
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Profils rapprochés par vos salons partagés, confessions ou centres d’intérêt — vos suivis restent toujours confidentiels.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {suggestedConnections.map((item) => {
                    const member = item.profile;
                    const safeUrl = sanitizeMediaUrl(member.avatarUrl);
                    const isFollowed = favoriteAuthorIdSet.has(member.userId);
                    return (
                      <div
                        key={member.userId}
                        className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {safeUrl && !failedAvatars[member.userId] ? (
                            <img
                              src={safeUrl}
                              alt={member.displayName}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAvatars((prev) => ({ ...prev, [member.userId]: true }))
                              }
                              className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#F3F6FA] dark:bg-stone-800 border border-[#CBD6E6] dark:border-stone-700 flex items-center justify-center text-[#1B365D] dark:text-sky-300 font-display text-sm shrink-0">
                              {member.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                              {member.displayName}
                            </p>
                            <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 mt-0.5">
                              {item.reasons.slice(0, 2).join(' · ')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                          <button
                            type="button"
                            onClick={() => onSelectMember(member.userId)}
                            className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <span>Voir</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={favBusyId === member.userId}
                              onClick={() => void handleToggleFavorite(member)}
                              aria-pressed={isFollowed}
                              className={`min-h-[30px] px-2 py-1 text-[11px] font-medium rounded border inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                                isFollowed
                                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300'
                                  : 'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-stone-700 dark:text-stone-300 hover:border-[#1B365D]'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${isFollowed ? 'fill-current' : ''}`} />
                              <span>{isFollowed ? 'Suivi' : 'Suivre'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartDirectChat(member)}
                              className="min-h-[30px] px-2 py-1 text-[11px] font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded hover:border-[#1B365D] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>Écrire</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

          {!profilesLoaded ? (
            <div className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
              Chargement des profils de la communauté…
            </div>
          ) : filteredProfiles.length === 0 ? (
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-10 text-center space-y-3">
              <Users className="w-8 h-8 text-stone-400 mx-auto" />
              <p className="font-display text-xl text-stone-900 dark:text-stone-100">
                Aucun profil ne correspond à cette recherche
              </p>
              {(searchQuery || badgeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setBadgeFilter('all');
                  }}
                  className="min-h-[38px] px-4 py-1.5 text-xs font-medium text-stone-800 dark:text-stone-200 border border-stone-300 dark:border-stone-700 rounded-md hover:border-stone-500"
                >
                  Afficher tous les profils
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProfiles.map((member) => {
                const isMe = member.userId === user.uid;
                const storiesCount = storyCountByAuthor[member.userId] || 0;
                const safeAvatarUrl = sanitizeMediaUrl(member.avatarUrl);
                return (
                  <article
                    key={member.userId}
                    className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-4 sm:p-6 flex flex-col justify-between space-y-4 sm:space-y-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {safeAvatarUrl && !failedAvatars[member.userId] ? (
                            <img
                              src={safeAvatarUrl}
                              alt={member.displayName}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedAvatars((prev) => ({ ...prev, [member.userId]: true }))
                              }
                              className="w-11 h-11 rounded-full object-cover border border-stone-200 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-[#F3F6FA] border border-[#CBD6E6] flex items-center justify-center text-[#1B365D] font-display text-lg shrink-0">
                              {member.displayName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h2 className="font-display text-xl font-medium text-stone-900 dark:text-stone-100 truncate">
                                {member.displayName}
                              </h2>
                              <RoleBadgesRow
                                isAdmin={Boolean(
                                  member.isAdmin ||
                                    adminUserIds?.has(member.userId) ||
                                    (isMe && isModerationAdminEmail(user?.email))
                                )}
                                isModerator={(moderatedSalonsByUser[member.userId]?.length ?? 0) > 0}
                                profileBadges={member.badges}
                                engagementBadges={engagementByAuthor.get(member.userId)?.badges}
                                compact
                                iconOnly
                              />
                            </div>
                            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                              {isMe ? 'Votre profil' : 'Profil public'} · {storiesCount} récit
                              {storiesCount > 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>
                      </div>

                      {member.bio ? (
                        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed line-clamp-3">
                          {member.bio}
                        </p>
                      ) : (
                        <p className="text-sm text-stone-400 dark:text-stone-500 italic">
                          Présentation en cours d’écriture.
                        </p>
                      )}

                      {(member.favoriteTrackTitle || member.favoriteNovel) && (
                        <div className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-700 dark:text-stone-300">
                          {member.favoriteTrackTitle && (
                            <p className="flex items-center gap-1.5 truncate">
                              <Music2 className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300 shrink-0" />
                              <span className="truncate">
                                {member.favoriteTrackTitle}
                                {member.favoriteTrackArtist
                                  ? ` — ${member.favoriteTrackArtist}`
                                  : ''}
                              </span>
                            </p>
                          )}
                          {member.favoriteNovel && (
                            <p className="flex items-center gap-1.5 truncate">
                              <BookOpen className="w-3.5 h-3.5 text-[#8C4D0E] dark:text-sky-400 shrink-0" />
                              <span className="truncate">{member.favoriteNovel}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          isMe ? setSubTab('my-profile') : onSelectMember(member.userId)
                        }
                        className="min-h-[38px] text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>{isMe ? 'Ouvrir mon profil' : 'Voir le profil'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      {!isMe && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={favBusyId === member.userId}
                            onClick={() => void handleToggleFavorite(member)}
                            aria-pressed={favoriteAuthorIdSet.has(member.userId)}
                            title={
                              favoriteAuthorIdSet.has(member.userId)
                                ? 'Retirer des auteurs favoris'
                                : 'Suivre dans Pour vous'
                            }
                            className={`min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-md border inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                              favoriteAuthorIdSet.has(member.userId)
                                ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300'
                                : 'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-stone-700 dark:text-stone-300 hover:border-[#1B365D] hover:text-[#1B365D]'
                            } disabled:opacity-50`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                favoriteAuthorIdSet.has(member.userId) ? 'fill-current' : ''
                              }`}
                            />
                            <span>
                              {favoriteAuthorIdSet.has(member.userId) ? 'Suivi' : 'Suivre'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onStartDirectChat(member)}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-800 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md hover:border-[#1B365D] dark:hover:border-sky-400 hover:text-[#1B365D] inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Écrire</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {hasMoreProfiles && onLoadMoreProfiles && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMoreProfiles}
                onClick={onLoadMoreProfiles}
                className="min-h-[40px] px-5 py-2 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white dark:bg-white/[0.04] border border-stone-200 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 disabled:opacity-60 transition-colors"
              >
                {loadingMoreProfiles ? 'Chargement des membres…' : 'Charger plus de membres'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: My Own Standalone Profile Wall */}
      {subTab === 'my-profile' && (
        <ProfileWallView
          memberId={user.uid}
          memberStories={myStories}
          existingExchanges={existingExchanges}
          adminUserIds={adminUserIds}
          moderatedSalonNames={moderatedSalonsByUser[user.uid] ?? []}
          onEditProfile={() => setSubTab('edit-profile')}
          onReadStory={onReadStory}
          onOpenStoryById={onOpenStoryById}
          onShareStory={onShareStory}
          onEditRepost={onEditRepost}
          onOpenMemberWall={(uid) => onSelectMember(uid)}
          unreadAnnouncementsCount={unreadAnnouncementsCount}
          unreadFeedbackCount={unreadFeedbackCount}
          onOpenExchange={onOpenExchange}
          embedded
        />
      )}

      {/* Tab 3: Edit My Profile, Privacy, Theme & Achievements */}
      {subTab === 'edit-profile' && (
        <ProfileSettingsPanel
          reposts={myReposts}
          memberStories={myStories}
          existingExchanges={existingExchanges}
          themeMode={themeMode}
          onToggleTheme={onToggleTheme}
          announcements={announcements}
          memberWelcomes={memberWelcomes}
          hiddenMemberIds={hiddenMemberIds}
          unreadAnnouncementsCount={unreadAnnouncementsCount}
          lastSeenAnnouncementMs={lastSeenAnnouncementMs}
          onMarkAnnouncementsSeen={onMarkAnnouncementsSeen}
          onGreetMember={onGreetMember}
          onOpenMemberProfile={(uid) => onSelectMember(uid)}
          appFeedbackReports={appFeedbackReports}
          unreadFeedbackCount={unreadFeedbackCount}
          defaultFeedbackArea={defaultFeedbackArea}
          initialTab={initialSettingsTab}
        />
      )}
    </div>
  );
}

