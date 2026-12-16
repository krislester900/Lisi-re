import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Compass,
  Eye,
  Feather,
  Heart,
  KeyRound,
  MessageCircle,
  Repeat2,
  Search,
  Share2,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  isAdult18Story,
  isContentAllowedForAge,
  isStoryCompliantForPublicFeed,
} from '../lib/contentRegulation';
import {
  createDefaultStoryFilterState,
  filterAndSortStories,
  StoryFilterState,
} from '../lib/storyFilter';
import {
  getStoryCapsuleState,
  getUnlockedRiddleStoryIds,
} from '../lib/storySecrets';
import {
  formatFriendlyFirestoreError,
  removeFavoriteAuthor,
  toggleFavoriteAuthor,
  updateUserFavoriteThemes,
} from '../lib/storyService';
import {
  ACCENT_TONE_PALETTES,
  formatFrenchDate,
  STORY_THEMES,
  THEME_MAP,
} from '../lib/themes';
import {
  CustomSalon,
  PublicProfile,
  Story,
  StoryFormat,
  StoryThemeId,
} from '../types/story';
import { AdultCardPreventionNotice, MatureContentBadge } from './MatureContentBadge';
import { NovelCoverArt } from './NovelCoverArt';
import { SalonEmblem } from './SalonEmblem';
import { StoryFilterBar } from './StoryFilterBar';
import { StoryFormatKicker } from './StoryFormatKicker';
import { TaggedMembersRow } from './TaggedMembersRow';

interface PeleMeleStoriesViewProps {
  publicStories: Story[];
  customSalons: CustomSalon[];
  storiesLoaded: boolean;
  hasMoreStories?: boolean;
  loadingMoreStories?: boolean;
  onLoadMoreStories?: () => void;
  discoverableProfiles?: PublicProfile[];
  hiddenUserIds?: Set<string>;
  initialFocusMode?: 'all' | 'pour-vous';
  bookmarkedStoryIds?: Set<string>;
  repostedStoryIds?: Set<string>;
  onToggleBookmark?: (story: Story) => void;
  onOpenRepost?: (story: Story) => void;
  onShareStory?: (story: Story) => void;
  onReadStory: (story: Story) => void;
  onEnterSalon: (salonId: StoryThemeId) => void;
  onEnterCustomSalon: (customSalonId: string) => void;
  onOpenMemberWall: (userId: string) => void;
  onOpenDirectory?: () => void;
  onBackToSalons?: () => void;
  onWriteStory: () => void;
  onShowNotice?: (message: string) => void;
}

export function PeleMeleStoriesView({
  publicStories,
  customSalons,
  storiesLoaded,
  hasMoreStories = false,
  loadingMoreStories = false,
  onLoadMoreStories,
  discoverableProfiles = [],
  hiddenUserIds = new Set<string>(),
  initialFocusMode = 'all',
  bookmarkedStoryIds,
  repostedStoryIds,
  onToggleBookmark,
  onOpenRepost,
  onShareStory,
  onReadStory,
  onEnterSalon,
  onEnterCustomSalon,
  onOpenMemberWall,
  onOpenDirectory,
  onWriteStory,
  onShowNotice,
}: PeleMeleStoriesViewProps) {
  const {
    user,
    viewerAge,
    favoriteThemes,
    favoriteAuthors,
    privateInfoLoaded,
    signInWithGoogle,
  } = useAuth();

  const [viewMode, setViewMode] = useState<'all' | 'pour-vous'>(initialFocusMode);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [authorPickerSearch, setAuthorPickerSearch] = useState('');
  const [busyThemeId, setBusyThemeId] = useState<StoryThemeId | null>(null);
  const [busyAuthorId, setBusyAuthorId] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);
  const [surpriseNotice, setSurpriseNotice] = useState<string | null>(null);
  const [lastSurpriseId, setLastSurpriseId] = useState<string | null>(null);
  const unlockedRiddleIds = useMemo(
    () => getUnlockedRiddleStoryIds(),
    [publicStories.length]
  );

  useEffect(() => {
    setViewMode(initialFocusMode);
  }, [initialFocusMode]);

  const [filterState, setFilterState] = useState<StoryFilterState>(() =>
    createDefaultStoryFilterState('shuffled', Date.now() % 100000)
  );

  const favoriteThemeSet = useMemo(() => new Set<StoryThemeId>(favoriteThemes), [favoriteThemes]);
  const favoriteAuthorIds = useMemo(
    () => new Set<string>(favoriteAuthors.map((a) => a.authorId)),
    [favoriteAuthors]
  );
  const hasPreferences = favoriteThemes.length > 0 || favoriteAuthors.length > 0;
  const showPrefsPanel = Boolean(
    viewMode === 'pour-vous' && user && (prefsOpen || (privateInfoLoaded && !hasPreferences))
  );

  const availableAuthorsToPick = useMemo(() => {
    const q = authorPickerSearch.trim().toLowerCase();
    return discoverableProfiles.filter((p) => {
      if (user && p.userId === user.uid) return false;
      if (hiddenUserIds.has(p.userId)) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        (p.bio || '').toLowerCase().includes(q) ||
        (p.interests || '').toLowerCase().includes(q)
      );
    });
  }, [discoverableProfiles, user, hiddenUserIds, authorPickerSearch]);

  // Strictly only stories outside private salons AND adapted to viewer age
  const { peleMeleEligibleStories, hiddenByAgeCount } = useMemo(() => {
    const privateCustomIds = new Set(
      customSalons.filter((cs) => cs.visibility === 'private').map((cs) => cs.salonId)
    );
    const allowed: Story[] = [];
    let hidden = 0;
    for (const story of publicStories) {
      if (story.visibility !== 'public') continue;
      if (story.customSalonVisibility === 'private') continue;
      if (story.customSalonId && privateCustomIds.has(story.customSalonId)) continue;
      const isAuthor = Boolean(user && story.authorId === user.uid);
      if (isContentAllowedForAge(story, viewerAge, isAuthor)) {
        allowed.push(story);
      } else {
        hidden += 1;
      }
    }
    return { peleMeleEligibleStories: allowed, hiddenByAgeCount: hidden };
  }, [publicStories, customSalons, user, viewerAge]);

  const activePool = useMemo(() => {
    if (viewMode === 'all') return peleMeleEligibleStories;
    if (!user || !hasPreferences) return [];
    return peleMeleEligibleStories.filter((story) => {
      const matchedAuthor = !story.isAnonymous && favoriteAuthorIds.has(story.authorId);
      const matchedTheme = favoriteThemeSet.has(story.theme);
      return matchedAuthor || matchedTheme;
    });
  }, [
    viewMode,
    peleMeleEligibleStories,
    user,
    hasPreferences,
    favoriteAuthorIds,
    favoriteThemeSet,
  ]);

  const deferredFilter = useDeferredValue(filterState);
  const displayedStories = useMemo(
    () => filterAndSortStories(activePool, deferredFilter, user?.uid ?? null),
    [activePool, deferredFilter, user?.uid]
  );

  const handleReshuffle = () => {
    setFilterState((prev) => ({
      ...prev,
      sortMode: 'shuffled',
      shuffleSeed: ((prev.shuffleSeed * 1664525 + 1013904223) >>> 0) || 1,
    }));
  };

  const handleSurprisePick = () => {
    const basePool = activePool.length > 0 ? activePool : peleMeleEligibleStories;
    const compliantPool = basePool.filter((s) => isStoryCompliantForPublicFeed(s));
    const poolToUse = compliantPool.length > 0 ? compliantPool : basePool;
    if (poolToUse.length === 0) return;

    const unlockedPool = poolToUse.filter(
      (s) => !getStoryCapsuleState(s, user?.uid, unlockedRiddleIds).isLockedForViewer
    );
    const candidates = unlockedPool.length > 0 ? unlockedPool : poolToUse;
    const nonRepeating =
      candidates.length > 1 && lastSurpriseId
        ? candidates.filter((s) => s.storyId !== lastSurpriseId)
        : candidates;
    const picked = nonRepeating[Math.floor(Math.random() * nonRepeating.length)];
    if (!picked) return;

    setLastSurpriseId(picked.storyId);
    const message = `Sélection surprise : « ${picked.title} »`;
    setSurpriseNotice(message);
    onShowNotice?.(message);
    window.setTimeout(() => {
      setSurpriseNotice((prev) => (prev === message ? null : prev));
    }, 3500);
    onReadStory(picked);
  };

  const handleToggleTheme = async (themeId: StoryThemeId) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (busyThemeId) return;
    setPrefError(null);
    setBusyThemeId(themeId);
    try {
      const nextThemes = favoriteThemeSet.has(themeId)
        ? favoriteThemes.filter((id) => id !== themeId)
        : [...favoriteThemes, themeId];
      await updateUserFavoriteThemes(user.uid, nextThemes);
    } catch (err) {
      setPrefError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de mettre à jour vos thèmes favoris pour le moment.'
        )
      );
    } finally {
      setBusyThemeId(null);
    }
  };

  const handleToggleAuthor = async (authorId: string, authorName: string) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (user.uid === authorId || busyAuthorId) return;
    setPrefError(null);
    setBusyAuthorId(authorId);
    try {
      const added = await toggleFavoriteAuthor(user.uid, authorId, authorName);
      onShowNotice?.(
        added
          ? `${authorName} ajouté à vos auteurs favoris.`
          : `${authorName} retiré de vos auteurs favoris.`
      );
    } catch (err) {
      setPrefError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de modifier cet auteur favori pour le moment.'
        )
      );
    } finally {
      setBusyAuthorId(null);
    }
  };

  const handleRemoveAuthor = async (authorId: string, authorName: string) => {
    if (!user || busyAuthorId) return;
    setPrefError(null);
    setBusyAuthorId(authorId);
    try {
      await removeFavoriteAuthor(user.uid, authorId);
      onShowNotice?.(`${authorName} retiré de vos auteurs favoris.`);
    } catch (err) {
      setPrefError(
        formatFriendlyFirestoreError(
          err,
          'Impossible de retirer cet auteur favori pour le moment.'
        )
      );
    } finally {
      setBusyAuthorId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-9 space-y-6 sm:space-y-8">
      {/* Header + Integrated Tout / Pour vous Switcher */}
      <section className="space-y-5 pb-6 border-b border-stone-200 dark:border-stone-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Mode d’affichage Pêle-mêle"
            className="inline-flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-900 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'all'}
              onClick={() => setViewMode('all')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'all'
                  ? 'bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Tout pêle-mêle</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'pour-vous'}
              onClick={() => {
                setViewMode('pour-vous');
                setFilterState((prev) =>
                  prev.sortMode === 'shuffled' ? { ...prev, sortMode: 'recent' } : prev
                );
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'pour-vous'
                  ? 'bg-white dark:bg-stone-800 text-[#1B365D] dark:text-sky-300 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pour vous</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {viewMode === 'pour-vous' && user && (
              <button
                type="button"
                aria-expanded={showPrefsPanel}
                onClick={() => setPrefsOpen((prev) => !prev)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  showPrefsPanel
                    ? 'bg-[#1B365D] text-white border-[#1B365D]'
                    : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#1B365D]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showPrefsPanel ? 'Fermer choix' : 'Mes préférences'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleReshuffle}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-300 bg-white dark:bg-stone-900 border border-[#1B365D]/30 dark:border-stone-700 rounded-md hover:border-[#1B365D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Mélanger</span>
            </button>
            <button
              type="button"
              disabled={peleMeleEligibleStories.length === 0}
              onClick={handleSurprisePick}
              className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-200 bg-[#F3F6FA] dark:bg-sky-950/50 border border-[#CBD6E6] dark:border-sky-800 rounded-md hover:border-[#1B365D] dark:hover:border-sky-500 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Surprends-moi</span>
            </button>
            <button
              type="button"
              onClick={onWriteStory}
              className="min-h-[38px] px-4 py-1.5 text-xs font-medium text-white bg-[#1B365D] dark:bg-sky-700 rounded-md hover:bg-[#132744] dark:hover:bg-sky-600 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Feather className="w-3.5 h-3.5" />
              <span>Écrire hors salon</span>
            </button>
          </div>
        </div>
        {surpriseNotice && (
          <div
            role="status"
            className="rounded-md border border-[#CBD6E6] dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/40 px-3.5 py-2 text-xs text-[#1B365D] dark:text-sky-200 inline-flex items-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{surpriseNotice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
          <div className="lg:col-span-8 space-y-2">
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 inline-flex items-center gap-2">
              {viewMode === 'pour-vous' ? (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
                  <span>Sélection personnalisée · Thèmes &amp; auteurs suivis</span>
                </>
              ) : (
                <>
                  <Compass className="w-3.5 h-3.5" />
                  <span>Bibliothèque ouverte · Hors salons &amp; salons publics</span>
                </>
              )}
            </p>
            <h1
              className="font-display text-3xl sm:text-4xl font-medium text-stone-900 dark:text-stone-100 leading-[1.12]"
              style={{ textWrap: 'balance' }}
            >
              {viewMode === 'pour-vous' ? 'Pour vous dans le Pêle-mêle' : 'Histoires pêle-mêle'}
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-2xl">
              {viewMode === 'pour-vous'
                ? user && hasPreferences
                  ? `Vos récits filtrés selon ${favoriteThemes.length} thème${favoriteThemes.length > 1 ? 's' : ''} et ${favoriteAuthors.length} auteur${favoriteAuthors.length > 1 ? 's' : ''} suivi${favoriteAuthors.length > 1 ? 's' : ''}.`
                  : 'Choisissez vos thèmes favoris et les auteurs que vous souhaitez suivre.'
                : 'Histoires libres hors salons et récits des salons publics de Lisière.'}
            </p>
          </div>

          <div className="lg:col-span-4 flex lg:justify-end">
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md px-5 py-3 flex items-center gap-6">
              <div>
                <p className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100 tabular-nums">
                  {activePool.length}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {viewMode === 'pour-vous' ? 'Pour vous' : 'Récits ouverts'}
                </p>
              </div>
              <div className="h-8 w-px bg-stone-200 dark:bg-stone-800" aria-hidden="true" />
              <div>
                <p className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100 tabular-nums">
                  {displayedStories.length}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">Affichés</p>
              </div>
            </div>
          </div>
        </div>

        {/* Inline Preferences Editor inside Pour vous */}
        {showPrefsPanel && (
          <div className="pt-5 border-t border-stone-200 dark:border-stone-800 space-y-5">
            {prefError && (
              <p
                role="alert"
                className="text-xs text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-md px-3.5 py-2.5"
              >
                {prefError}
              </p>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Thèmes favoris
                </h2>
                <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {favoriteThemes.length}/{STORY_THEMES.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {STORY_THEMES.map((salon) => {
                  const selected = favoriteThemeSet.has(salon.id);
                  const isBusy = busyThemeId === salon.id;
                  return (
                    <button
                      key={salon.id}
                      type="button"
                      disabled={isBusy}
                      aria-pressed={selected}
                      onClick={() => void handleToggleTheme(salon.id)}
                      style={
                        selected
                          ? {
                              ['--pill-bg' as string]: salon.palette.softBg,
                              borderColor: salon.palette.swatch,
                            }
                          : undefined
                      }
                      className={`text-left p-3 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-[var(--pill-bg)] dark:bg-stone-800 shadow-xs'
                          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 hover:border-stone-400'
                      } disabled:opacity-60`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <SalonEmblem
                          type={salon.emblem}
                          color={salon.palette.textAccent}
                          className="w-4 h-4 shrink-0"
                        />
                        <span className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                          {salon.romanIndex} · {salon.shortSalonName}
                        </span>
                      </span>
                      <span
                        className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border ${
                          selected
                            ? 'bg-[#1B365D] border-[#1B365D] text-white'
                            : 'bg-white dark:bg-stone-800 border-stone-300 dark:border-stone-700 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-stone-200/80 dark:border-stone-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Auteurs favoris ({favoriteAuthors.length})
                </h2>
                {onOpenDirectory && (
                  <button
                    type="button"
                    onClick={onOpenDirectory}
                    className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Explorer les profils</span>
                  </button>
                )}
              </div>

              {favoriteAuthors.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {favoriteAuthors.map((fav) => (
                    <div
                      key={fav.authorId}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-md border border-[#1B365D]/30 dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/50 text-xs text-[#1B365D] dark:text-sky-200"
                    >
                      <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                      <button
                        type="button"
                        onClick={() => onOpenMemberWall(fav.authorId)}
                        className="font-medium hover:underline"
                      >
                        {fav.authorName}
                      </button>
                      <button
                        type="button"
                        disabled={busyAuthorId === fav.authorId}
                        onClick={() => void handleRemoveAuthor(fav.authorId, fav.authorName)}
                        aria-label={`Retirer ${fav.authorName}`}
                        className="p-0.5 rounded hover:bg-[#1B365D]/15 disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-3 space-y-2.5">
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={authorPickerSearch}
                    onChange={(e) => setAuthorPickerSearch(e.target.value)}
                    placeholder="Chercher un membre à suivre…"
                    aria-label="Chercher un auteur à suivre"
                    className="w-full min-h-[34px] pl-8 pr-2.5 py-1 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#1B365D]"
                  />
                </div>
                {availableAuthorsToPick.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
                    {availableAuthorsToPick.slice(0, 15).map((member) => {
                      const isFav = favoriteAuthorIds.has(member.userId);
                      const isBusy = busyAuthorId === member.userId;
                      return (
                        <div
                          key={member.userId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-stone-200 dark:border-stone-800 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenMemberWall(member.userId)}
                            className="min-w-0 flex-1 text-left truncate font-medium text-stone-800 dark:text-stone-200 hover:underline"
                          >
                            {member.displayName}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleToggleAuthor(member.userId, member.displayName)
                            }
                            aria-pressed={isFav}
                            className={`min-h-[28px] px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 shrink-0 ${
                              isFav
                                ? 'bg-[#1B365D] text-white'
                                : 'bg-[#FBF9F5] dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700'
                            } disabled:opacity-50`}
                          >
                            {isFav ? (
                              <>
                                <UserCheck className="w-3 h-3" />
                                <span>Suivi</span>
                              </>
                            ) : (
                              <>
                                <Star className="w-3 h-3" />
                                <span>Suivre</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {hiddenByAgeCount > 0 && (
        <div className="bg-amber-50/80 dark:bg-sky-950/40 border border-amber-200 dark:border-sky-800 rounded-md px-4 py-2.5 text-xs text-amber-950 dark:text-sky-100">
          {hiddenByAgeCount} histoire{hiddenByAgeCount > 1 ? 's' : ''} classée{hiddenByAgeCount > 1 ? 's' : ''} pour un public plus âgé ou mature {hiddenByAgeCount > 1 ? 'sont masquées' : 'est masquée'} selon votre profil d’âge.
        </div>
      )}

      {/* Signed-out Pour vous gate */}
      {viewMode === 'pour-vous' && !user ? (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg p-8 text-center space-y-4">
          <Sparkles className="w-7 h-7 text-[#1B365D] dark:text-sky-300 mx-auto" />
          <p className="font-display text-2xl text-stone-900 dark:text-stone-100">
            Connectez-vous pour personnaliser « Pour vous »
          </p>
          <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Choisissez vos thèmes favoris et les auteurs que vous souhaitez suivre.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-[#1B365D] rounded-md hover:bg-[#132744]"
            >
              Se connecter avec Google
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className="min-h-[42px] px-4 py-2 text-sm font-medium text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 rounded-md"
            >
              Voir tout pêle-mêle
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Toolbar: Sort mode, Multi-criteria Filters, Temporal Filter, Search */}
          <StoryFilterBar
            value={filterState}
            onChange={setFilterState}
            defaultSort={viewMode === 'pour-vous' ? 'recent' : 'shuffled'}
            allowShuffle={true}
            showOriginFilter={true}
            showThemeFilter={true}
            searchPlaceholder="Titre, auteur ou salon…"
            ariaLabel="Trier et filtrer les histoires pêle-mêle"
            totalCount={activePool.length}
            filteredCount={displayedStories.length}
          />

          {/* Content */}
          {!storiesLoaded ? (
            <div className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
              Ouverture des pages de la bibliothèque…
            </div>
          ) : viewMode === 'pour-vous' && !hasPreferences ? (
            <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-8 text-center space-y-3">
              <p className="font-display text-xl text-stone-900 dark:text-slate-100">
                Sélectionnez au moins un thème ou un auteur ci-dessus
              </p>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className="min-h-[38px] px-4 py-1.5 text-xs font-medium text-stone-800 dark:text-slate-200 border border-stone-300 dark:border-white/15 rounded-full"
              >
                Parcourir tout pêle-mêle
              </button>
            </div>
          ) : peleMeleEligibleStories.length === 0 ? (
            <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-10 text-center space-y-4">
              <p className="font-display text-2xl text-stone-900 dark:text-slate-100">
                Aucun récit public n’a encore été déposé
              </p>
              <button
                type="button"
                onClick={onWriteStory}
                className="min-h-[42px] px-5 py-2 text-sm font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Écrire hors salon
              </button>
            </div>
          ) : displayedStories.length === 0 ? (
            <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-10 text-center space-y-4">
              <p className="font-display text-xl text-stone-900 dark:text-slate-100">
                {filterState.audience === 'adult18' && hiddenByAgeCount > 0
                  ? 'Récits +18 · Public avisé masqués selon votre profil d’âge'
                  : 'Aucune histoire ne correspond à votre sélection'}
              </p>
              {filterState.audience === 'adult18' && hiddenByAgeCount > 0 && (
                <p className="text-xs text-stone-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  {user
                    ? 'Confirmez votre majorité dans vos paramètres de profil pour consulter la catégorie +18 · Public avisé.'
                    : 'Connectez-vous et renseignez votre âge (18 ans ou plus) pour consulter la catégorie +18 · Public avisé.'}
                </p>
              )}
              <button
                type="button"
                onClick={() =>
                  setFilterState((prev) =>
                    createDefaultStoryFilterState(
                      viewMode === 'pour-vous' ? 'recent' : 'shuffled',
                      prev.shuffleSeed
                    )
                  )
                }
                className="min-h-[38px] px-4 py-1.5 text-xs font-medium text-stone-800 dark:text-slate-200 border border-stone-300 dark:border-white/15 rounded-full hover:border-stone-500"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedStories.map((story) => {
                const themeInfo = THEME_MAP[story.theme];
                const isHorsSalon = story.storyScope === 'pelemele' && !story.customSalonId;
                const customSalon = story.customSalonId
                  ? customSalons.find((cs) => cs.salonId === story.customSalonId)
                  : undefined;
                const customPal = customSalon
                  ? ACCENT_TONE_PALETTES[customSalon.accentTone]
                  : undefined;
                const format: StoryFormat = story.storyFormat ?? 'confession';
                const originName = isHorsSalon
                  ? 'Hors salon · Pêle-mêle'
                  : story.customSalonName || themeInfo?.salonName || 'Salon';
                const accentColor = isHorsSalon
                  ? '#1B365D'
                  : customPal?.textAccent ?? themeInfo?.palette.textAccent ?? '#1B365D';
                const borderTop = isHorsSalon
                  ? '#1B365D'
                  : customPal?.swatch ?? themeInfo?.palette.swatch ?? '#1B365D';
                const tipBg = isHorsSalon
                  ? '#F5F5F4'
                  : customPal?.softBg ?? themeInfo?.palette.softBg ?? '#F4F0E8';
                const tipBorder = isHorsSalon
                  ? '#E7E5E4'
                  : customPal?.borderTint ?? themeInfo?.palette.borderTint ?? '#D6D3D1';
                const capsuleState = getStoryCapsuleState(story, user?.uid, unlockedRiddleIds);

                return (
                  <article
                    key={story.storyId}
                    className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-6 flex flex-col justify-between space-y-5 transition-colors hover:border-stone-300/90 dark:hover:border-white/[0.14]"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-slate-400">
                        {isHorsSalon ? (
                          <span
                            title="Histoire libre publiée hors salon"
                            className="font-medium text-stone-500 dark:text-slate-400"
                          >
                            {originName}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              story.customSalonId
                                ? onEnterCustomSalon(story.customSalonId)
                                : onEnterSalon(story.theme)
                            }
                            title={`Salon d’origine : ${originName} — Cliquer pour y entrer`}
                            aria-label={`Ouvrir le salon d’origine : ${originName}`}
                            style={{ color: accentColor }}
                            className="group inline-flex items-center gap-1 font-medium hover:underline cursor-pointer dark:brightness-125"
                          >
                            <span>{originName}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0 opacity-75 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                          </button>
                        )}
                        <span aria-hidden="true">·</span>
                        <StoryFormatKicker story={story} showDetails={true} />
                        <MatureContentBadge
                          minAge={story.minAge}
                          isMature={story.isMature}
                          adultCharterBypass={story.adultCharterBypass}
                          preventionFlags={story.preventionFlags}
                          compact
                        />
                      </div>

                      {format === 'roman' && story.coverUrl ? (
                        <div className="flex items-start gap-4">
                          <NovelCoverArt
                            coverUrl={story.coverUrl}
                            title={story.title}
                            genre={story.novelGenre}
                            accentColor={accentColor}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1 space-y-2">
                            <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100 leading-snug">
                              <button
                                type="button"
                                onClick={() => onReadStory(story)}
                                className="text-left hover:underline focus-visible:outline-none"
                              >
                                {story.title}
                              </button>
                            </h2>

                            {isAdult18Story(story) && story.authorId !== user?.uid ? (
                              <AdultCardPreventionNotice
                                minAge={story.minAge}
                                isMature={story.isMature}
                                adultCharterBypass={story.adultCharterBypass}
                                preventionFlags={story.preventionFlags}
                                matureReason={story.matureReason}
                              />
                            ) : capsuleState.isLockedForViewer ? (
                              <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-3 py-2 text-xs text-[#1B365D] dark:text-sky-200 flex items-start gap-2">
                                {capsuleState.isTimeLocked ? (
                                  <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                ) : (
                                  <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                )}
                                <span className="leading-relaxed line-clamp-3">
                                  {capsuleState.teaserLabel}
                                </span>
                              </div>
                            ) : (
                              <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-4">
                                {story.excerpt}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <>
                          <h2 className="font-display text-2xl font-medium text-stone-900 dark:text-stone-100 leading-snug">
                            <button
                              type="button"
                              onClick={() => onReadStory(story)}
                              className="text-left hover:underline focus-visible:outline-none"
                            >
                              {story.title}
                            </button>
                          </h2>

                          {isAdult18Story(story) && story.authorId !== user?.uid ? (
                            <AdultCardPreventionNotice
                              minAge={story.minAge}
                              isMature={story.isMature}
                              adultCharterBypass={story.adultCharterBypass}
                              preventionFlags={story.preventionFlags}
                              matureReason={story.matureReason}
                            />
                          ) : capsuleState.isLockedForViewer ? (
                            <div className="rounded-md border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-3 py-2.5 text-xs text-[#1B365D] dark:text-sky-200 flex items-start gap-2">
                              {capsuleState.isTimeLocked ? (
                                <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              ) : (
                                <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                              )}
                              <span className="leading-relaxed line-clamp-3">
                                {capsuleState.teaserLabel}
                              </span>
                            </div>
                          ) : (
                            <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed line-clamp-4">
                              {story.excerpt}
                            </p>
                          )}
                        </>
                      )}
                      <TaggedMembersRow
                        story={story}
                        onOpenMemberWall={onOpenMemberWall}
                        className="pt-1"
                        compact
                      />
                    </div>

                    <div className="space-y-4 pt-3 border-t border-stone-200/60 dark:border-white/[0.06]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-slate-400">
                        {story.isAnonymous ? (
                          <span className="font-medium text-stone-600 dark:text-slate-400">Par Auteur anonyme</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenMemberWall(story.authorId)}
                            className="font-medium text-stone-800 dark:text-slate-200 hover:underline"
                          >
                            Par {story.authorName}
                          </button>
                        )}
                        <span className="tabular-nums">
                          {story.readingMinutes} min · {formatFrenchDate(story.createdAt?.toDate() ?? null)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1" title="Vues">
                            <Eye className="w-3.5 h-3.5" />
                            {story.viewCount ?? 0}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Résonances">
                            <Heart className="w-3.5 h-3.5" />
                            {story.resonanceCount}
                          </span>
                          <span className="inline-flex items-center gap-1" title="Commentaires">
                            <MessageCircle className="w-3.5 h-3.5" />
                            {story.echoCount}
                          </span>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          {onToggleBookmark && (
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(story)}
                              title={
                                bookmarkedStoryIds?.has(story.storyId)
                                  ? 'Retirer des favoris'
                                  : 'Enregistrer pour lire plus tard'
                              }
                              aria-label={
                                bookmarkedStoryIds?.has(story.storyId)
                                  ? `Retirer ${story.title} des favoris`
                                  : `Enregistrer ${story.title} pour lire plus tard`
                              }
                              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full transition-colors ${
                                bookmarkedStoryIds?.has(story.storyId)
                                  ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                  : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 ${
                                  bookmarkedStoryIds?.has(story.storyId) ? 'fill-current' : ''
                                }`}
                              />
                            </button>
                          )}
                          {onOpenRepost && (
                            <button
                              type="button"
                              onClick={() => onOpenRepost(story)}
                              title={
                                repostedStoryIds?.has(story.storyId)
                                  ? 'Repartagé — Modifier'
                                  : 'Repartager sur mon compte'
                              }
                              aria-label={`Repartager ${story.title}`}
                              className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full transition-colors ${
                                repostedStoryIds?.has(story.storyId)
                                  ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                  : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                              }`}
                            >
                              <Repeat2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onShareStory &&
                            isStoryCompliantForPublicFeed(story) &&
                            story.customSalonVisibility !== 'private' && (
                              <button
                                type="button"
                                onClick={() => onShareStory(story)}
                                title="Partager ce récit"
                                aria-label={`Partager ${story.title}`}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => onReadStory(story)}
                            className="min-h-[36px] pl-2.5 pr-1.5 py-1 text-xs font-semibold text-stone-900 dark:text-white hover:opacity-70 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity"
                          >
                            <span>Lire</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {hasMoreStories && onLoadMoreStories && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                disabled={loadingMoreStories}
                onClick={onLoadMoreStories}
                className="min-h-[40px] px-5 py-2 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white dark:bg-white/[0.04] border border-stone-200 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 disabled:opacity-60 transition-colors"
              >
                {loadingMoreStories ? 'Chargement des récits…' : 'Charger plus de récits'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
