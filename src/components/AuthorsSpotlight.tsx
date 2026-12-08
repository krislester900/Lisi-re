import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Crown,
  EyeOff,
  Feather,
  Heart,
  Star,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  formatFriendlyFirestoreError,
  setStoriesAnonymityBatch,
  setStoryAnonymity,
  toggleFavoriteAuthor,
} from '../lib/storyService';
import {
  formatFrenchDate,
  NOVEL_GENRE_LABELS,
  STORY_FORMAT_LABELS,
  THEME_MAP,
} from '../lib/themes';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import { PublicProfile, Story } from '../types/story';
import { LisiereSelect } from './LisiereSelect';
import { NovelCoverArt } from './NovelCoverArt';

export type AuthorSpotlightCriteria = 'most-read' | 'best-rated' | 'combined';
export type SpotlightPeriod = 'week' | 'month' | 'all';
export type SpotlightFormatFilter = 'all' | 'roman' | 'confession';

const PERIOD_OPTIONS: ReadonlyArray<{
  id: SpotlightPeriod;
  label: string;
  caption: string;
  days: number | null;
}> = [
  { id: 'week', label: 'Semaine', caption: 'Activité des 7 derniers jours', days: 7 },
  { id: 'month', label: 'Mois', caption: 'Activité des 30 derniers jours', days: 30 },
  { id: 'all', label: 'Tout le temps', caption: 'Depuis l’ouverture de Lisière', days: null },
];

interface AuthorsSpotlightProps {
  stories: Story[];
  storiesLoaded: boolean;
  myStories: Story[];
  discoverableProfiles: PublicProfile[];
  onReadStory: (story: Story) => void;
  onOpenMemberWall: (userId: string) => void;
  onWriteNovel: () => void;
  onShowNotice?: (message: string) => void;
}

interface SpotlightAuthorEntry {
  entryKey: string;
  authorId: string;
  authorName: string;
  isAnonymous: boolean;
  avatarUrl?: string;
  bio?: string;
  novelViews: number;
  totalViews: number;
  totalResonances: number;
  averageResonance: number;
  totalEchoes: number;
  novelCount: number;
  confessionCount: number;
  storyCount: number;
  combinedScore: number;
  topReadStory: Story;
  topRatedStory: Story;
}

function SpotlightAvatar({
  name,
  avatarUrl,
  isAnonymous = false,
  size = 'md',
  ringClass = 'border-stone-200 dark:border-slate-700',
}: {
  name: string;
  avatarUrl?: string;
  isAnonymous?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  ringClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeAvatarUrl = isAnonymous ? null : sanitizeMediaUrl(avatarUrl);
  const initial = (name.trim()[0] || 'A').toUpperCase();
  const sizeClass =
    size === 'xl'
      ? 'w-16 h-16 sm:w-20 sm:h-20 text-xl sm:text-2xl'
      : size === 'lg'
        ? 'w-12 h-12 sm:w-16 sm:h-16 text-base sm:text-lg'
        : size === 'md'
          ? 'w-10 h-10 text-sm'
          : 'w-8 h-8 text-xs';

  if (isAnonymous) {
    return (
      <div
        className={`${sizeClass} rounded-full border-2 ${ringClass} bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-sky-300 flex items-center justify-center shrink-0 shadow-sm`}
        aria-hidden="true"
      >
        <EyeOff className={size === 'xl' ? 'w-6 h-6 sm:w-7 sm:h-7' : size === 'lg' ? 'w-5 h-5' : 'w-4 h-4'} />
      </div>
    );
  }

  if (safeAvatarUrl && !failed) {
    return (
      <div
        className={`${sizeClass} rounded-full overflow-hidden border-2 ${ringClass} bg-stone-100 dark:bg-slate-800 shrink-0 shadow-sm`}
      >
        <img
          src={safeAvatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full border-2 ${ringClass} bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300 font-display font-medium flex items-center justify-center shrink-0 shadow-sm`}
      aria-hidden="true"
    >
      {initial}
    </div>
  );
}

export function AuthorsSpotlight({
  stories,
  storiesLoaded,
  myStories,
  discoverableProfiles,
  onReadStory,
  onOpenMemberWall,
  onWriteNovel,
  onShowNotice,
}: AuthorsSpotlightProps) {
  const { user, profile, favoriteAuthors, signInWithGoogle } = useAuth();
  const [criteria, setCriteria] = useState<AuthorSpotlightCriteria>('most-read');
  const [period, setPeriod] = useState<SpotlightPeriod>('all');
  const [formatFilter, setFormatFilter] = useState<SpotlightFormatFilter>('all');
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [identityBusyId, setIdentityBusyId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmBatchTarget, setConfirmBatchTarget] = useState<'anonymous' | 'real' | null>(null);
  const [showPerStoryDrawer, setShowPerStoryDrawer] = useState(false);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    for (const prof of discoverableProfiles) {
      map.set(prof.userId, prof);
    }
    return map;
  }, [discoverableProfiles]);

  const favoriteAuthorIds = useMemo(
    () => new Set(favoriteAuthors.map((a) => a.authorId)),
    [favoriteAuthors]
  );

  const myPublicStories = useMemo(
    () =>
      myStories.filter(
        (s) => s.visibility === 'public' && s.customSalonVisibility !== 'private'
      ),
    [myStories]
  );

  const mySignedPublicStories = useMemo(
    () => myPublicStories.filter((s) => !s.isAnonymous),
    [myPublicStories]
  );

  const myAnonymousPublicStories = useMemo(
    () => myPublicStories.filter((s) => Boolean(s.isAnonymous)),
    [myPublicStories]
  );

  const realDisplayName =
    profile?.displayName?.trim() || user?.displayName?.trim() || 'Auteur';

  const currentAuthorMode: 'real' | 'anonymous' | 'mixed' | 'none' = useMemo(() => {
    if (myPublicStories.length === 0) return 'none';
    if (myAnonymousPublicStories.length === 0) return 'real';
    if (mySignedPublicStories.length === 0) return 'anonymous';
    return 'mixed';
  }, [myPublicStories.length, myAnonymousPublicStories.length, mySignedPublicStories.length]);

  const activePeriodMeta = useMemo(
    () => PERIOD_OPTIONS.find((p) => p.id === period) ?? PERIOD_OPTIONS[2],
    [period]
  );

  // Include both signed works AND anonymous confessions/writings filtered by period & category
  const periodStories = useMemo(() => {
    const matchingFormat = stories.filter((story) => {
      const fmt = story.storyFormat === 'roman' ? 'roman' : 'confession';
      if (formatFilter !== 'all' && fmt !== formatFilter) return false;
      return true;
    });
    if (activePeriodMeta.days === null) return matchingFormat;
    const cutoffMs = Date.now() - activePeriodMeta.days * 86_400_000;
    return matchingFormat.filter((story) => {
      const activityMs =
        story.updatedAt?.toMillis() ?? story.createdAt?.toMillis() ?? Date.now();
      return activityMs >= cutoffMs;
    });
  }, [stories, activePeriodMeta.days, formatFilter]);

  // Aggregate signed works per author AND keep each anonymous story as an isolated confidential entry
  const rankedAuthors = useMemo<SpotlightAuthorEntry[]>(() => {
    const byKey = new Map<
      string,
      {
        entryKey: string;
        authorId: string;
        authorName: string;
        isAnonymous: boolean;
        novelViews: number;
        totalViews: number;
        totalResonances: number;
        totalEchoes: number;
        novelCount: number;
        confessionCount: number;
        storyCount: number;
        stories: Story[];
      }
    >();

    for (const story of periodStories) {
      const views = story.viewCount ?? 0;
      const resonances = story.resonanceCount ?? 0;
      const echoes = story.echoCount ?? 0;
      const isNovel = story.storyFormat === 'roman';
      const isAnon = Boolean(story.isAnonymous) || !story.authorId;
      const entryKey = isAnon ? `anon:${story.storyId}` : story.authorId;

      const existing = byKey.get(entryKey);
      if (existing) {
        existing.totalViews += views;
        existing.totalResonances += resonances;
        existing.totalEchoes += echoes;
        existing.storyCount += 1;
        if (isNovel) {
          existing.novelCount += 1;
          existing.novelViews += views;
        } else {
          existing.confessionCount += 1;
        }
        existing.stories.push(story);
      } else {
        byKey.set(entryKey, {
          entryKey,
          authorId: isAnon ? '' : story.authorId,
          authorName: isAnon ? 'Auteur anonyme' : story.authorName || 'Auteur',
          isAnonymous: isAnon,
          novelViews: isNovel ? views : 0,
          totalViews: views,
          totalResonances: resonances,
          totalEchoes: echoes,
          novelCount: isNovel ? 1 : 0,
          confessionCount: isNovel ? 0 : 1,
          storyCount: 1,
          stories: [story],
        });
      }
    }

    const entries: SpotlightAuthorEntry[] = [];
    for (const item of byKey.values()) {
      const prof = item.isAnonymous ? undefined : profileMap.get(item.authorId);
      const byRead = item.stories
        .slice()
        .sort(
          (a, b) =>
            (b.viewCount ?? 0) - (a.viewCount ?? 0) ||
            (b.resonanceCount ?? 0) - (a.resonanceCount ?? 0)
        );
      const byRated = item.stories
        .slice()
        .sort(
          (a, b) =>
            (b.resonanceCount ?? 0) - (a.resonanceCount ?? 0) ||
            (b.viewCount ?? 0) - (a.viewCount ?? 0)
        );
      const averageResonance = item.totalResonances / item.storyCount;

      entries.push({
        entryKey: item.entryKey,
        authorId: item.authorId,
        authorName: item.isAnonymous ? 'Auteur anonyme' : prof?.displayName || item.authorName,
        isAnonymous: item.isAnonymous,
        avatarUrl: prof?.avatarUrl,
        bio: item.isAnonymous
          ? undefined
          : prof?.bio ||
            (prof?.favoriteNovel ? `Roman marquant : ${prof.favoriteNovel}` : undefined),
        novelViews: item.novelViews,
        totalViews: item.totalViews,
        totalResonances: item.totalResonances,
        averageResonance,
        totalEchoes: item.totalEchoes,
        novelCount: item.novelCount,
        confessionCount: item.confessionCount,
        storyCount: item.storyCount,
        combinedScore: item.totalViews + item.totalResonances * 3,
        topReadStory: byRead[0],
        topRatedStory: byRated[0],
      });
    }

    entries.sort((a, b) => {
      if (criteria === 'best-rated') {
        const resDiff = b.totalResonances - a.totalResonances;
        if (resDiff !== 0) return resDiff;
        const avgDiff = b.averageResonance - a.averageResonance;
        if (Math.abs(avgDiff) > 0.001) return avgDiff;
        return b.totalViews - a.totalViews;
      }
      if (criteria === 'combined') {
        const scoreDiff = b.combinedScore - a.combinedScore;
        if (scoreDiff !== 0) return scoreDiff;
        return b.totalViews - a.totalViews;
      }
      const viewDiff = b.totalViews - a.totalViews;
      if (viewDiff !== 0) return viewDiff;
      const novelViewDiff = b.novelViews - a.novelViews;
      if (novelViewDiff !== 0) return novelViewDiff;
      return b.totalResonances - a.totalResonances;
    });

    return entries;
  }, [periodStories, profileMap, criteria]);

  const podiumAuthors = rankedAuthors.slice(0, 3);
  const remainingAuthors = rankedAuthors.slice(3, 10);

  const handleToggleFollowAuthor = async (authorId: string, authorName: string) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (!authorId || user.uid === authorId || busyFollowId) return;
    setBusyFollowId(authorId);
    try {
      const added = await toggleFavoriteAuthor(user.uid, authorId, authorName);
      onShowNotice?.(
        added
          ? `${authorName} ajouté à vos auteurs suivis (« Pour vous »).`
          : `${authorName} retiré de vos auteurs suivis.`
      );
    } catch {
      onShowNotice?.('Impossible de mettre à jour votre suivi pour le moment.');
    } finally {
      setBusyFollowId(null);
    }
  };

  const handleSwitchAllMode = async (targetAnonymous: boolean) => {
    setIdentityError(null);
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (myPublicStories.length === 0) return;

    const targetList = targetAnonymous ? mySignedPublicStories : myAnonymousPublicStories;
    if (targetList.length === 0) return;

    const batchKey = targetAnonymous ? 'anonymous' : 'real';
    if (targetList.length > 1 && confirmBatchTarget !== batchKey) {
      setConfirmBatchTarget(batchKey);
      return;
    }

    setBatchBusy(true);
    try {
      const updatedName = await setStoriesAnonymityBatch(
        targetList.map((s) => s.storyId),
        targetAnonymous,
        realDisplayName
      );
      setConfirmBatchTarget(null);
      onShowNotice?.(
        targetAnonymous
          ? `${targetList.length} récit${targetList.length > 1 ? 's' : ''} basculé${targetList.length > 1 ? 's' : ''} en anonymat (« Auteur anonyme »).`
          : `${targetList.length} récit${targetList.length > 1 ? 's' : ''} désormais publié${targetList.length > 1 ? 's' : ''} sous votre identité réelle (${updatedName}).`
      );
    } catch (err) {
      setIdentityError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de basculer la signature de vos récits pour le moment.'
        )
      );
    } finally {
      setBatchBusy(false);
    }
  };

  const handleToggleSingleStoryAnonymity = async (story: Story) => {
    if (!user || identityBusyId) return;
    setIdentityError(null);
    setIdentityBusyId(story.storyId);
    const nextAnonymous = !Boolean(story.isAnonymous);
    try {
      const updatedName = await setStoryAnonymity(
        story.storyId,
        nextAnonymous,
        realDisplayName
      );
      onShowNotice?.(
        nextAnonymous
          ? `« ${story.title} » est désormais affiché en anonyme.`
          : `« ${story.title} » est désormais signé de votre identité réelle (${updatedName}).`
      );
    } catch (err) {
      setIdentityError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de modifier le mode de signature de ce texte.'
        )
      );
    } finally {
      setIdentityBusyId(null);
    }
  };

  // Visual 2 | 1 | 3 stepped podium columns matching the sketch with profiles perched at the top
  const renderPodiumColumn = (entry: SpotlightAuthorEntry, rank: 1 | 2 | 3) => {
    const featuredStory =
      criteria === 'best-rated' ? entry.topRatedStory : entry.topReadStory;
    const isChampion = rank === 1;
    const isSecond = rank === 2;

    const orderClass =
      podiumAuthors.length >= 3
        ? isChampion
          ? 'order-2'
          : isSecond
            ? 'order-1'
            : 'order-3'
        : podiumAuthors.length === 2
          ? isChampion
            ? 'order-2'
            : 'order-1'
          : 'order-1';

    const avatarRing = isChampion
      ? 'border-[#D4AF37] dark:border-[#E5C158]'
      : isSecond
        ? 'border-slate-400 dark:border-slate-400'
        : 'border-[#8D6E63] dark:border-slate-500';

    const medalBadgeClass = isChampion
      ? 'bg-[#D4AF37] text-stone-950 border-[#FBF9F5] dark:border-[#141A24]'
      : isSecond
        ? 'bg-slate-300 dark:bg-slate-600 text-stone-900 dark:text-white border-[#FBF9F5] dark:border-[#141A24]'
        : 'bg-[#A1785B] dark:bg-slate-700 text-white border-[#FBF9F5] dark:border-[#141A24]';

    const pedestalClass = isChampion
      ? 'min-h-[148px] sm:min-h-[184px] bg-gradient-to-b from-[#FAF3DC] to-[#EDE0B5] dark:from-[#1D2B44] dark:to-[#131C2D] border-t-4 border-t-[#D4AF37] dark:border-t-sky-400 border-x border-b border-[#D8C58A] dark:border-slate-700 text-stone-900 dark:text-slate-100'
      : isSecond
        ? 'min-h-[116px] sm:min-h-[144px] bg-gradient-to-b from-stone-100 to-stone-200/90 dark:from-[#1A2231] dark:to-[#121824] border-t-4 border-t-slate-400 dark:border-t-slate-400 border-x border-b border-stone-300 dark:border-slate-700 text-stone-900 dark:text-slate-100'
        : 'min-h-[92px] sm:min-h-[112px] bg-gradient-to-b from-[#F5ECE7] to-[#E6D6CE] dark:from-[#171E2B] dark:to-[#10151F] border-t-4 border-t-[#A1785B] dark:border-t-slate-600 border-x border-b border-[#D6C1B5] dark:border-slate-800 text-stone-900 dark:text-slate-100';

    const handleOpenEntry = () => {
      if (entry.isAnonymous || !entry.authorId) {
        onReadStory(featuredStory);
      } else {
        onOpenMemberWall(entry.authorId);
      }
    };

    return (
      <div key={entry.entryKey} className={`${orderClass} flex flex-col items-center`}>
        {/* Profile perched right above the podium step (replacing the stick figure in the sketch) */}
        <div className="flex flex-col items-center text-center px-1 pb-2.5 sm:pb-3 w-full">
          <button
            type="button"
            onClick={handleOpenEntry}
            aria-label={
              entry.isAnonymous
                ? `Lire la confession anonyme classée n°${rank} : ${featuredStory.title}`
                : `Ouvrir le profil de ${entry.authorName}`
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
              <SpotlightAvatar
                name={entry.authorName}
                avatarUrl={entry.avatarUrl}
                isAnonymous={entry.isAnonymous}
                size={isChampion ? 'xl' : 'lg'}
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
            onClick={handleOpenEntry}
            className="mt-2 font-display font-medium text-xs sm:text-sm md:text-base text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline truncate max-w-full px-1"
          >
            {entry.authorName}
          </button>
          <p className="text-[10px] sm:text-[11px] text-stone-500 dark:text-slate-400 truncate max-w-full">
            {entry.isAnonymous
              ? featuredStory.storyFormat === 'roman'
                ? 'Roman anonyme'
                : 'Confession anonyme'
              : [
                  entry.novelCount > 0
                    ? `${entry.novelCount} roman${entry.novelCount > 1 ? 's' : ''}`
                    : null,
                  entry.confessionCount > 0
                    ? `${entry.confessionCount} conf.`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
        </div>

        {/* Stepped Podium Block (2 | 1 | 3) */}
        <div
          className={`w-full rounded-t-xl px-2 sm:px-4 py-3 sm:py-4 flex flex-col items-center justify-between text-center shadow-sm ${pedestalClass}`}
        >
          <span
            className={`font-display font-semibold tabular-nums leading-none ${
              isChampion
                ? 'text-3xl sm:text-5xl text-[#7A590C] dark:text-sky-300'
                : isSecond
                  ? 'text-2xl sm:text-4xl text-stone-700 dark:text-slate-200'
                  : 'text-xl sm:text-3xl text-[#6E4D39] dark:text-slate-300'
            }`}
          >
            {rank}
          </span>

          <div className="space-y-1.5 w-full mt-2">
            <p className="text-[11px] sm:text-xs font-medium text-stone-700 dark:text-slate-200 tabular-nums leading-tight">
              {entry.totalViews} vue{entry.totalViews > 1 ? 's' : ''}
              <span className="hidden sm:inline"> · {entry.totalResonances} rés.</span>
            </p>
            <button
              type="button"
              onClick={() => onReadStory(featuredStory)}
              className="w-full min-h-[30px] px-2 py-1 rounded-md bg-white/85 dark:bg-slate-900/80 border border-stone-300/80 dark:border-slate-700 text-[11px] font-medium text-[#1B365D] dark:text-sky-300 hover:bg-white dark:hover:bg-slate-800 truncate transition-colors"
              title={`Lire : ${featuredStory.title}`}
            >
              {featuredStory.title}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Auteurs en lumière" className="space-y-6">
      {/* Component Header + Criteria Tabs + Period Selector */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
              Palmarès des plumes · {activePeriodMeta.caption}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-stone-900 dark:text-slate-100 mt-1">
              Podium des plumes &amp; récits
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-400 mt-1">
              Classement en direct incluant romans et confessions (même anonymes) sur la période choisie.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Format Category Selector (All / Romans / Confessions) */}
            <div
              role="group"
              aria-label="Catégorie d’œuvres pour le classement"
              className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 rounded-lg border border-stone-200 dark:border-slate-800"
            >
              {(
                [
                  { id: 'all', label: 'Toutes' },
                  { id: 'roman', label: 'Romans' },
                  { id: 'confession', label: 'Confessions' },
                ] as const
              ).map((fmt) => {
                const active = formatFilter === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFormatFilter(fmt.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? fmt.id === 'confession'
                          ? 'bg-[#9A3B29] dark:bg-rose-700 text-white'
                          : 'bg-[#1B365D] dark:bg-sky-700 text-white'
                        : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100 hover:bg-stone-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>

            {/* Period Selector */}
            <div className="shrink-0">
              <LisiereSelect
                ariaLabel="Période d’activité"
                sheetTitle="Période d’activité"
                value={period}
                onChange={(val) => setPeriod(val as SpotlightPeriod)}
                leadingIcon={
                  <Calendar className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                }
                options={PERIOD_OPTIONS.map((opt) => ({
                  value: opt.id,
                  label: opt.label,
                  description: opt.caption,
                }))}
                className="min-h-[40px] px-3 py-1.5 bg-white dark:bg-[#10131C] border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs font-medium text-stone-800 dark:text-slate-200 hover:border-stone-400 dark:hover:border-white/25"
              />
            </div>

            {/* Ranking Criteria Tabs */}
            <div
              role="tablist"
              aria-label="Critère de classement"
              className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-900 rounded-lg border border-stone-200 dark:border-slate-800"
            >
              {(
                [
                  { id: 'most-read', label: 'Plus lus' },
                  { id: 'best-rated', label: 'Mieux notés' },
                  { id: 'combined', label: 'Global' },
                ] as const
              ).map((tab) => {
                const active = criteria === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCriteria(tab.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-[#1B365D] dark:text-sky-300 shadow-xs'
                        : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Main Stepped Podium & Details */}
      {!storiesLoaded ? (
        <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-8 text-sm text-stone-500 dark:text-slate-400">
          Chargement du palmarès…
        </div>
      ) : podiumAuthors.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-8 text-center space-y-3">
          <p className="font-display text-xl text-stone-900 dark:text-slate-100">
            {period === 'all' && formatFilter === 'all'
              ? 'Aucun récit n’apparaît encore sur le podium'
              : `Aucun récit trouvé pour « ${
                  formatFilter === 'roman'
                    ? 'Romans'
                    : formatFilter === 'confession'
                      ? 'Confessions'
                      : 'Toutes catégories'
                } » (${activePeriodMeta.label.toLowerCase()})`}
          </p>
          <p className="text-sm text-stone-600 dark:text-slate-400 max-w-lg mx-auto">
            Essayez une période plus large, affichez toutes les catégories ou publiez un nouveau texte.
          </p>
          {(period !== 'all' || formatFilter !== 'all') && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {formatFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFormatFilter('all')}
                  className="min-h-[36px] px-4 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-300 bg-[#F3F6FA] dark:bg-slate-800 border border-[#CBD6E6] dark:border-slate-700 rounded-md hover:border-[#1B365D]"
                >
                  Toutes catégories
                </button>
              )}
              {period !== 'all' && (
                <button
                  type="button"
                  onClick={() => setPeriod('all')}
                  className="min-h-[36px] px-4 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-300 bg-[#F3F6FA] dark:bg-slate-800 border border-[#CBD6E6] dark:border-slate-700 rounded-md hover:border-[#1B365D]"
                >
                  Afficher tout le temps
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Classic 2 | 1 | 3 Stepped Visual Podium with Profiles at Top */}
          <div className="bg-white dark:bg-[#141922] border border-stone-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
                Podium · Top {podiumAuthors.length} ·{' '}
                {criteria === 'best-rated'
                  ? 'Les mieux notés'
                  : criteria === 'combined'
                    ? 'Palmarès global'
                    : 'Les plus lus'}
              </p>
              <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                {activePeriodMeta.label} · {rankedAuthors.length} classé
                {rankedAuthors.length > 1 ? 's' : ''}
              </span>
            </div>

            <div
              className={
                podiumAuthors.length >= 3
                  ? 'grid grid-cols-3 items-end gap-2 sm:gap-4 max-w-3xl mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
                  : podiumAuthors.length === 2
                    ? 'grid grid-cols-2 items-end gap-3 sm:gap-5 max-w-xl mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
                    : 'max-w-xs mx-auto pt-2 border-b-2 border-stone-300 dark:border-slate-700'
              }
            >
              {podiumAuthors.map((entry, idx) =>
                renderPodiumColumn(entry, (idx + 1) as 1 | 2 | 3)
              )}
            </div>

            {/* Compact Featured Story Cards for the Podium #1, #2, #3 */}
            <div
              className={
                podiumAuthors.length >= 3
                  ? 'grid grid-cols-1 md:grid-cols-3 gap-3'
                  : podiumAuthors.length === 2
                    ? 'grid grid-cols-1 md:grid-cols-2 gap-3 max-w-3xl mx-auto'
                    : 'max-w-md mx-auto'
              }
            >
              {podiumAuthors.map((entry, idx) => {
                const rank = idx + 1;
                const featuredStory =
                  criteria === 'best-rated' ? entry.topRatedStory : entry.topReadStory;
                const isFollowing = !entry.isAnonymous && favoriteAuthorIds.has(entry.authorId);

                return (
                  <article
                    key={`detail-${entry.entryKey}`}
                    className="rounded-xl bg-[#FAF8F4] dark:bg-slate-900/90 border border-stone-200/80 dark:border-slate-800 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {featuredStory.storyFormat === 'roman' && (
                        <NovelCoverArt
                          coverUrl={featuredStory.coverUrl}
                          title={featuredStory.title}
                          genre={featuredStory.novelGenre}
                          size="xs"
                          showFallbackWhenMissing={true}
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={`font-semibold inline-flex items-center gap-1 ${
                              featuredStory.storyFormat === 'roman'
                                ? 'text-[#1B365D] dark:text-sky-300'
                                : 'text-[#9A3B29] dark:text-rose-300'
                            }`}
                          >
                            {featuredStory.storyFormat === 'roman' ? (
                              <BookOpen className="w-3 h-3 shrink-0" />
                            ) : (
                              <Feather className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              N°{rank} ·{' '}
                              {featuredStory.storyFormat === 'roman'
                                ? featuredStory.novelGenre
                                  ? NOVEL_GENRE_LABELS[featuredStory.novelGenre]
                                  : 'Roman'
                                : THEME_MAP[featuredStory.theme]?.shortSalonName || 'Confession'}
                            </span>
                          </span>
                          <span className="text-stone-500 dark:text-slate-400 tabular-nums shrink-0">
                            {entry.totalResonances} rés.
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onReadStory(featuredStory)}
                          className="font-display text-base font-medium text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline text-left block truncate max-w-full"
                        >
                          {featuredStory.title}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/70 dark:border-slate-800">
                      {entry.isAnonymous ? (
                        <span className="text-[11px] text-stone-500 dark:text-slate-400 inline-flex items-center gap-1">
                          <EyeOff className="w-3 h-3" />
                          <span>Identité protégée</span>
                        </span>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenMemberWall(entry.authorId)}
                            className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline truncate"
                          >
                            Mur littéraire
                          </button>
                          {user?.uid !== entry.authorId && (
                            <button
                              type="button"
                              disabled={busyFollowId === entry.authorId}
                              onClick={() =>
                                void handleToggleFollowAuthor(entry.authorId, entry.authorName)
                              }
                              aria-pressed={isFollowing}
                              className={`min-h-[28px] px-2 py-0.5 rounded border text-[11px] font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                                isFollowing
                                  ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                                  : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:border-[#1B365D]'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${isFollowing ? 'fill-current' : ''}`} />
                              <span>{isFollowing ? 'Suivi' : 'Suivre'}</span>
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => onReadStory(featuredStory)}
                        className="min-h-[30px] px-2.5 py-1 rounded bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium hover:bg-[#132744] dark:hover:bg-sky-600 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <span>Lire</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* Ranks #4+ */}
          {remainingAuthors.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 dark:border-slate-800 pb-3">
                <h3 className="font-display text-lg font-medium text-stone-900 dark:text-slate-100">
                  Au pied du podium · {activePeriodMeta.label}
                </h3>
                <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                  Rangs 04 à{' '}
                  {rankedAuthors.length < 10
                    ? `0${rankedAuthors.length}`
                    : rankedAuthors.length > 10
                      ? '10'
                      : rankedAuthors.length}
                </span>
              </div>

              <ol className="divide-y divide-stone-200 dark:divide-slate-800">
                {remainingAuthors.map((entry, idx) => {
                  const rank = idx + 4;
                  const rankLabel = rank < 10 ? `0${rank}` : `${rank}`;
                  const featuredStory =
                    criteria === 'best-rated' ? entry.topRatedStory : entry.topReadStory;
                  return (
                    <li
                      key={entry.entryKey}
                      className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-display text-base font-medium text-stone-400 dark:text-slate-500 tabular-nums w-6 shrink-0">
                          {rankLabel}
                        </span>
                        <SpotlightAvatar
                          name={entry.authorName}
                          avatarUrl={entry.avatarUrl}
                          isAnonymous={entry.isAnonymous}
                          size="sm"
                        />
                        <div className="min-w-0">
                          {entry.isAnonymous ? (
                            <span className="text-sm font-medium text-stone-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                              <span>Auteur anonyme</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenMemberWall(entry.authorId)}
                              className="text-sm font-medium text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline truncate block max-w-full text-left"
                            >
                              {entry.authorName}
                            </button>
                          )}
                          <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                            {[
                              entry.novelCount > 0
                                ? `${entry.novelCount} roman${entry.novelCount > 1 ? 's' : ''}`
                                : null,
                              entry.confessionCount > 0
                                ? `${entry.confessionCount} confession${entry.confessionCount > 1 ? 's' : ''}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}{' '}
                            · {entry.totalViews} vue{entry.totalViews > 1 ? 's' : ''} ·{' '}
                            <span className="inline-flex items-center gap-0.5 text-stone-700 dark:text-slate-300 font-medium">
                              <Heart className="w-3 h-3 text-stone-400 inline" />{' '}
                              {entry.totalResonances}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        {!entry.isAnonymous && user?.uid !== entry.authorId && (
                          <button
                            type="button"
                            disabled={busyFollowId === entry.authorId}
                            onClick={() =>
                              void handleToggleFollowAuthor(entry.authorId, entry.authorName)
                            }
                            aria-pressed={favoriteAuthorIds.has(entry.authorId)}
                            className={`min-h-[32px] px-2.5 py-1 inline-flex items-center gap-1 rounded border text-xs transition-colors whitespace-nowrap ${
                              favoriteAuthorIds.has(entry.authorId)
                                ? 'border-[#1B365D] dark:border-sky-400 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300'
                                : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300 hover:border-[#1B365D] hover:text-[#1B365D]'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                favoriteAuthorIds.has(entry.authorId) ? 'fill-current' : ''
                              }`}
                            />
                            <span>
                              {favoriteAuthorIds.has(entry.authorId) ? 'Suivi' : 'Suivre'}
                            </span>
                          </button>
                        )}
                        {featuredStory && (
                          <button
                            type="button"
                            onClick={() => onReadStory(featuredStory)}
                            className="min-h-[32px] px-3 py-1 rounded border border-[#CBD6E6] dark:border-slate-700 bg-[#F3F6FA] dark:bg-slate-800 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:bg-[#E7EEF7] inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span
                              className={
                                featuredStory.storyFormat === 'roman'
                                  ? 'text-[#1B365D] dark:text-sky-300 font-semibold'
                                  : 'text-[#9A3B29] dark:text-rose-300 font-semibold'
                              }
                            >
                              {featuredStory.storyFormat === 'roman' ? 'Roman' : 'Confession'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="max-w-[180px] truncate">{featuredStory.title}</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Author Identity Mode Switcher (Anonymat <-> Identité réelle) */}
      <div className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-lg p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-medium text-stone-900 dark:text-slate-100">
                Votre signature : anonymat ou identité réelle
              </p>
              {user && myPublicStories.length > 0 && (
                <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                  {mySignedPublicStories.length} signé{mySignedPublicStories.length > 1 ? 's' : ''} ·{' '}
                  {myAnonymousPublicStories.length} anonyme
                  {myAnonymousPublicStories.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-600 dark:text-slate-400">
              {!user
                ? 'Connectez-vous pour gérer la signature de vos récits ; les confessions anonymes participent au classement tout en protégeant votre identité.'
                : myPublicStories.length === 0
                  ? 'Aucun récit public publié pour le moment.'
                  : currentAuthorMode === 'anonymous'
                    ? 'Vos textes sont en anonymat : ils participent au classement sans révéler votre profil.'
                    : currentAuthorMode === 'real'
                      ? `Vos textes sont signés (${realDisplayName}).`
                      : `Une partie de vos textes est signée (${realDisplayName}) et une autre reste anonyme.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!user ? (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium hover:bg-[#132744] dark:hover:bg-sky-600 whitespace-nowrap shrink-0"
              >
                Se connecter
              </button>
            ) : myPublicStories.length === 0 ? (
              <button
                type="button"
                onClick={onWriteNovel}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-[#1B365D] dark:border-slate-700 bg-[#F3F6FA] dark:bg-slate-800 text-[#1B365D] dark:text-sky-300 text-xs font-medium hover:bg-[#E7EEF7] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Feather className="w-3.5 h-3.5" />
                <span>Publier un roman</span>
              </button>
            ) : (
              <>
                <div
                  role="group"
                  aria-label="Basculer entre identité réelle et anonymat"
                  className="inline-flex items-center gap-1 p-1 bg-stone-100 dark:bg-slate-950 rounded-lg border border-stone-200 dark:border-slate-800"
                >
                  <button
                    type="button"
                    disabled={batchBusy || currentAuthorMode === 'real'}
                    onClick={() => void handleSwitchAllMode(false)}
                    aria-pressed={currentAuthorMode === 'real'}
                    className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      currentAuthorMode === 'real'
                        ? 'bg-[#1B365D] dark:bg-sky-700 text-white shadow-xs'
                        : 'text-stone-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-stone-900 dark:hover:text-slate-100 disabled:opacity-60'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Identité réelle</span>
                  </button>
                  <button
                    type="button"
                    disabled={batchBusy || currentAuthorMode === 'anonymous'}
                    onClick={() => void handleSwitchAllMode(true)}
                    aria-pressed={currentAuthorMode === 'anonymous'}
                    className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      currentAuthorMode === 'anonymous'
                        ? 'bg-stone-900 dark:bg-sky-400 text-white dark:text-slate-950 shadow-xs'
                        : 'text-stone-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-stone-900 dark:hover:text-slate-100 disabled:opacity-60'
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Anonymat</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPerStoryDrawer((prev) => !prev)}
                  aria-expanded={showPerStoryDrawer}
                  className="min-h-[38px] px-3 py-1.5 rounded-md border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-stone-700 dark:text-slate-200 hover:border-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <span>Par texte ({myPublicStories.length})</span>
                  {showPerStoryDrawer ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Batch Confirmation Banner */}
        {confirmBatchTarget && (
          <div className="rounded-md border border-[#CBD6E6] dark:border-slate-700 bg-[#F3F6FA] dark:bg-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-stone-800 dark:text-slate-200">
              {confirmBatchTarget === 'real'
                ? `Afficher votre identité réelle (${realDisplayName}) sur vos ${myAnonymousPublicStories.length} récits actuellement anonymes ?`
                : `Basculer vos ${mySignedPublicStories.length} récits signés en « Auteur anonyme » ?`}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void handleSwitchAllMode(confirmBatchTarget === 'anonymous')}
                className="min-h-[32px] px-3 py-1 rounded bg-[#1B365D] dark:bg-sky-700 text-white font-medium hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-50 whitespace-nowrap"
              >
                {batchBusy ? 'Mise à jour…' : 'Confirmer'}
              </button>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => setConfirmBatchTarget(null)}
                className="min-h-[32px] px-3 py-1 rounded border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-200 hover:border-stone-500 whitespace-nowrap"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {identityError && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {identityError}
          </p>
        )}

        {/* Per-Story Anonymity / Identity List */}
        {user && showPerStoryDrawer && myPublicStories.length > 0 && (
          <div className="pt-3 border-t border-stone-200 dark:border-slate-800 divide-y divide-stone-100 dark:divide-slate-800">
            {myPublicStories.map((story) => {
              const isAnon = Boolean(story.isAnonymous);
              const busy = identityBusyId === story.storyId;
              const formatLabel =
                STORY_FORMAT_LABELS[story.storyFormat ?? 'confession']?.label ?? 'Confession';
              return (
                <div
                  key={story.storyId}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => onReadStory(story)}
                      className="text-sm font-medium text-stone-900 dark:text-slate-100 hover:text-[#1B365D] dark:hover:text-sky-300 hover:underline truncate block max-w-full text-left"
                    >
                      {story.title}
                    </button>
                    <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                      {formatLabel}
                      {story.storyFormat === 'roman' && story.novelGenre
                        ? ` · ${NOVEL_GENRE_LABELS[story.novelGenre]}`
                        : ''}{' '}
                      · {story.viewCount ?? 0} vue{(story.viewCount ?? 0) > 1 ? 's' : ''} ·{' '}
                      {story.resonanceCount} rés. ·{' '}
                      {formatFrenchDate(story.createdAt?.toDate() ?? null)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-stone-600 dark:text-slate-400 inline-flex items-center gap-1 whitespace-nowrap">
                      {isAnon ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-stone-400" />
                          <span>Anonyme</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
                          <span className="font-medium text-stone-800 dark:text-slate-200">
                            {realDisplayName}
                          </span>
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleSingleStoryAnonymity(story)}
                      className="min-h-[32px] px-2.5 py-1 rounded border border-stone-200 dark:border-slate-700 bg-[#FAF8F4] dark:bg-slate-800 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:border-[#1B365D] disabled:opacity-50 whitespace-nowrap"
                    >
                      {busy
                        ? 'En cours…'
                        : isAnon
                          ? 'Afficher mon identité'
                          : 'Passer en anonyme'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
