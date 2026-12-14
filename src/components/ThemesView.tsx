import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Bookmark,
  BookOpen,
  Clock,
  Crown,
  Eye,
  EyeOff,
  Feather,
  Heart,
  KeyRound,
  MessageCircle,
  Repeat2,
  Share2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isAdult18Story, isStoryCompliantForPublicFeed } from '../lib/contentRegulation';
import { getStoryCapsuleState } from '../lib/storySecrets';
import { fetchPublicProfile } from '../lib/storyService';
import {
  ACCENT_TONE_PALETTES,
  isStrictNovelGenre,
  NOVEL_GENRE_DESCRIPTIONS,
  NOVEL_GENRE_LABELS,
  NOVEL_GENRES,
  SERIES_STATUS_LABELS,
  STORY_THEMES,
  StrictNovelGenre,
  THEME_MAP,
} from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  CustomSalon,
  NovelGenre,
  PublicProfile,
  Story,
  StoryThemeId,
} from '../types/story';
import { AuthorsSpotlight } from './AuthorsSpotlight';
import { AdultCardPreventionNotice, MatureContentBadge } from './MatureContentBadge';
import { NovelCoverArt } from './NovelCoverArt';
import { StoryFormatKicker } from './StoryFormatKicker';

interface ThemesViewProps {
  stories: Story[];
  storiesLoaded: boolean;
  myStories?: Story[];
  customSalons: CustomSalon[];
  discoverableProfiles: PublicProfile[];
  bookmarkedStoryIds: Set<string>;
  repostedStoryIds: Set<string>;
  onToggleBookmark: (story: Story) => void;
  onOpenRepost: (story: Story) => void;
  onShareStory?: (story: Story) => void;
  onReadStory: (story: Story) => void;
  onOpenMemberWall: (userId: string) => void;
  onEnterSalon: (salonId: StoryThemeId) => void;
  onEnterCustomSalon: (customSalonId: string) => void;
  onOpenPeleMele: () => void;
  onWriteNovel: (genre?: NovelGenre) => void;
  onWriteConfession?: (theme?: StoryThemeId) => void;
  onShowNotice?: (message: string) => void;
}

type RankingWorkCategory = 'roman' | 'confession';
type SelectedNovelGenreTab = 'all' | StrictNovelGenre | 'uncategorized';
type ConfessionThemeFilter = 'all' | StoryThemeId | 'pelemele';

function getNovelGenreLabel(story: Story): string {
  if (isStrictNovelGenre(story.novelGenre)) {
    return NOVEL_GENRE_LABELS[story.novelGenre];
  }
  return 'Non classé';
}

function getConfessionBucket(story: Story): StoryThemeId | 'pelemele' {
  if (story.storyScope === 'pelemele' && !story.customSalonId) return 'pelemele';
  return story.theme;
}

function compareStoriesByPopularity(a: Story, b: Story): number {
  const viewDiff = (b.viewCount ?? 0) - (a.viewCount ?? 0);
  if (viewDiff !== 0) return viewDiff;
  const resDiff = (b.resonanceCount ?? 0) - (a.resonanceCount ?? 0);
  if (resDiff !== 0) return resDiff;
  const echoDiff = (b.echoCount ?? 0) - (a.echoCount ?? 0);
  if (echoDiff !== 0) return echoDiff;
  return (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0);
}

function getSalonDisplayInfo(story: Story, customSalons: CustomSalon[]) {
  const matchedCustom = story.customSalonId
    ? customSalons.find((cs) => cs.salonId === story.customSalonId)
    : undefined;
  const themeDef = THEME_MAP[story.theme];
  const label =
    story.customSalonName ||
    matchedCustom?.name ||
    (story.storyScope === 'pelemele' ? 'Hors salon · Pêle-mêle' : themeDef?.salonName ?? 'Salon');
  const accentColor = matchedCustom
    ? ACCENT_TONE_PALETTES[matchedCustom.accentTone]?.textAccent ?? '#1B365D'
    : story.storyScope === 'pelemele' && !story.customSalonId
      ? '#1B365D'
      : themeDef?.palette.textAccent ?? '#1B365D';
  return { label, accentColor };
}

function WorkPodiumAvatar({
  story,
  profile,
  isChampion,
  ringClass,
  size = 'podium',
}: {
  story: Story;
  profile?: PublicProfile;
  isChampion: boolean;
  ringClass: string;
  size?: 'podium' | 'inline';
}) {
  const [failed, setFailed] = useState(false);
  const safeAvatarUrl = story.isAnonymous ? null : sanitizeMediaUrl(profile?.avatarUrl);
  const displayName = story.isAnonymous ? 'Anonyme' : profile?.displayName || story.authorName;
  const initial = (displayName.trim()[0] || 'A').toUpperCase();
  const sizeClass =
    size === 'inline'
      ? 'w-5 h-5 text-[10px] border'
      : isChampion
        ? 'w-14 h-14 sm:w-20 sm:h-20 text-lg sm:text-2xl border-2'
        : 'w-11 h-11 sm:w-16 sm:h-16 text-sm sm:text-lg border-2';

  if (story.isAnonymous) {
    return (
      <div
        className={`${sizeClass} rounded-full ${ringClass} bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-sky-300 flex items-center justify-center shrink-0 shadow-sm`}
        aria-hidden="true"
      >
        <EyeOff
          className={
            size === 'inline'
              ? 'w-3 h-3'
              : isChampion
                ? 'w-5 h-5 sm:w-7 sm:h-7'
                : 'w-4 h-4 sm:w-5 sm:h-5'
          }
        />
      </div>
    );
  }

  if (safeAvatarUrl && !failed) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden ${ringClass} bg-stone-100 dark:bg-slate-800 shrink-0 shadow-sm`}
      >
        <img
          src={safeAvatarUrl}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full ${ringClass} bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300 font-display font-medium flex items-center justify-center shrink-0 shadow-sm`}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}

const VALID_PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function ThemesView({
  stories,
  storiesLoaded,
  myStories = [],
  customSalons,
  discoverableProfiles,
  bookmarkedStoryIds,
  repostedStoryIds,
  onToggleBookmark,
  onOpenRepost,
  onShareStory,
  onReadStory,
  onOpenMemberWall,
  onEnterSalon,
  onEnterCustomSalon,
  onOpenPeleMele,
  onWriteNovel,
  onWriteConfession,
  onShowNotice,
}: ThemesViewProps) {
  const { user, profile: currentUserProfile } = useAuth();
  const [workCategory, setWorkCategory] = useState<RankingWorkCategory>('roman');
  const [selectedGenre, setSelectedGenre] = useState<SelectedNovelGenreTab>('all');
  const [selectedConfessionTheme, setSelectedConfessionTheme] =
    useState<ConfessionThemeFilter>('all');
  const [fetchedProfilesByUserId, setFetchedProfilesByUserId] = useState<
    Record<string, PublicProfile | null>
  >({});
  const attemptedProfileFetchRef = useRef<Set<string>>(new Set());

  const { profileMap, resolvedProfiles } = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const prof of discoverableProfiles) {
      map.set(prof.userId, prof);
    }
    for (const [uid, prof] of Object.entries(fetchedProfilesByUserId)) {
      if (prof) {
        map.set(uid, prof);
      }
    }
    if (currentUserProfile) {
      map.set(currentUserProfile.userId, currentUserProfile);
    }
    return {
      profileMap: map,
      resolvedProfiles: Array.from(map.values()),
    };
  }, [discoverableProfiles, fetchedProfilesByUserId, currentUserProfile]);

  useEffect(() => {
    const candidateIds = new Set<string>();
    for (const story of stories) {
      if (!story.isAnonymous && story.authorId && VALID_PROFILE_ID_RE.test(story.authorId)) {
        candidateIds.add(story.authorId);
      }
    }
    for (const story of myStories) {
      if (!story.isAnonymous && story.authorId && VALID_PROFILE_ID_RE.test(story.authorId)) {
        candidateIds.add(story.authorId);
      }
    }

    const missingIds = Array.from(candidateIds).filter(
      (uid) => !profileMap.has(uid) && !attemptedProfileFetchRef.current.has(uid)
    );
    if (missingIds.length === 0) return;

    let cancelled = false;
    missingIds.forEach((uid) => attemptedProfileFetchRef.current.add(uid));

    void Promise.all(
      missingIds.map(async (uid) => {
        try {
          const prof = await fetchPublicProfile(uid);
          return [uid, prof] as const;
        } catch {
          return [uid, null] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setFetchedProfilesByUserId((prev) => {
        const next = { ...prev };
        for (const [uid, prof] of entries) {
          next[uid] = prof;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [stories, myStories, profileMap]);

  // Public novels sorted by readership (including anonymous novels)
  const allPublicNovels = useMemo(
    () =>
      stories
        .filter((s) => s.storyFormat === 'roman')
        .slice()
        .sort(compareStoriesByPopularity),
    [stories]
  );

  // Public confessions sorted by readership (including anonymous confessions)
  const allPublicConfessions = useMemo(
    () =>
      stories
        .filter((s) => (s.storyFormat ?? 'confession') !== 'roman')
        .slice()
        .sort(compareStoriesByPopularity),
    [stories]
  );

  const { novelsByGenre, uncategorizedNovels } = useMemo(() => {
    const map = new Map<StrictNovelGenre, Story[]>();
    for (const genre of NOVEL_GENRES) {
      map.set(genre, []);
    }
    const uncategorized: Story[] = [];
    for (const novel of allPublicNovels) {
      if (isStrictNovelGenre(novel.novelGenre)) {
        map.get(novel.novelGenre)?.push(novel);
      } else {
        uncategorized.push(novel);
      }
    }
    return { novelsByGenre: map, uncategorizedNovels: uncategorized };
  }, [allPublicNovels]);

  const confessionsByTheme = useMemo(() => {
    const map = new Map<StoryThemeId | 'pelemele', Story[]>();
    for (const t of STORY_THEMES) {
      map.set(t.id, []);
    }
    map.set('pelemele', []);
    for (const conf of allPublicConfessions) {
      const bucket = getConfessionBucket(conf);
      const list = map.get(bucket);
      if (list) list.push(conf);
    }
    return map;
  }, [allPublicConfessions]);

  const activeGenreNovels = useMemo(() => {
    if (selectedGenre === 'all') return allPublicNovels;
    if (selectedGenre === 'uncategorized') return uncategorizedNovels;
    return novelsByGenre.get(selectedGenre) ?? [];
  }, [selectedGenre, allPublicNovels, novelsByGenre, uncategorizedNovels]);

  const activeConfessions = useMemo(() => {
    if (selectedConfessionTheme === 'all') return allPublicConfessions;
    return confessionsByTheme.get(selectedConfessionTheme) ?? [];
  }, [selectedConfessionTheme, allPublicConfessions, confessionsByTheme]);

  const totalAllViews = useMemo(
    () => stories.reduce((sum, s) => sum + (s.viewCount ?? 0), 0),
    [stories]
  );

  const podiumNovels = activeGenreNovels.slice(0, 3);
  const otherNovels = activeGenreNovels.slice(3);

  const podiumConfessions = activeConfessions.slice(0, 3);
  const otherConfessions = activeConfessions.slice(3);

  const renderOriginLink = (story: Story) => {
    const { label, accentColor } = getSalonDisplayInfo(story, customSalons);
    return (
      <button
        type="button"
        onClick={() => {
          if (story.customSalonId) {
            onEnterCustomSalon(story.customSalonId);
          } else if (story.storyScope === 'pelemele') {
            onOpenPeleMele();
          } else {
            onEnterSalon(story.theme);
          }
        }}
        style={{ color: accentColor }}
        className="font-medium hover:underline inline-flex items-center gap-1 dark:brightness-125"
      >
        <span>{label}</span>
        <ArrowUpRight className="w-3 h-3 shrink-0" />
      </button>
    );
  };

  // Shared 2 | 1 | 3 Stepped Podium with Author Profiles perched at the top
  const renderSteppedWorksPodium = (
    podiumStories: Story[],
    mode: 'roman' | 'confession',
    subtitle: string
  ) => {
    const isConfession = mode === 'confession';

    return (
      <div className="bg-white dark:bg-[#141922] border border-stone-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
            {subtitle}
          </p>
          <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
            Lectures &amp; résonances
          </span>
        </div>

        <div
          className={
            podiumStories.length >= 3
              ? 'grid grid-cols-3 items-end gap-2 sm:gap-4 max-w-3xl mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
              : podiumStories.length === 2
                ? 'grid grid-cols-2 items-end gap-3 sm:gap-5 max-w-xl mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
                : 'max-w-xs mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
          }
        >
          {podiumStories.map((story, idx) => {
            const rank = (idx + 1) as 1 | 2 | 3;
            const isChampion = rank === 1;
            const isSecond = rank === 2;
            const authorProf = story.isAnonymous ? undefined : profileMap.get(story.authorId);
            const authorLabel = story.isAnonymous
              ? 'Anonyme'
              : authorProf?.displayName || story.authorName;

            const orderClass =
              podiumStories.length >= 3
                ? isChampion
                  ? 'order-2'
                  : isSecond
                    ? 'order-1'
                    : 'order-3'
                : podiumStories.length === 2
                  ? isChampion
                    ? 'order-2'
                    : 'order-1'
                  : 'order-1';

            const avatarRing = isChampion
              ? 'border-[#D4AF37] dark:border-[#E5C158]'
              : isSecond
                ? 'border-slate-400'
                : 'border-[#8D6E63] dark:border-slate-500';

            const medalBadgeClass = isChampion
              ? 'bg-[#D4AF37] text-stone-950 border-[#FBF9F5] dark:border-[#141922]'
              : isSecond
                ? 'bg-slate-300 dark:bg-slate-600 text-stone-900 dark:text-white border-[#FBF9F5] dark:border-[#141922]'
                : 'bg-[#A1785B] dark:bg-slate-700 text-white border-[#FBF9F5] dark:border-[#141922]';

            const pedestalClass = isChampion
              ? isConfession
                ? 'min-h-[144px] sm:min-h-[176px] bg-gradient-to-b from-[#FDF1EE] to-[#F3CFC7] dark:from-[#2D1A22] dark:to-[#1C1117] border-t-4 border-t-[#9A3B29] dark:border-t-rose-400 border-x border-b border-[#DFB0A6] dark:border-rose-900/60'
                : 'min-h-[144px] sm:min-h-[176px] bg-gradient-to-b from-[#FAF3DC] to-[#EDE0B5] dark:from-[#1D2B44] dark:to-[#131C2D] border-t-4 border-t-[#D4AF37] dark:border-t-sky-400 border-x border-b border-[#D8C58A] dark:border-slate-700'
              : isSecond
                ? 'min-h-[112px] sm:min-h-[136px] bg-gradient-to-b from-stone-100 to-stone-200/90 dark:from-[#1A2231] dark:to-[#121824] border-t-4 border-t-slate-400 border-x border-b border-stone-300 dark:border-slate-700'
                : 'min-h-[88px] sm:min-h-[108px] bg-gradient-to-b from-[#F5ECE7] to-[#E6D6CE] dark:from-[#171E2B] dark:to-[#10151F] border-t-4 border-t-[#A1785B] dark:border-t-slate-600 border-x border-b border-[#D6C1B5] dark:border-slate-800';

            const handleOpenProfileOrStory = () => {
              if (story.isAnonymous || !story.authorId) {
                onReadStory(story);
              } else {
                onOpenMemberWall(story.authorId);
              }
            };

            return (
              <div key={story.storyId} className={`${orderClass} flex flex-col items-center`}>
                {/* Profile standing at the top of the podium step */}
                <div className="flex flex-col items-center text-center px-1 pb-2.5 sm:pb-3 w-full">
                  <button
                    type="button"
                    onClick={handleOpenProfileOrStory}
                    aria-label={
                      story.isAnonymous
                        ? `Lire ${story.title} (Auteur anonyme)`
                        : `Voir le profil de ${authorLabel}`
                    }
                    className="group relative inline-flex flex-col items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B365D] dark:focus-visible:ring-sky-400 rounded-full"
                  >
                    {isChampion && (
                      <Crown
                        className="w-4 h-4 sm:w-5 sm:h-5 text-[#B5891B] dark:text-[#E5C158] mb-1 transition-transform group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    )}
                    <div className="relative">
                      <WorkPodiumAvatar
                        story={story}
                        profile={authorProf}
                        isChampion={isChampion}
                        ringClass={avatarRing}
                      />
                      <span
                        className={`absolute -bottom-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 flex items-center justify-center text-[10px] sm:text-[11px] font-display font-bold tabular-nums shadow-xs ${medalBadgeClass}`}
                        aria-hidden="true"
                      >
                        {rank}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenProfileOrStory}
                    className="mt-2 font-display font-medium text-xs sm:text-sm text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline truncate max-w-full px-1"
                  >
                    {authorLabel}
                  </button>
                </div>

                {/* Stepped Block */}
                <div
                  className={`w-full rounded-t-xl px-2 sm:px-3.5 py-3 sm:py-4 flex flex-col items-center justify-between text-center shadow-sm ${pedestalClass}`}
                >
                  <span
                    className={`font-display font-semibold tabular-nums leading-none ${
                      isChampion
                        ? isConfession
                          ? 'text-3xl sm:text-5xl text-[#9A3B29] dark:text-rose-300'
                          : 'text-3xl sm:text-5xl text-[#7A590C] dark:text-sky-300'
                        : isSecond
                          ? 'text-2xl sm:text-4xl text-stone-700 dark:text-slate-200'
                          : 'text-xl sm:text-3xl text-[#6E4D39] dark:text-slate-300'
                    }`}
                  >
                    {rank}
                  </span>

                  <div className="space-y-1.5 w-full mt-2">
                    <p className="text-[11px] sm:text-xs font-medium text-stone-700 dark:text-slate-200 tabular-nums">
                      {story.viewCount ?? 0} vue{(story.viewCount ?? 0) > 1 ? 's' : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => onReadStory(story)}
                      className={`w-full min-h-[30px] px-2 py-1 rounded-md bg-white/85 dark:bg-slate-900/80 border border-stone-300/80 dark:border-slate-700 text-[11px] font-medium hover:bg-white dark:hover:bg-slate-800 truncate transition-colors ${
                        isConfession
                          ? 'text-[#9A3B29] dark:text-rose-300'
                          : 'text-[#1B365D] dark:text-sky-300'
                      }`}
                      title={`Lire : ${story.title}`}
                    >
                      {story.title}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Detail Cards beneath the Podium */}
        <div
          className={
            podiumStories.length >= 3
              ? 'grid grid-cols-1 md:grid-cols-3 gap-3'
              : podiumStories.length === 2
                ? 'grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl mx-auto'
                : 'max-w-md mx-auto'
          }
        >
          {podiumStories.map((story, idx) => {
            const rank = idx + 1;
            const isChampion = rank === 1;
            return (
              <article
                key={`work-card-${story.storyId}`}
                className="rounded-xl bg-[#FAF8F4] dark:bg-slate-900/90 border border-stone-200/80 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    {mode === 'roman' && (
                      <NovelCoverArt
                        coverUrl={story.coverUrl}
                        title={story.title}
                        genre={story.novelGenre}
                        accentColor={getSalonDisplayInfo(story, customSalons).accentColor}
                        size="xs"
                        showFallbackWhenMissing={true}
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-stone-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${
                            isConfession
                              ? 'text-[#9A3B29] dark:text-rose-300'
                              : 'text-[#1B365D] dark:text-sky-300'
                          }`}
                        >
                          N°{rank}
                        </span>
                        <span aria-hidden="true">·</span>
                        {mode === 'roman' ? (
                          <span>
                            {getNovelGenreLabel(story)} · {story.chapterCount ?? 1} chap.
                          </span>
                        ) : (
                          <span>{story.readingMinutes} min</span>
                        )}
                        <MatureContentBadge
                          minAge={story.minAge}
                          isMature={story.isMature}
                          adultCharterBypass={story.adultCharterBypass}
                          preventionFlags={story.preventionFlags}
                          compact
                        />
                      </div>

                      <h3 className="font-display text-lg font-medium text-stone-900 dark:text-slate-100 leading-snug">
                        <button
                          type="button"
                          onClick={() => onReadStory(story)}
                          className={`text-left transition-colors ${
                            isConfession
                              ? 'hover:text-[#9A3B29] dark:hover:text-rose-300'
                              : 'hover:text-[#1B365D] dark:hover:text-sky-300'
                          }`}
                        >
                          {story.title}
                        </button>
                      </h3>
                    </div>
                  </div>

                  {getStoryCapsuleState(story, user?.uid).isLockedForViewer ? (
                    <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-2.5 py-1.5 text-[11px] text-[#1B365D] dark:text-sky-200 flex items-start gap-1.5">
                      {getStoryCapsuleState(story, user?.uid).isTimeLocked ? (
                        <Clock className="w-3 h-3 shrink-0 mt-0.5" />
                      ) : (
                        <KeyRound className="w-3 h-3 shrink-0 mt-0.5" />
                      )}
                      <span className="line-clamp-2 leading-snug">
                        {getStoryCapsuleState(story, user?.uid).teaserLabel}
                      </span>
                    </div>
                  ) : isAdult18Story(story) && story.authorId !== user?.uid ? (
                    <AdultCardPreventionNotice
                      minAge={story.minAge}
                      isMature={story.isMature}
                      adultCharterBypass={story.adultCharterBypass}
                      preventionFlags={story.preventionFlags}
                      matureReason={story.matureReason}
                      compact
                    />
                  ) : (
                    <p className="text-xs text-stone-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {story.excerpt}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-slate-400">
                    {story.isAnonymous ? (
                      <span className="inline-flex items-center gap-1">
                        <EyeOff className="w-3 h-3" />
                        <span>Auteur anonyme</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenMemberWall(story.authorId)}
                        className="inline-flex items-center gap-1.5 font-medium text-stone-700 dark:text-slate-300 hover:underline"
                      >
                        <WorkPodiumAvatar
                          story={story}
                          profile={profileMap.get(story.authorId)}
                          isChampion={false}
                          ringClass="border-stone-300 dark:border-slate-600"
                          size="inline"
                        />
                        <span>{profileMap.get(story.authorId)?.displayName || story.authorName}</span>
                      </button>
                    )}
                    <span aria-hidden="true">·</span>
                    {renderOriginLink(story)}
                    {mode === 'roman' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{SERIES_STATUS_LABELS[story.seriesStatus ?? 'en-cours']}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-stone-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 text-xs text-stone-600 dark:text-slate-400 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-stone-800 dark:text-slate-200">
                      <Eye className="w-3.5 h-3.5 text-stone-400" />
                      {story.viewCount ?? 0}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Heart className="w-3.5 h-3.5 text-stone-400" />
                      {story.resonanceCount}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5 text-stone-400" />
                      {story.echoCount}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleBookmark(story)}
                      aria-label="Enregistrer pour lire plus tard"
                      className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded border transition-colors ${
                        bookmarkedStoryIds.has(story.storyId)
                          ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                          : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-600 dark:text-slate-300 hover:border-stone-400'
                      }`}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${
                          bookmarkedStoryIds.has(story.storyId) ? 'fill-current' : ''
                        }`}
                      />
                    </button>

                    {isChampion && (
                      <button
                        type="button"
                        onClick={() => onOpenRepost(story)}
                        aria-label="Repartager"
                        className={`min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded border transition-colors ${
                          repostedStoryIds.has(story.storyId)
                            ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                            : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-600 dark:text-slate-300 hover:border-stone-400'
                        }`}
                      >
                        <Repeat2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {onShareStory && isStoryCompliantForPublicFeed(story) && (
                      <button
                        type="button"
                        onClick={() => onShareStory(story)}
                        aria-label={`Partager ${story.title}`}
                        title="Partager"
                        className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-600 dark:text-slate-300 hover:border-[#1B365D] hover:text-[#1B365D] dark:hover:text-sky-300 transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onReadStory(story)}
                      className={`min-h-[30px] px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                        isConfession
                          ? 'bg-[#9A3B29] dark:bg-rose-700 text-white hover:bg-[#7F2F20] dark:hover:bg-rose-600'
                          : 'bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600'
                      }`}
                    >
                      <span>Lire</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-12">
      {/* Editorial Header */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end pb-8 border-b border-stone-200 dark:border-slate-800">
        <div className="lg:col-span-7 space-y-3">
          <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400 flex items-center gap-2">
            <Award className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
            <span>Palmarès littéraire · Romans &amp; Confessions</span>
          </p>
          <h1
            className="font-display text-3xl sm:text-4xl font-medium text-stone-900 dark:text-slate-100 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Classement des romans &amp; confessions
          </h1>
          <p className="text-sm sm:text-base text-stone-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            Les romans et toutes les confessions (y compris anonymes) participent aux classements tout en respectant l’anonymat de chaque plume.
          </p>
        </div>

        <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col lg:items-end justify-between gap-4">
          <div className="grid grid-cols-3 gap-5 text-left lg:text-right">
            <div>
              <p className="font-display text-2xl font-medium text-[#1B365D] dark:text-sky-300 tabular-nums">
                {allPublicNovels.length}
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">Romans</p>
            </div>
            <div>
              <p className="font-display text-2xl font-medium text-[#9A3B29] dark:text-rose-300 tabular-nums">
                {allPublicConfessions.length}
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">Confessions</p>
            </div>
            <div>
              <p className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 tabular-nums">
                {totalAllViews}
              </p>
              <p className="text-xs text-stone-500 dark:text-slate-400">Lectures</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-end">
            {onWriteConfession && (
              <button
                type="button"
                onClick={() =>
                  onWriteConfession(
                    selectedConfessionTheme !== 'all' && selectedConfessionTheme !== 'pelemele'
                      ? selectedConfessionTheme
                      : undefined
                  )
                }
                className="min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-medium text-[#9A3B29] dark:text-rose-200 bg-[#FDF4F2] dark:bg-rose-950/40 border border-[#ECC9C1] dark:border-rose-800/70 rounded-md hover:border-[#9A3B29] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Feather className="w-4 h-4" />
                <span>Écrire une confession</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onWriteNovel(
                  selectedGenre !== 'all' && selectedGenre !== 'uncategorized'
                    ? selectedGenre
                    : undefined
                )
              }
              className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-4 h-4" />
              <span>Publier un roman</span>
            </button>
          </div>
        </div>
      </section>

      {/* Authors & Works Spotlight ("Podium des plumes & récits") */}
      <AuthorsSpotlight
        stories={stories}
        storiesLoaded={storiesLoaded}
        myStories={myStories}
        discoverableProfiles={resolvedProfiles}
        onReadStory={onReadStory}
        onOpenMemberWall={onOpenMemberWall}
        onWriteNovel={() =>
          onWriteNovel(
            selectedGenre !== 'all' && selectedGenre !== 'uncategorized'
              ? selectedGenre
              : undefined
          )
        }
        onShowNotice={onShowNotice}
      />

      {/* Separated Works Ranking: Romans à chapitres vs Confessions */}
      <section
        aria-label="Classement des romans et des confessions"
        className="space-y-6 pt-4 border-t border-stone-200 dark:border-slate-800"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
              Classement par catégorie d’œuvre
            </p>
            <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100">
              {workCategory === 'roman'
                ? 'Romans à chapitres · Les plus lus par genre'
                : 'Confessions · Les plus lues par salon'}
            </h2>
          </div>

          {/* Primary Category Switcher: Romans vs Confessions */}
          <div
            role="tablist"
            aria-label="Choisir la catégorie du classement"
            className="inline-flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-slate-800 rounded-lg border border-stone-200 dark:border-slate-700 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workCategory === 'roman'}
              onClick={() => setWorkCategory('roman')}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                workCategory === 'roman'
                  ? 'bg-[#1B365D] dark:bg-sky-700 text-white shadow-xs'
                  : 'text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-900/60'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Romans ({allPublicNovels.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workCategory === 'confession'}
              onClick={() => setWorkCategory('confession')}
              className={`min-h-[38px] px-4 py-1.5 rounded-md text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                workCategory === 'confession'
                  ? 'bg-[#9A3B29] dark:bg-rose-700 text-white shadow-xs'
                  : 'text-stone-700 dark:text-slate-300 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-900/60'
              }`}
            >
              <Feather className="w-4 h-4 shrink-0" />
              <span>Confessions ({allPublicConfessions.length})</span>
            </button>
          </div>
        </div>

        {/* ============================================================ */}
        {/* CATEGORY 1: ROMANS À CHAPITRES                               */}
        {/* ============================================================ */}
        {workCategory === 'roman' && (
          <div className="space-y-6">
            <div
              role="tablist"
              aria-label="Catégories de romans"
              className="flex items-center gap-2 overflow-x-auto pb-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedGenre === 'all'}
                onClick={() => setSelectedGenre('all')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  selectedGenre === 'all'
                    ? 'border-[#1B365D] dark:border-sky-600 bg-[#1B365D] dark:bg-sky-700 text-white'
                    : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 hover:border-stone-400'
                }`}
              >
                Tous les romans ({allPublicNovels.length})
              </button>
              {NOVEL_GENRES.map((genre) => {
                const count = novelsByGenre.get(genre)?.length ?? 0;
                const active = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedGenre(genre)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'border-[#1B365D] dark:border-sky-600 bg-[#1B365D] dark:bg-sky-700 text-white'
                        : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 hover:border-stone-400'
                    }`}
                  >
                    {NOVEL_GENRE_LABELS[genre]} ({count})
                  </button>
                );
              })}
              {uncategorizedNovels.length > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedGenre === 'uncategorized'}
                  onClick={() => setSelectedGenre('uncategorized')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    selectedGenre === 'uncategorized'
                      ? 'border-stone-800 dark:border-slate-600 bg-stone-800 dark:bg-slate-700 text-white'
                      : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:border-stone-400'
                  }`}
                >
                  Non classés ({uncategorizedNovels.length})
                </button>
              )}
            </div>

            {selectedGenre !== 'all' && selectedGenre !== 'uncategorized' && (
              <p className="text-xs text-stone-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-md px-3.5 py-2.5">
                <span className="font-semibold text-[#1B365D] dark:text-sky-300">
                  Rayon {NOVEL_GENRE_LABELS[selectedGenre]} :
                </span>{' '}
                {NOVEL_GENRE_DESCRIPTIONS[selectedGenre]}
              </p>
            )}

            {!storiesLoaded ? (
              <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-8 text-sm text-stone-500 dark:text-slate-400">
                Chargement des romans…
              </div>
            ) : activeGenreNovels.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-10 text-center space-y-4">
                <BookOpen className="w-8 h-8 text-[#1B365D]/70 dark:text-sky-300/70 mx-auto" />
                <div className="space-y-1.5">
                  <h3 className="font-display text-2xl text-stone-900 dark:text-slate-100">
                    {selectedGenre === 'all'
                      ? 'Aucun roman n’est encore paru'
                      : selectedGenre === 'uncategorized'
                        ? 'Aucun roman non classé'
                        : `Aucun roman dans le genre « ${NOVEL_GENRE_LABELS[selectedGenre]} »`}
                  </h3>
                  <p className="text-sm text-stone-600 dark:text-slate-400 max-w-md mx-auto">
                    Soyez la première plume à inaugurer cette catégorie avec un chapitre de deux pages ou plus.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onWriteNovel(
                      selectedGenre !== 'all' && selectedGenre !== 'uncategorized'
                        ? selectedGenre
                        : undefined
                    )
                  }
                  className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Écrire le premier roman</span>
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                {renderSteppedWorksPodium(
                  podiumNovels,
                  'roman',
                  `Podium · Top ${podiumNovels.length} des romans ${
                    selectedGenre === 'all'
                      ? '(tous genres)'
                      : selectedGenre === 'uncategorized'
                        ? '(non classés)'
                        : `(${NOVEL_GENRE_LABELS[selectedGenre]})`
                  }`
                )}

                {/* Ranked List #4+ for Novels */}
                {otherNovels.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg divide-y divide-stone-200 dark:divide-slate-800">
                    {otherNovels.map((novel, idx) => {
                      const rank = idx + 4;
                      const rankLabel = rank < 10 ? `0${rank}` : `${rank}`;
                      return (
                        <article
                          key={novel.storyId}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF8F4] dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            <span className="font-display text-xl font-medium text-stone-400 dark:text-slate-500 tabular-nums w-7 shrink-0 pt-1">
                              {rankLabel}
                            </span>
                            <NovelCoverArt
                              coverUrl={novel.coverUrl}
                              title={novel.title}
                              genre={novel.novelGenre}
                              accentColor={getSalonDisplayInfo(novel, customSalons).accentColor}
                              size="xs"
                              showFallbackWhenMissing={true}
                            />
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-slate-400">
                                <StoryFormatKicker story={novel} showDetails={true} />
                                <span aria-hidden="true">·</span>
                                {renderOriginLink(novel)}
                                <MatureContentBadge
                                  minAge={novel.minAge}
                                  isMature={novel.isMature}
                                  adultCharterBypass={novel.adultCharterBypass}
                                  preventionFlags={novel.preventionFlags}
                                  compact
                                />
                              </div>

                              <h3 className="font-display text-xl font-medium text-stone-900 dark:text-slate-100">
                                <button
                                  type="button"
                                  onClick={() => onReadStory(novel)}
                                  className="hover:text-[#1B365D] dark:hover:text-sky-300 text-left transition-colors"
                                >
                                  {novel.title}
                                </button>
                              </h3>

                              {getStoryCapsuleState(novel, user?.uid).isLockedForViewer ? (
                                <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-3 py-1.5 text-xs text-[#1B365D] dark:text-sky-200 flex items-start gap-2 max-w-2xl">
                                  {getStoryCapsuleState(novel, user?.uid).isTimeLocked ? (
                                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  ) : (
                                    <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  )}
                                  <span className="line-clamp-2 leading-relaxed">
                                    {getStoryCapsuleState(novel, user?.uid).teaserLabel}
                                  </span>
                                </div>
                              ) : isAdult18Story(novel) && novel.authorId !== user?.uid ? (
                                <AdultCardPreventionNotice
                                  minAge={novel.minAge}
                                  isMature={novel.isMature}
                                  adultCharterBypass={novel.adultCharterBypass}
                                  preventionFlags={novel.preventionFlags}
                                  matureReason={novel.matureReason}
                                  compact
                                  className="max-w-2xl"
                                />
                              ) : (
                                <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 line-clamp-2 max-w-2xl">
                                  {novel.excerpt}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-slate-400 pt-1">
                                {novel.isAnonymous ? (
                                  <span className="inline-flex items-center gap-1 text-stone-700 dark:text-slate-300 font-medium">
                                    <EyeOff className="w-3 h-3 text-stone-400" />
                                    <span>Auteur anonyme</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onOpenMemberWall(novel.authorId)}
                                    className="inline-flex items-center gap-1.5 text-stone-700 dark:text-slate-300 font-medium hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline"
                                  >
                                    <WorkPodiumAvatar
                                      story={novel}
                                      profile={profileMap.get(novel.authorId)}
                                      isChampion={false}
                                      ringClass="border-stone-300 dark:border-slate-600"
                                      size="inline"
                                    />
                                    <span>
                                      {profileMap.get(novel.authorId)?.displayName || novel.authorName}
                                    </span>
                                  </button>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums text-stone-700 dark:text-slate-300 font-medium">
                                  <Eye className="w-3 h-3 text-stone-400" />
                                  {novel.viewCount ?? 0} vue{(novel.viewCount ?? 0) > 1 ? 's' : ''}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Heart className="w-3 h-3 text-stone-400" />
                                  {novel.resonanceCount}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <MessageCircle className="w-3 h-3 text-stone-400" />
                                  {novel.echoCount}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(novel)}
                              aria-label="Enregistrer pour lire plus tard"
                              className={`min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded border transition-colors ${
                                bookmarkedStoryIds.has(novel.storyId)
                                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                                  : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-500 dark:text-slate-300 hover:border-stone-400'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  bookmarkedStoryIds.has(novel.storyId) ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                            {onShareStory && isStoryCompliantForPublicFeed(novel) && (
                              <button
                                type="button"
                                onClick={() => onShareStory(novel)}
                                aria-label={`Partager ${novel.title}`}
                                title="Partager ce roman"
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-500 dark:text-slate-300 hover:border-[#1B365D] hover:text-[#1B365D] dark:hover:text-sky-300 transition-colors"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onReadStory(novel)}
                              className="min-h-[34px] px-3 py-1 text-xs font-medium text-[#1B365D] dark:text-sky-200 border border-[#CBD6E6] dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/50 rounded hover:bg-[#E7EEF7] dark:hover:bg-sky-900/50 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span>Lire</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* CATEGORY 2: CONFESSIONS                                      */}
        {/* ============================================================ */}
        {workCategory === 'confession' && (
          <div className="space-y-6">
            <div
              role="tablist"
              aria-label="Catégories de confessions par salon"
              className="flex items-center gap-2 overflow-x-auto pb-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedConfessionTheme === 'all'}
                onClick={() => setSelectedConfessionTheme('all')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  selectedConfessionTheme === 'all'
                    ? 'border-[#9A3B29] dark:border-rose-600 bg-[#9A3B29] dark:bg-rose-700 text-white'
                    : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 hover:border-stone-400 dark:hover:border-slate-500'
                }`}
              >
                Toutes les confessions ({allPublicConfessions.length})
              </button>
              {STORY_THEMES.map((theme) => {
                const count = confessionsByTheme.get(theme.id)?.length ?? 0;
                const active = selectedConfessionTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedConfessionTheme(theme.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'border-[#9A3B29] dark:border-rose-600 bg-[#9A3B29] dark:bg-rose-700 text-white'
                        : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 hover:border-stone-400 dark:hover:border-slate-500'
                    }`}
                  >
                    {theme.shortSalonName} ({count})
                  </button>
                );
              })}
              {(confessionsByTheme.get('pelemele')?.length ?? 0) > 0 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedConfessionTheme === 'pelemele'}
                  onClick={() => setSelectedConfessionTheme('pelemele')}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    selectedConfessionTheme === 'pelemele'
                      ? 'border-[#9A3B29] dark:border-rose-600 bg-[#9A3B29] dark:bg-rose-700 text-white'
                      : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 hover:border-stone-400 dark:hover:border-slate-500'
                  }`}
                >
                  Hors salon · Pêle-mêle ({confessionsByTheme.get('pelemele')?.length ?? 0})
                </button>
              )}
            </div>

            {!storiesLoaded ? (
              <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-8 text-sm text-stone-500 dark:text-slate-400">
                Chargement des confessions…
              </div>
            ) : activeConfessions.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-10 text-center space-y-4">
                <Feather className="w-8 h-8 text-[#9A3B29]/70 dark:text-rose-400/80 mx-auto" />
                <div className="space-y-1.5">
                  <h3 className="font-display text-2xl text-stone-900 dark:text-slate-100">
                    {selectedConfessionTheme === 'all'
                      ? 'Aucune confession n’est encore parue'
                      : selectedConfessionTheme === 'pelemele'
                        ? 'Aucune confession hors salon pour le moment'
                        : `Aucune confession dans « ${THEME_MAP[selectedConfessionTheme].salonName} »`}
                  </h3>
                  <p className="text-sm text-stone-600 dark:text-slate-400 max-w-md mx-auto">
                    Déposez une confession personnelle (signée ou anonyme) pour ouvrir le classement de cette pièce.
                  </p>
                </div>
                {onWriteConfession && (
                  <button
                    type="button"
                    onClick={() =>
                      onWriteConfession(
                        selectedConfessionTheme !== 'all' && selectedConfessionTheme !== 'pelemele'
                          ? selectedConfessionTheme
                          : undefined
                      )
                    }
                    className="min-h-[40px] px-4 py-2 text-sm font-medium text-white bg-[#9A3B29] dark:bg-rose-700 rounded-md hover:bg-[#7F2F20] dark:hover:bg-rose-600 inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Feather className="w-4 h-4" />
                    <span>Écrire la première confession</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-8">
                {renderSteppedWorksPodium(
                  podiumConfessions,
                  'confession',
                  `Podium · Top ${podiumConfessions.length} des confessions ${
                    selectedConfessionTheme === 'all'
                      ? '(tous salons)'
                      : selectedConfessionTheme === 'pelemele'
                        ? '(hors salon)'
                        : `(${THEME_MAP[selectedConfessionTheme].shortSalonName})`
                  }`
                )}

                {/* Ranked List #4+ for Confessions */}
                {otherConfessions.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg divide-y divide-stone-200 dark:divide-slate-800">
                    {otherConfessions.map((conf, idx) => {
                      const rank = idx + 4;
                      const rankLabel = rank < 10 ? `0${rank}` : `${rank}`;
                      return (
                        <article
                          key={conf.storyId}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAF8F4] dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            <span className="font-display text-xl font-medium text-stone-400 dark:text-slate-500 tabular-nums w-7 shrink-0 pt-1">
                              {rankLabel}
                            </span>
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-slate-400">
                                <StoryFormatKicker story={conf} showDetails={false} />
                                <span aria-hidden="true">·</span>
                                {renderOriginLink(conf)}
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{conf.readingMinutes} min</span>
                                <MatureContentBadge
                                  minAge={conf.minAge}
                                  isMature={conf.isMature}
                                  adultCharterBypass={conf.adultCharterBypass}
                                  preventionFlags={conf.preventionFlags}
                                  compact
                                />
                              </div>

                              <h3 className="font-display text-xl font-medium text-stone-900 dark:text-slate-100">
                                <button
                                  type="button"
                                  onClick={() => onReadStory(conf)}
                                  className="hover:text-[#9A3B29] dark:hover:text-rose-300 text-left transition-colors"
                                >
                                  {conf.title}
                                </button>
                              </h3>

                              {getStoryCapsuleState(conf, user?.uid).isLockedForViewer ? (
                                <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-3 py-1.5 text-xs text-[#1B365D] dark:text-sky-200 flex items-start gap-2 max-w-2xl">
                                  {getStoryCapsuleState(conf, user?.uid).isTimeLocked ? (
                                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  ) : (
                                    <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  )}
                                  <span className="line-clamp-2 leading-relaxed">
                                    {getStoryCapsuleState(conf, user?.uid).teaserLabel}
                                  </span>
                                </div>
                              ) : isAdult18Story(conf) && conf.authorId !== user?.uid ? (
                                <AdultCardPreventionNotice
                                  minAge={conf.minAge}
                                  isMature={conf.isMature}
                                  adultCharterBypass={conf.adultCharterBypass}
                                  preventionFlags={conf.preventionFlags}
                                  matureReason={conf.matureReason}
                                  compact
                                  className="max-w-2xl"
                                />
                              ) : (
                                <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 line-clamp-2 max-w-2xl">
                                  {conf.excerpt}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-slate-400 pt-1">
                                {conf.isAnonymous ? (
                                  <span className="inline-flex items-center gap-1 text-stone-700 dark:text-slate-300 font-medium">
                                    <EyeOff className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                                    <span>Auteur anonyme</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onOpenMemberWall(conf.authorId)}
                                    className="inline-flex items-center gap-1.5 text-stone-700 dark:text-slate-300 font-medium hover:text-[#9A3B29] dark:hover:text-rose-300 hover:underline"
                                  >
                                    <WorkPodiumAvatar
                                      story={conf}
                                      profile={profileMap.get(conf.authorId)}
                                      isChampion={false}
                                      ringClass="border-stone-300 dark:border-slate-600"
                                      size="inline"
                                    />
                                    <span>
                                      {profileMap.get(conf.authorId)?.displayName || conf.authorName}
                                    </span>
                                  </button>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums text-stone-700 dark:text-slate-300 font-medium">
                                  <Eye className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                                  {conf.viewCount ?? 0} vue{(conf.viewCount ?? 0) > 1 ? 's' : ''}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Heart className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                                  {conf.resonanceCount}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <MessageCircle className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                                  {conf.echoCount}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(conf)}
                              aria-label="Enregistrer pour lire plus tard"
                              className={`min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded border transition-colors ${
                                bookmarkedStoryIds.has(conf.storyId)
                                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                                  : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-500 dark:text-slate-300 hover:border-stone-400'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  bookmarkedStoryIds.has(conf.storyId) ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                            {onShareStory && isStoryCompliantForPublicFeed(conf) && (
                              <button
                                type="button"
                                onClick={() => onShareStory(conf)}
                                aria-label={`Partager ${conf.title}`}
                                title="Partager cette confession"
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-500 dark:text-slate-300 hover:border-[#9A3B29] hover:text-[#9A3B29] dark:hover:text-rose-300 transition-colors"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onReadStory(conf)}
                              className="min-h-[34px] px-3 py-1 text-xs font-medium text-[#9A3B29] dark:text-rose-200 border border-[#ECC9C1] dark:border-rose-800 bg-[#FDF4F2] dark:bg-rose-950/50 rounded hover:bg-[#FAE7E3] dark:hover:bg-rose-900/50 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span>Lire</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Per-Genre Panorama (when viewing Romans -> Tous les romans) */}
      {workCategory === 'roman' && selectedGenre === 'all' && storiesLoaded && (
        <section
          aria-label="Meilleur roman dans chaque catégorie"
          className="space-y-6 pt-4 border-t border-stone-200 dark:border-slate-800"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
                Panorama des genres de romans
              </p>
              <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 mt-1">
                En tête dans chaque catégorie de roman
              </h2>
            </div>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Cliquez sur un genre pour afficher son classement complet
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {NOVEL_GENRES.map((genre) => {
              const genreList = novelsByGenre.get(genre) ?? [];
              const champion = genreList[0] ?? null;

              return (
                <div
                  key={genre}
                  className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSelectedGenre(genre)}
                        className="font-display text-lg font-medium text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline text-left"
                      >
                        {NOVEL_GENRE_LABELS[genre]}
                      </button>
                      <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                        {genreList.length} roman{genreList.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    {champion ? (
                      <div className="flex items-start gap-3.5">
                        <NovelCoverArt
                          coverUrl={champion.coverUrl}
                          title={champion.title}
                          genre={champion.novelGenre}
                          accentColor={getSalonDisplayInfo(champion, customSalons).accentColor}
                          size="sm"
                          showFallbackWhenMissing={true}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-[11px] uppercase tracking-wider text-[#1B365D] dark:text-sky-300 font-medium">
                            N° 1 · Roman
                          </p>
                          <button
                            type="button"
                            onClick={() => onReadStory(champion)}
                            className="font-display text-lg font-medium text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 text-left leading-snug line-clamp-2 block"
                          >
                            {champion.title}
                          </button>
                          <p className="text-xs text-stone-600 dark:text-slate-400">
                            {champion.isAnonymous ? (
                              <span className="inline-flex items-center gap-1">
                                <EyeOff className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                                <span>Auteur anonyme</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenMemberWall(champion.authorId)}
                                className="inline-flex items-center gap-1.5 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline"
                              >
                                <WorkPodiumAvatar
                                  story={champion}
                                  profile={profileMap.get(champion.authorId)}
                                  isChampion={false}
                                  ringClass="border-stone-300 dark:border-slate-600"
                                  size="inline"
                                />
                                <span>
                                  {profileMap.get(champion.authorId)?.displayName ||
                                    champion.authorName}
                                </span>
                              </button>
                            )}
                          </p>
                          <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                            {champion.viewCount ?? 0} vue
                            {(champion.viewCount ?? 0) > 1 ? 's' : ''} · {champion.chapterCount ?? 1}{' '}
                            chap.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="py-4 text-xs text-stone-500 dark:text-slate-400 space-y-2">
                        <p>Aucun roman n’occupe encore ce rayon.</p>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    {champion ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedGenre(genre)}
                          className="text-xs font-medium text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100"
                        >
                          Voir les {genreList.length}
                        </button>
                        <button
                          type="button"
                          onClick={() => onReadStory(champion)}
                          className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Lire le n° 1</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onWriteNovel(genre)}
                        className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Écrire le premier en {NOVEL_GENRE_LABELS[genre].toLowerCase()}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Per-Salon Panorama (when viewing Confessions -> Toutes les confessions) */}
      {workCategory === 'confession' && selectedConfessionTheme === 'all' && storiesLoaded && (
        <section
          aria-label="Meilleure confession par salon"
          className="space-y-6 pt-4 border-t border-stone-200 dark:border-slate-800"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
                Panorama des confessions par salon
              </p>
              <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 mt-1">
                En tête dans chaque salon de confession
              </h2>
            </div>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Cliquez sur un salon pour afficher son classement complet de confessions
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {STORY_THEMES.map((theme) => {
              const themeList = confessionsByTheme.get(theme.id) ?? [];
              const champion = themeList[0] ?? null;

              return (
                <div
                  key={theme.id}
                  className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-stone-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setSelectedConfessionTheme(theme.id)}
                        className="font-display text-lg font-medium text-stone-900 dark:text-slate-100 hover:text-[#9A3B29] dark:hover:text-rose-300 hover:underline text-left"
                      >
                        {theme.shortSalonName}
                      </button>
                      <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                        {themeList.length} confession{themeList.length > 1 ? 's' : ''}
                      </span>
                    </div>

                    {champion ? (
                      <div className="space-y-1.5">
                        <p className="text-[11px] uppercase tracking-wider text-[#9A3B29] dark:text-rose-300 font-medium">
                          N° 1 · Confession
                        </p>
                        <button
                          type="button"
                          onClick={() => onReadStory(champion)}
                          className="font-display text-lg font-medium text-stone-900 dark:text-slate-100 hover:text-[#9A3B29] dark:hover:text-rose-300 text-left leading-snug line-clamp-2 block"
                        >
                          {champion.title}
                        </button>
                        {getStoryCapsuleState(champion, user?.uid).isLockedForViewer ? (
                          <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-2.5 py-1.5 text-[11px] text-[#1B365D] dark:text-sky-200 flex items-start gap-1.5">
                            {getStoryCapsuleState(champion, user?.uid).isTimeLocked ? (
                              <Clock className="w-3 h-3 shrink-0 mt-0.5" />
                            ) : (
                              <KeyRound className="w-3 h-3 shrink-0 mt-0.5" />
                            )}
                            <span className="line-clamp-2 leading-snug">
                              {getStoryCapsuleState(champion, user?.uid).teaserLabel}
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs text-stone-600 dark:text-slate-400 line-clamp-2">
                            {champion.excerpt}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 dark:text-slate-400 tabular-nums pt-0.5">
                          {champion.isAnonymous ? (
                            <span className="inline-flex items-center gap-1">
                              <EyeOff className="w-3 h-3 text-stone-400 dark:text-slate-500" />
                              <span>Auteur anonyme</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenMemberWall(champion.authorId)}
                              className="inline-flex items-center gap-1.5 hover:text-[#9A3B29] dark:hover:text-rose-300 hover:underline"
                            >
                              <WorkPodiumAvatar
                                story={champion}
                                profile={profileMap.get(champion.authorId)}
                                isChampion={false}
                                ringClass="border-stone-300 dark:border-slate-600"
                                size="inline"
                              />
                              <span>
                                {profileMap.get(champion.authorId)?.displayName ||
                                  champion.authorName}
                              </span>
                            </button>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>
                            {champion.viewCount ?? 0} vue
                            {(champion.viewCount ?? 0) > 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="py-4 text-xs text-stone-500 dark:text-slate-400">
                        Aucune confession dans ce salon pour l’instant.
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    {champion ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedConfessionTheme(theme.id)}
                          className="text-xs font-medium text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100"
                        >
                          Voir les {themeList.length}
                        </button>
                        <button
                          type="button"
                          onClick={() => onReadStory(champion)}
                          className="text-xs font-medium text-[#9A3B29] dark:text-rose-300 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Lire le n° 1</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </>
                    ) : onWriteConfession ? (
                      <button
                        type="button"
                        onClick={() => onWriteConfession(theme.id)}
                        className="text-xs font-medium text-[#9A3B29] dark:text-rose-300 hover:underline inline-flex items-center gap-1"
                      >
                        <Feather className="w-3 h-3" />
                        <span>Écrire dans {theme.shortSalonName}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onEnterSalon(theme.id)}
                        className="text-xs font-medium text-[#9A3B29] dark:text-rose-300 hover:underline inline-flex items-center gap-1"
                      >
                        <span>Visiter le salon</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
