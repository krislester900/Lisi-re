import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Compass,
  EyeOff,
  Feather,
  Flag,
  Globe,
  HelpCircle,
  ImagePlus,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { hashRiddleAnswer } from '../lib/storySecrets';
import {
  drawExpressWritingChallenge,
  ExpressWritingChallenge,
} from '../lib/writingChallenges';
import {
  ADULT_PREVENTION_FLAGS,
  AGE_RATING_OPTIONS,
  checkLocalContentHygiene,
  CONTENT_CHARTER_RULES,
  evaluateConfessionLength,
  evaluateNovelChapterLength,
  sanitizePreventionFlags,
} from '../lib/contentRegulation';
import { checkNovelPlagiarism } from '../lib/plagiarismCheck';
import { compressNovelCover } from '../lib/storageService';
import {
  addStoryChapter,
  createStory,
  formatFriendlyFirestoreError,
  runAutomatedContentBotGuard,
  updateStory,
} from '../lib/storyService';
import { sanitizeMediaUrl } from '../lib/urlSecurity';
import {
  ACCENT_TONE_PALETTES,
  estimateReadingMinutes,
  isStrictNovelGenre,
  NOVEL_GENRE_DESCRIPTIONS,
  NOVEL_GENRES,
  NOVEL_GENRE_LABELS,
  RELEASE_CADENCE_LABELS,
  SERIES_STATUS_LABELS,
  STORY_FORMAT_LABELS,
  STORY_THEMES,
  StrictNovelGenre,
  THEME_MAP,
} from '../lib/themes';
import {
  AdultPreventionFlagId,
  AgeRating,
  CustomSalon,
  FIELD_LIMITS,
  NovelGenre,
  PublicProfile,
  ReleaseCadence,
  SeriesStatus,
  Story,
  StoryFormat,
  StoryScope,
  StoryThemeId,
  StoryVisibility,
  TaggedMember,
} from '../types/story';
import { AppModal } from './AppModal';
import {
  ChapterMusicThemePicker,
  ChapterThemeMusicSelection,
} from './ChapterMusicThemePicker';
import { AdultPreventionFlagsRow, MatureContentBadge } from './MatureContentBadge';
import { LisiereSelect } from './LisiereSelect';
import { NovelCoverArt } from './NovelCoverArt';

type ComposerStep = 1 | 2 | 3;

interface StoryComposerModalProps {
  isOpen: boolean;
  onClose: () => void;
  authorId: string;
  authorName: string;
  initialTheme?: StoryThemeId;
  initialScope?: StoryScope;
  initialPrompt?: string;
  initialStarter?: string;
  initialFormat?: StoryFormat;
  initialRomanMode?: 'new' | 'append';
  initialNovelId?: string | null;
  initialNovelGenre?: NovelGenre;
  customSalons?: CustomSalon[];
  initialCustomSalonId?: string | null;
  myStories?: Story[];
  publicStories?: Story[];
  discoverableProfiles?: PublicProfile[];
  editingStory?: Story | null;
  onChapterSaved?: (novel: Story) => void;
  onSaved: (
    storyId: string,
    visibility: StoryVisibility,
    theme: StoryThemeId,
    customSalonId?: string | null,
    scope?: StoryScope
  ) => void;
}

export function StoryComposerModal({
  isOpen,
  onClose,
  authorId,
  authorName,
  initialTheme = 'creation',
  initialScope = 'salon',
  initialPrompt,
  initialStarter,
  initialFormat = 'confession',
  initialRomanMode = 'new',
  initialNovelId = null,
  initialNovelGenre,
  customSalons = [],
  initialCustomSalonId = null,
  myStories = [],
  publicStories = [],
  discoverableProfiles = [],
  editingStory,
  onChapterSaved,
  onSaved,
}: StoryComposerModalProps) {
  const { favoriteAuthors } = useAuth();
  const [step, setStep] = useState<ComposerStep>(1);
  const [theme, setTheme] = useState<StoryThemeId>(initialTheme);
  const [storyScope, setStoryScope] = useState<StoryScope>(initialScope);
  const [storyFormat, setStoryFormat] = useState<StoryFormat>(initialFormat);
  const [romanMode, setRomanMode] = useState<'new' | 'append'>(initialRomanMode);
  const [selectedNovelId, setSelectedNovelId] = useState<string | null>(initialNovelId);
  const [novelGenre, setNovelGenre] = useState<NovelGenre | ''>('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverUploadBusy, setCoverUploadBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [plagiarismAttested, setPlagiarismAttested] = useState(false);

  const [releaseCadence, setReleaseCadence] = useState<ReleaseCadence>('hebdomadaire');
  const [seriesStatus, setSeriesStatus] = useState<SeriesStatus>('en-cours');
  const [promptQuestion, setPromptQuestion] = useState(
    initialPrompt ?? THEME_MAP[initialTheme].promptQuestion
  );
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [visibility, setVisibility] = useState<StoryVisibility>('public');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [minAge, setMinAge] = useState<AgeRating>(0);
  const [isMature, setIsMature] = useState(false);
  const [adultCharterBypass, setAdultCharterBypass] = useState(false);
  const [preventionFlags, setPreventionFlags] = useState<AdultPreventionFlagId[]>([]);
  const [bypassPromptHint, setBypassPromptHint] = useState(false);
  const [matureReason, setMatureReason] = useState('');
  const [charterAttested, setCharterAttested] = useState(false);
  const [selectedCustomSalonId, setSelectedCustomSalonId] = useState<string | null>(
    initialCustomSalonId
  );
  const [showDestinationPicker, setShowDestinationPicker] = useState(false);
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showWritingExtras, setShowWritingExtras] = useState(false);
  const [showCharterDetails, setShowCharterDetails] = useState(false);
  const [themeTrack, setThemeTrack] = useState<ChapterThemeMusicSelection | null>(null);
  const [taggedMembers, setTaggedMembers] = useState<TaggedMember[]>([]);
  const [tagSearch, setTagSearch] = useState('');

  // Capsule temporelle & énigme secrète (Step 3)
  const [showCapsuleDrawer, setShowCapsuleDrawer] = useState(false);
  const [capsulePreset, setCapsulePreset] = useState<'none' | '1d' | '7d' | '30d' | 'custom'>('none');
  const [capsuleCustomLocal, setCapsuleCustomLocal] = useState('');
  const [riddleEnabled, setRiddleEnabled] = useState(false);
  const [riddleQuestion, setRiddleQuestion] = useState('');
  const [riddleAnswer, setRiddleAnswer] = useState('');
  const [riddleHint, setRiddleHint] = useState('');
  const [existingRiddleHash, setExistingRiddleHash] = useState('');

  // Solo Express Writing Challenge + 10 min sprint timer (Step 2)
  const [showChallengeDrawer, setShowChallengeDrawer] = useState(false);
  const [expressChallenge, setExpressChallenge] = useState<ExpressWritingChallenge | null>(null);
  const [sprintSecondsLeft, setSprintSecondsLeft] = useState(600);
  const [sprintRunning, setSprintRunning] = useState(false);

  // Append-chapter-to-existing-novel fields
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterContent, setChapterContent] = useState('');
  const [chapterNote, setChapterNote] = useState('');
  const [appendSeriesStatus, setAppendSeriesStatus] = useState<SeriesStatus>('en-cours');

  const [submitting, setSubmitting] = useState(false);
  const [botCheckBusy, setBotCheckBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const myNovels = useMemo(
    () => myStories.filter((s) => s.storyFormat === 'roman'),
    [myStories]
  );

  const selectedNovel = useMemo(
    () => myNovels.find((n) => n.storyId === selectedNovelId) ?? myNovels[0] ?? null,
    [myNovels, selectedNovelId]
  );

  const corpusStories = useMemo(() => {
    const byId = new Map<string, Story>();
    for (const s of publicStories) byId.set(s.storyId, s);
    for (const s of myStories) byId.set(s.storyId, s);
    return Array.from(byId.values());
  }, [publicStories, myStories]);

  const tagCandidateMembers = useMemo(() => {
    const contactSet = new Set(favoriteAuthors.map((a) => a.authorId));
    const map = new Map<string, { userId: string; displayName: string; isContact: boolean }>();
    for (const fav of favoriteAuthors) {
      if (!fav.authorId || fav.authorId === authorId) continue;
      map.set(fav.authorId, {
        userId: fav.authorId,
        displayName: fav.authorName || 'Membre',
        isContact: true,
      });
    }
    for (const p of discoverableProfiles) {
      if (!p.userId || p.userId === authorId) continue;
      if (!map.has(p.userId)) {
        map.set(p.userId, {
          userId: p.userId,
          displayName: p.displayName || 'Membre',
          isContact: contactSet.has(p.userId),
        });
      } else if (p.displayName) {
        map.get(p.userId)!.displayName = p.displayName;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isContact !== b.isContact) return a.isContact ? -1 : 1;
      return a.displayName.localeCompare(b.displayName, 'fr', { sensitivity: 'base' });
    });
  }, [authorId, discoverableProfiles, favoriteAuthors]);

  const filteredTagCandidates = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return tagCandidateMembers;
    return tagCandidateMembers.filter((m) => m.displayName.toLowerCase().includes(q));
  }, [tagCandidateMembers, tagSearch]);

  useEffect(() => {
    if (storyFormat === 'roman' && taggedMembers.length > 0) {
      setTaggedMembers([]);
    }
  }, [storyFormat, taggedMembers.length]);

  const selectableCustomSalons = customSalons.filter(
    (s) =>
      s.visibility === 'public' ||
      s.ownerId === authorId ||
      s.salonId === initialCustomSalonId
  );

  const selectedCustomSalon =
    customSalons.find((s) => s.salonId === selectedCustomSalonId) ?? null;

  const isPrivateCustomSalon =
    editingStory?.customSalonVisibility === 'private' ||
    selectedCustomSalon?.visibility === 'private';

  const isAppendMode =
    !editingStory && storyFormat === 'roman' && romanMode === 'append' && myNovels.length > 0;

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setBypassPromptHint(false);
    setCoverError(null);
    setBotCheckBusy(false);
    if (editingStory) {
      setTheme(editingStory.theme);
      setStoryScope(
        editingStory.customSalonId ? 'salon' : (editingStory.storyScope ?? 'salon')
      );
      setStoryFormat(editingStory.storyFormat ?? 'confession');
      setRomanMode('new');
      setSelectedNovelId(null);
      setNovelGenre(
        isStrictNovelGenre(editingStory.novelGenre) ? editingStory.novelGenre : ''
      );
      setCoverUrl(editingStory.coverUrl ?? '');
      setPlagiarismAttested(Boolean(editingStory.plagiarismAttested));
      setReleaseCadence(editingStory.releaseCadence ?? 'hebdomadaire');
      setSeriesStatus(editingStory.seriesStatus ?? 'en-cours');
      setPromptQuestion(editingStory.promptQuestion);
      setTitle(editingStory.title);
      setContent(editingStory.content);
      setExcerpt(editingStory.excerpt);
      setVisibility(editingStory.visibility);
      setIsAnonymous(Boolean(editingStory.isAnonymous));
      const editBypass = Boolean(
        editingStory.adultCharterBypass || (editingStory.minAge ?? 0) >= 18
      );
      const editMinAge: AgeRating = editBypass ? 18 : (editingStory.minAge ?? 0);
      const editFlags = sanitizePreventionFlags(editingStory.preventionFlags);
      setMinAge(editMinAge);
      setIsMature(Boolean(editingStory.isMature || editMinAge >= 16 || editBypass));
      setAdultCharterBypass(editBypass);
      setPreventionFlags(
        editFlags.length > 0 ? editFlags : editBypass ? ['contenu_explicite'] : []
      );
      setMatureReason(editingStory.matureReason ?? '');
      setCharterAttested(editingStory.charterAttested ?? true);
      setThemeTrack(
        editingStory.themeTrackUrl
          ? {
              title: editingStory.themeTrackTitle || 'Son à thème',
              artist: editingStory.themeTrackArtist || '',
              mediaUrl: editingStory.themeTrackUrl,
              source: editingStory.themeTrackSource === 'device' ? 'device' : 'online',
            }
          : null
      );
      setSelectedCustomSalonId(editingStory.customSalonId ?? null);
      setTaggedMembers(
        (editingStory.storyFormat ?? 'confession') === 'roman'
          ? []
          : (editingStory.taggedMembers ?? [])
      );
      setTagSearch('');
      setShowDestinationPicker(false);
      setShowCoverPicker(Boolean(editingStory.coverUrl));
      setShowWritingExtras(false);
      setShowCharterDetails(false);
      if (editingStory.capsuleUnlockAt) {
        const d = editingStory.capsuleUnlockAt.toDate();
        const pad = (n: number) => String(n).padStart(2, '0');
        const localIso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        setCapsulePreset('custom');
        setCapsuleCustomLocal(localIso);
      } else {
        setCapsulePreset('none');
        setCapsuleCustomLocal('');
      }
      if (editingStory.riddleAnswerHash && editingStory.riddleQuestion) {
        setRiddleEnabled(true);
        setRiddleQuestion(editingStory.riddleQuestion);
        setRiddleHint(editingStory.riddleHint ?? '');
        setExistingRiddleHash(editingStory.riddleAnswerHash);
        setRiddleAnswer('');
      } else {
        setRiddleEnabled(false);
        setRiddleQuestion('');
        setRiddleHint('');
        setExistingRiddleHash('');
        setRiddleAnswer('');
      }
      setShowCapsuleDrawer(Boolean(editingStory.capsuleUnlockAt || editingStory.riddleAnswerHash));
      setShowChallengeDrawer(false);
      setExpressChallenge(null);
      setSprintRunning(false);
      setSprintSecondsLeft(600);
      setStep(2);
    } else {
      const nextTheme = initialTheme || 'creation';
      const initialCs = initialCustomSalonId
        ? customSalons.find((s) => s.salonId === initialCustomSalonId) ?? null
        : null;
      const resolvedScope: StoryScope = initialCs ? 'salon' : initialScope;
      const novels = myStories.filter((s) => s.storyFormat === 'roman');
      const nextFormat: StoryFormat = initialFormat ?? 'confession';
      const nextRomanMode: 'new' | 'append' =
        nextFormat === 'roman' && initialRomanMode === 'append' && novels.length > 0
          ? 'append'
          : 'new';
      const pickedNovel =
        (initialNovelId ? novels.find((n) => n.storyId === initialNovelId) : null) ??
        novels[0] ??
        null;

      setTheme(nextTheme);
      setStoryScope(resolvedScope);
      setStoryFormat(nextFormat);
      setRomanMode(nextRomanMode);
      setSelectedNovelId(pickedNovel?.storyId ?? null);
      setAppendSeriesStatus(
        pickedNovel?.seriesStatus === 'termine' ? 'termine' : 'en-cours'
      );
      setNovelGenre(isStrictNovelGenre(initialNovelGenre) ? initialNovelGenre : '');
      setCoverUrl('');
      setPlagiarismAttested(false);
      setReleaseCadence('hebdomadaire');
      setSeriesStatus('en-cours');
      setPromptQuestion(
        initialPrompt ??
          (initialCs
            ? initialCs.promptQuestion
            : resolvedScope === 'pelemele'
              ? ''
              : THEME_MAP[nextTheme].promptQuestion)
      );
      setTitle('');
      setContent(initialStarter ?? '');
      setExcerpt('');
      setChapterTitle('');
      setChapterContent('');
      setChapterNote('');
      setThemeTrack(null);
      setTaggedMembers([]);
      setTagSearch('');
      setSelectedCustomSalonId(initialCustomSalonId ?? null);
      setShowDestinationPicker(!initialCustomSalonId);
      setShowCoverPicker(false);
      setShowWritingExtras(false);
      setShowCharterDetails(false);
      setCapsulePreset('none');
      setCapsuleCustomLocal('');
      setRiddleEnabled(false);
      setRiddleQuestion('');
      setRiddleAnswer('');
      setRiddleHint('');
      setExistingRiddleHash('');
      setShowCapsuleDrawer(false);
      setShowChallengeDrawer(false);
      setExpressChallenge(null);
      setSprintRunning(false);
      setSprintSecondsLeft(600);
      setVisibility(initialCs?.visibility === 'private' ? 'private' : 'public');
      setIsAnonymous(false);
      const defaultSalonAge: AgeRating = initialCs?.minAge ?? 0;
      const defaultAdult = defaultSalonAge >= 18;
      setMinAge(defaultSalonAge);
      setIsMature(defaultSalonAge >= 16);
      setAdultCharterBypass(defaultAdult);
      setPreventionFlags(defaultAdult ? ['contenu_explicite'] : []);
      setMatureReason('');
      setCharterAttested(false);

      // Jump straight to writing when opened directly from a salon prompt/starter, genre leaderboard, or append chapter,
      // unless creating a new novel whose strict genre still needs to be chosen on Step 1.
      const needsStrictGenreChoice =
        nextFormat === 'roman' &&
        nextRomanMode === 'new' &&
        !isStrictNovelGenre(initialNovelGenre);
      const openedWithDirectContext =
        !needsStrictGenreChoice &&
        (Boolean(initialPrompt || initialStarter || initialCustomSalonId || initialNovelGenre) ||
          nextRomanMode === 'append');
      setStep(openedWithDirectContext ? 2 : 1);
    }
  }, [
    isOpen,
    editingStory,
    initialTheme,
    initialScope,
    initialPrompt,
    initialStarter,
    initialFormat,
    initialRomanMode,
    initialNovelId,
    initialNovelGenre,
    initialCustomSalonId,
  ]);

  useEffect(() => {
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  useEffect(() => {
    if (!isOpen || !sprintRunning) return;
    const timer = window.setInterval(() => {
      setSprintSecondsLeft((prev) => {
        if (prev <= 1) {
          setSprintRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, sprintRunning]);

  const plagiarismCheck = useMemo(() => {
    if (storyFormat !== 'roman') return null;
    const candidate = isAppendMode ? chapterContent : content;
    if (candidate.trim().length < 20) return null;
    return checkNovelPlagiarism({
      candidateText: candidate,
      candidateTitle: isAppendMode ? chapterTitle : title,
      currentAuthorId: authorId,
      existingStories: corpusStories,
      excludeStoryId: isAppendMode
        ? selectedNovel?.storyId ?? null
        : editingStory?.storyId ?? null,
    });
  }, [
    storyFormat,
    isAppendMode,
    chapterContent,
    content,
    chapterTitle,
    title,
    authorId,
    corpusStories,
    selectedNovel?.storyId,
    editingStory?.storyId,
  ]);

  if (!isOpen) return null;

  const activeTitleValue = isAppendMode ? chapterTitle : title;
  const activeContentValue = isAppendMode ? chapterContent : content;
  const minTitleLen = isAppendMode ? FIELD_LIMITS.chapterTitle.min : FIELD_LIMITS.title.min;
  const novelLengthEval = evaluateNovelChapterLength(activeContentValue);
  const confessionLengthEval = evaluateConfessionLength(content);
  const activeLengthOk =
    storyFormat === 'roman' ? novelLengthEval.ok : confessionLengthEval.ok;
  const isWritingReady =
    activeTitleValue.trim().length >= minTitleLen && activeLengthOk;

  const destinationSummaryLabel = (() => {
    if (isAppendMode && selectedNovel) {
      return `Chapitre ${(selectedNovel.chapterCount ?? 1) + 1} · ${selectedNovel.title}`;
    }
    if (editingStory?.customSalonId) {
      return editingStory.customSalonName || 'Salon communautaire';
    }
    if (selectedCustomSalon) {
      return selectedCustomSalon.name;
    }
    if (storyScope === 'pelemele') {
      return 'Hors salon (Pêle-mêle)';
    }
    const t = THEME_MAP[theme];
    return `Salon ${t.romanIndex} · ${t.shortSalonName}`;
  })();

  const handleThemeChange = (nextTheme: StoryThemeId) => {
    setTheme(nextTheme);
    if (!editingStory && !initialPrompt && !selectedCustomSalonId) {
      setPromptQuestion(THEME_MAP[nextTheme].promptQuestion);
    }
  };

  const handleCustomSalonSelect = (salonId: string) => {
    if (!salonId) {
      setSelectedCustomSalonId(null);
      setVisibility('public');
      setMinAge(0);
      setIsMature(false);
      setAdultCharterBypass(false);
      setPreventionFlags([]);
      if (!initialPrompt) {
        setPromptQuestion(THEME_MAP[theme].promptQuestion);
      }
      return;
    }
    const found = customSalons.find((s) => s.salonId === salonId);
    setSelectedCustomSalonId(salonId);
    if (found) {
      if (found.visibility === 'private') {
        setVisibility('private');
      }
      if (found.minAge) {
        setMinAge(found.minAge);
        if (found.minAge >= 16) setIsMature(true);
        if (found.minAge >= 18) {
          setAdultCharterBypass(true);
          setPreventionFlags((prev) => (prev.length > 0 ? prev : ['contenu_explicite']));
        }
      }
      if (!initialPrompt && found.promptQuestion) {
        setPromptQuestion(found.promptQuestion);
      }
    }
  };

  const enableAdult18Category = () => {
    setAdultCharterBypass(true);
    setMinAge(18);
    setIsMature(true);
    setPreventionFlags((prev) => (prev.length > 0 ? prev : ['contenu_explicite']));
    setBypassPromptHint(false);
    setError(null);
  };

  const disableAdult18Category = (nextMinAge: AgeRating = 0) => {
    const wasAdultBypass = adultCharterBypass;
    setAdultCharterBypass(false);
    setMinAge(nextMinAge);
    if (nextMinAge >= 16) {
      setIsMature(true);
    } else if (wasAdultBypass) {
      setIsMature(false);
      setPreventionFlags([]);
    }
    setBypassPromptHint(false);
  };

  const togglePreventionFlag = (flagId: AdultPreventionFlagId) => {
    setPreventionFlags((prev) =>
      prev.includes(flagId) ? prev.filter((item) => item !== flagId) : [...prev, flagId]
    );
  };

  const handleInsertStarter = () => {
    const starter = THEME_MAP[theme].starterSentence;
    if (!content.trim()) {
      setContent(`${starter} `);
    } else if (!content.includes(starter)) {
      setContent(`${content.trimEnd()}\n\n${starter} `);
    }
  };

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCoverError(null);
    setCoverUploadBusy(true);
    try {
      const compressed = await compressNovelCover(file, authorId);
      setCoverUrl(compressed);
    } catch (err) {
      setCoverError(
        err instanceof Error ? err.message : 'Impossible de charger cette couverture.'
      );
    } finally {
      setCoverUploadBusy(false);
    }
  };

  const handleGoToStep = (target: ComposerStep) => {
    setError(null);
    setBypassPromptHint(false);
    if (
      target >= 2 &&
      !isAppendMode &&
      storyFormat === 'roman' &&
      !isStrictNovelGenre(novelGenre)
    ) {
      setError(
        'Veuillez choisir obligatoirement un type de roman précis (Drame, Romance, Contemporain, Historique, Fantastique, Polar, Poème ou Essai).'
      );
      setStep(1);
      return;
    }
    if (target === 3) {
      if (activeTitleValue.trim().length < minTitleLen) {
        setError(
          isAppendMode
            ? 'Donnez un titre d’au moins 2 caractères à ce chapitre.'
            : 'Donnez un titre d’au moins 3 caractères à votre récit.'
        );
        setStep(2);
        return;
      }
      if (!activeLengthOk) {
        setError(
          storyFormat === 'roman' ? novelLengthEval.message : confessionLengthEval.message
        );
        setStep(2);
        return;
      }
      const effectiveBypass = isAppendMode
        ? Boolean(selectedNovel?.adultCharterBypass || (selectedNovel?.minAge ?? 0) >= 18)
        : adultCharterBypass;
      const hygiene = checkLocalContentHygiene(activeContentValue, {
        label: storyFormat === 'roman' ? 'Ce chapitre' : 'Votre confession',
        minWords: storyFormat === 'roman' ? 200 : 12,
        strictSentenceQuality: true,
        allowAdultBypass: effectiveBypass,
      });
      if (!hygiene.ok) {
        setBypassPromptHint(
          Boolean(hygiene.bypassableByAdult18 && !effectiveBypass && !isAppendMode)
        );
        setError(hygiene.reason ?? 'Veuillez vérifier la qualité et le respect de votre texte.');
        setStep(2);
        return;
      }
    }
    setStep(target);
  };

  const handleNextStep = () => {
    if (step === 1) {
      if (!isAppendMode && storyFormat === 'roman' && !isStrictNovelGenre(novelGenre)) {
        setError(
          'Veuillez choisir obligatoirement un type de roman précis (Drame, Romance, Contemporain, Historique, Fantastique, Polar, Poème ou Essai).'
        );
        return;
      }
      setError(null);
      setStep(2);
      return;
    }
    if (step === 2) {
      handleGoToStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBypassPromptHint(false);

    if (step < 3) {
      handleNextStep();
      return;
    }

    if (isAppendMode && selectedNovel) {
      const novelAdultBypass = Boolean(
        selectedNovel.adultCharterBypass || (selectedNovel.minAge ?? 0) >= 18
      );
      if (chapterTitle.trim().length < FIELD_LIMITS.chapterTitle.min) {
        setError('Donnez un titre d’au moins 2 caractères à ce chapitre.');
        setStep(2);
        return;
      }
      const chapLength = evaluateNovelChapterLength(chapterContent);
      if (!chapLength.ok) {
        setError(chapLength.message);
        setStep(2);
        return;
      }
      const chapHygiene = checkLocalContentHygiene(chapterContent, {
        label: 'Ce chapitre',
        minWords: 200,
        strictSentenceQuality: true,
        allowAdultBypass: novelAdultBypass,
      });
      if (!chapHygiene.ok) {
        setError(chapHygiene.reason ?? 'Veuillez vérifier la rédaction de ce chapitre.');
        setStep(2);
        return;
      }
      if (!charterAttested) {
        setError(
          'Veuillez accepter la charte anti-haine et de respect de Lisière avant de publier.'
        );
        return;
      }
      if (!plagiarismAttested) {
        setError(
          'Veuillez confirmer la charte anti-plagiat en certifiant que ce chapitre est une œuvre originale.'
        );
        return;
      }
      if (plagiarismCheck?.isSuspicious && !plagiarismCheck.matchedIsOwnStory) {
        setError(
          `Publication bloquée : une similitude très élevée (${plagiarismCheck.similarityPercent} %) a été détectée avec « ${plagiarismCheck.matchedStoryTitle} ». Publiez uniquement un texte original.`
        );
        return;
      }

      setSubmitting(true);
      setBotCheckBusy(true);
      try {
        const verdict = await runAutomatedContentBotGuard({
          kind: 'chapter',
          title: chapterTitle,
          text: chapterContent,
          declaredMinAge: novelAdultBypass ? 18 : (selectedNovel.minAge ?? 0),
          isMature: Boolean(selectedNovel.isMature || novelAdultBypass),
          allowAdultBypass: novelAdultBypass,
        });
        setBotCheckBusy(false);

        if (!verdict.allowed) {
          setError(
            verdict.blockedReason ||
              verdict.botNotice ||
              'Ce chapitre a été bloqué par le bot de régulation Lisière.'
          );
          return;
        }

        const nextNum = (selectedNovel.chapterCount ?? 1) + 1;
        await addStoryChapter({
          story: selectedNovel,
          authorId,
          chapterNumber: nextNum,
          title: chapterTitle,
          content: chapterContent,
          authorNote: chapterNote,
          nextSeriesStatus: appendSeriesStatus,
          ...(themeTrack?.mediaUrl
            ? {
                themeTrackTitle: themeTrack.title,
                themeTrackArtist: themeTrack.artist,
                themeTrackUrl: themeTrack.mediaUrl,
                themeTrackSource: themeTrack.source,
              }
            : {}),
        });
        if (onChapterSaved) {
          onChapterSaved(selectedNovel);
        } else {
          onSaved(
            selectedNovel.storyId,
            selectedNovel.visibility,
            selectedNovel.theme,
            selectedNovel.customSalonId ?? null,
            selectedNovel.storyScope
          );
        }
        onClose();
      } catch (err) {
        setError(
          formatFriendlyFirestoreError(
            err,
            'Impossible d’ajouter ce chapitre pour le moment.'
          )
        );
      } finally {
        setBotCheckBusy(false);
        setSubmitting(false);
      }
      return;
    }

    if (title.trim().length < FIELD_LIMITS.title.min) {
      setError('Donnez un titre d’au moins 3 caractères à votre récit.');
      setStep(2);
      return;
    }

    const titleHygiene = checkLocalContentHygiene(title, {
      label: 'Le titre',
      minWords: 1,
      strictSentenceQuality: false,
      allowAdultBypass: adultCharterBypass,
    });
    if (!titleHygiene.ok) {
      setBypassPromptHint(Boolean(titleHygiene.bypassableByAdult18 && !adultCharterBypass));
      setError(titleHygiene.reason ?? 'Veuillez choisir un titre conforme à la charte.');
      setStep(2);
      return;
    }

    if (!activeLengthOk) {
      setError(
        storyFormat === 'roman' ? novelLengthEval.message : confessionLengthEval.message
      );
      setStep(2);
      return;
    }

    const bodyHygiene = checkLocalContentHygiene(content, {
      label: storyFormat === 'roman' ? 'Ce chapitre' : 'Votre confession',
      minWords: storyFormat === 'roman' ? 200 : 12,
      strictSentenceQuality: true,
      allowAdultBypass: adultCharterBypass,
    });
    if (!bodyHygiene.ok) {
      setBypassPromptHint(Boolean(bodyHygiene.bypassableByAdult18 && !adultCharterBypass));
      setError(bodyHygiene.reason ?? 'Veuillez relire votre texte avant publication.');
      setStep(2);
      return;
    }

    if (!charterAttested) {
      setError(
        adultCharterBypass
          ? 'Veuillez confirmer la mention de prévention et les limites de sécurité de la catégorie +18 · Public avisé.'
          : 'Veuillez confirmer votre engagement envers la charte anti-haine et de bienveillance de Lisière.'
      );
      return;
    }

    if (storyFormat === 'roman') {
      if (!isStrictNovelGenre(novelGenre)) {
        setError(
          'Veuillez choisir obligatoirement un type de roman précis avant de publier.'
        );
        setStep(1);
        return;
      }
      const trimmedCover = coverUrl.trim();
      if (
        trimmedCover &&
        !(
          (trimmedCover.length >= 8 && /^https?:\/\/[^\s<>"'`]+$/i.test(trimmedCover)) ||
          (trimmedCover.length >= 22 &&
            /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmedCover))
        )
      ) {
        setCoverError(
          'Le lien de couverture doit commencer par https:// (sans espace) ou provenir d’un fichier image importé.'
        );
        setError(
          'Le lien de couverture du roman est invalide. Corrigez-le à l’étape 1 ou retirez-le.'
        );
        setShowCoverPicker(true);
        setStep(1);
        return;
      }
      if (!plagiarismAttested) {
        setError(
          'Veuillez accepter la charte anti-plagiat des romans avant de publier ou d’enregistrer.'
        );
        return;
      }
      if (plagiarismCheck?.isSuspicious && !plagiarismCheck.matchedIsOwnStory) {
        setError(
          `Publication bloquée par la protection anti-plagiat : ${plagiarismCheck.similarityPercent} % de passages identiques avec « ${plagiarismCheck.matchedStoryTitle} ».`
        );
        return;
      }
    }

    setSubmitting(true);
    setBotCheckBusy(true);
    try {
      const verdict = await runAutomatedContentBotGuard({
        kind: 'story',
        title,
        text: content,
        declaredMinAge: adultCharterBypass ? 18 : minAge,
        isMature: Boolean(isMature || adultCharterBypass),
        allowAdultBypass: adultCharterBypass,
      });
      setBotCheckBusy(false);

      if (!verdict.allowed) {
        setError(
          verdict.blockedReason ||
            verdict.botNotice ||
            'Ce récit ne respecte pas les règles de publication de Lisière.'
        );
        return;
      }

      const finalMinAge = (
        adultCharterBypass ? 18 : Math.max(minAge, verdict.recommendedMinAge ?? 0)
      ) as AgeRating;
      const finalAdultBypass = Boolean(adultCharterBypass || finalMinAge >= 18);
      const finalIsMature = Boolean(
        finalAdultBypass || isMature || verdict.isMature || finalMinAge >= 16
      );
      const finalMatureReason = matureReason.trim() || verdict.matureReason || '';
      const normalizedFlags = sanitizePreventionFlags(preventionFlags);
      const finalPreventionFlags: AdultPreventionFlagId[] =
        normalizedFlags.length > 0
          ? normalizedFlags
          : finalAdultBypass
            ? ['contenu_explicite']
            : [];

      const effectiveVisibility: StoryVisibility = isPrivateCustomSalon ? 'private' : visibility;
      const customSalonTarget =
        !editingStory && storyScope === 'salon' && selectedCustomSalon
          ? {
              salonId: selectedCustomSalon.salonId,
              name: selectedCustomSalon.name,
              visibility: selectedCustomSalon.visibility,
            }
          : null;
      const effectiveScope: StoryScope = customSalonTarget ? 'salon' : storyScope;

      let capsuleUnlockAtValue: Date | null = null;
      if (capsulePreset === '1d') {
        capsuleUnlockAtValue = new Date(Date.now() + 24 * 60 * 60 * 1000);
      } else if (capsulePreset === '7d') {
        capsuleUnlockAtValue = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      } else if (capsulePreset === '30d') {
        capsuleUnlockAtValue = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      } else if (capsulePreset === 'custom') {
        if (!capsuleCustomLocal) {
          setBotCheckBusy(false);
          setSubmitting(false);
          setError('Veuillez choisir la date et l’heure d’ouverture de la capsule temporelle.');
          setShowCapsuleDrawer(true);
          return;
        }
        const parsedDate = new Date(capsuleCustomLocal);
        if (Number.isNaN(parsedDate.getTime())) {
          setBotCheckBusy(false);
          setSubmitting(false);
          setError('La date d’ouverture de la capsule est invalide.');
          setShowCapsuleDrawer(true);
          return;
        }
        if (!editingStory && parsedDate.getTime() <= Date.now() + 60_000) {
          setBotCheckBusy(false);
          setSubmitting(false);
          setError('La date d’ouverture d’une capsule temporelle doit être dans le futur.');
          setShowCapsuleDrawer(true);
          return;
        }
        capsuleUnlockAtValue = parsedDate;
      }

      let finalRiddleQuestion = '';
      let finalRiddleHint = '';
      let finalRiddleAnswerHash = '';
      if (riddleEnabled) {
        if (riddleQuestion.trim().length < FIELD_LIMITS.riddleQuestion.min) {
          setBotCheckBusy(false);
          setSubmitting(false);
          setError(
            `Veuillez rédiger une question d’énigme d’au moins ${FIELD_LIMITS.riddleQuestion.min} caractères.`
          );
          setShowCapsuleDrawer(true);
          return;
        }
        if (riddleAnswer.trim()) {
          finalRiddleAnswerHash = await hashRiddleAnswer(riddleAnswer);
        } else if (existingRiddleHash) {
          finalRiddleAnswerHash = existingRiddleHash;
        } else {
          setBotCheckBusy(false);
          setSubmitting(false);
          setError('Veuillez indiquer la réponse secrète permettant d’ouvrir ce message.');
          setShowCapsuleDrawer(true);
          return;
        }
        finalRiddleQuestion = riddleQuestion.trim();
        finalRiddleHint = riddleHint.trim();
      }

      const payload = {
        title,
        excerpt,
        content,
        theme,
        storyScope: effectiveScope,
        customSalon: customSalonTarget,
        storyFormat,
        novelGenre:
          storyFormat === 'roman' && isStrictNovelGenre(novelGenre)
            ? (novelGenre as StrictNovelGenre)
            : undefined,
        coverUrl: storyFormat === 'roman' ? coverUrl : '',
        plagiarismAttested: storyFormat === 'roman' ? plagiarismAttested : undefined,
        releaseCadence: storyFormat === 'confession' ? 'unique' : releaseCadence,
        seriesStatus: storyFormat === 'confession' ? 'complet' : seriesStatus,
        promptQuestion,
        visibility: effectiveVisibility,
        isAnonymous,
        minAge: finalMinAge,
        isMature: finalIsMature,
        adultCharterBypass: finalAdultBypass,
        preventionFlags: finalPreventionFlags,
        matureReason: finalMatureReason,
        charterAttested: true,
        themeTrackTitle: themeTrack?.mediaUrl ? themeTrack.title : '',
        themeTrackArtist: themeTrack?.mediaUrl ? themeTrack.artist : '',
        themeTrackUrl: themeTrack?.mediaUrl ? themeTrack.mediaUrl : '',
        themeTrackSource: themeTrack?.mediaUrl ? themeTrack.source : ('online' as const),
        taggedMembers: storyFormat === 'roman' ? [] : taggedMembers,
        capsuleUnlockAt: capsuleUnlockAtValue,
        riddleQuestion: finalRiddleQuestion,
        riddleHint: finalRiddleHint,
        riddleAnswerHash: finalRiddleAnswerHash,
      };
      if (editingStory) {
        if (editingStory.authorId !== authorId) {
          setError(
            'Ce récit appartient à un autre compte Google. Fermez cette fenêtre puis reconnectez-vous avec le compte auteur pour le modifier.'
          );
          return;
        }
        await updateStory(editingStory.storyId, authorName, payload);
        onSaved(
          editingStory.storyId,
          effectiveVisibility,
          theme,
          editingStory.customSalonId ?? null,
          effectiveScope
        );
      } else {
        const createdId = await createStory(authorId, authorName, payload);
        onSaved(
          createdId,
          effectiveVisibility,
          theme,
          customSalonTarget?.salonId ?? null,
          effectiveScope
        );
      }
      onClose();
    } catch (err) {
      setError(
        formatFriendlyFirestoreError(
          err,
          'Impossible d’enregistrer votre récit pour le moment.'
        )
      );
    } finally {
      setBotCheckBusy(false);
      setSubmitting(false);
    }
  };

  const readingMinutes = estimateReadingMinutes(activeContentValue);

  const stepsMeta: Array<{ id: ComposerStep; shortLabel: string; done: boolean }> = [
    { id: 1, shortLabel: '1. Cadre & lieu', done: step > 1 },
    { id: 2, shortLabel: '2. Écriture', done: isWritingReady },
    {
      id: 3,
      shortLabel: '3. Publication',
      done: isWritingReady && charterAttested && (storyFormat !== 'roman' || plagiarismAttested),
    },
  ];

  const composerTheme = (() => {
    if (storyFormat === 'roman') {
      return {
        canvas:
          'bg-[#F3F6FA] dark:bg-[#121722] text-stone-900 dark:text-stone-100 border-[#CBD6E6] dark:border-[#243249]',
        header:
          'bg-[#FAFBFD] dark:bg-[#0E131D] border-[#CBD6E6] dark:border-[#243249]',
        footer:
          'bg-[#FAFBFD] dark:bg-[#0E131D] border-[#CBD6E6] dark:border-[#243249]',
        rail: 'bg-[#E6ECF5] dark:bg-[#1B2436]',
        primaryBtn:
          'bg-[#1B365D] dark:bg-[#3B629B] hover:bg-[#132744] dark:hover:bg-[#2F5082]',
      };
    }
    if (storyScope === 'pelemele' && !selectedCustomSalon) {
      return {
        canvas:
          'bg-[#FAF8F2] dark:bg-[#191713] text-stone-900 dark:text-stone-100 border-[#E2D9C8] dark:border-[#342E24]',
        header:
          'bg-[#FFFDF9] dark:bg-[#14120F] border-[#E2D9C8] dark:border-[#342E24]',
        footer:
          'bg-[#FFFDF9] dark:bg-[#14120F] border-[#E2D9C8] dark:border-[#342E24]',
        rail: 'bg-stone-200/70 dark:bg-stone-800',
        primaryBtn:
          'bg-[#57493A] dark:bg-sky-700 hover:bg-[#43372B] dark:hover:bg-sky-600',
      };
    }
    if (selectedCustomSalon) {
      const toneMap = {
        ink: {
          canvas: 'bg-[#F4F7FB] dark:bg-[#131822] text-stone-900 dark:text-stone-100 border-[#CBD6E6] dark:border-[#24324A]',
          header: 'bg-[#FAFCFF] dark:bg-[#10151E] border-[#CBD6E6] dark:border-[#24324A]',
          footer: 'bg-[#FAFCFF] dark:bg-[#10151E] border-[#CBD6E6] dark:border-[#24324A]',
          rail: 'bg-[#E5ECF6] dark:bg-[#1B2435]',
          primaryBtn: 'bg-[#1B365D] dark:bg-[#3B629B] hover:bg-[#132744] dark:hover:bg-[#2F5082]',
        },
        ochre: {
          canvas: 'bg-[#FCF8EE] dark:bg-[#1D1912] text-stone-900 dark:text-stone-100 border-[#E8D8B2] dark:border-[#3A3020]',
          header: 'bg-[#FFFDF7] dark:bg-[#18140E] border-[#E8D8B2] dark:border-[#3A3020]',
          footer: 'bg-[#FFFDF7] dark:bg-[#18140E] border-[#E8D8B2] dark:border-[#3A3020]',
          rail: 'bg-[#F3E9D0] dark:bg-[#292217]',
          primaryBtn: 'bg-[#8C4D0E] dark:bg-sky-700 hover:bg-[#703D0A] dark:hover:bg-sky-600',
        },
        terracotta: {
          canvas: 'bg-[#FDF4F1] dark:bg-[#1E1413] text-stone-900 dark:text-stone-100 border-[#EAD0C7] dark:border-[#3F2522]',
          header: 'bg-[#FFF9F7] dark:bg-[#18100F] border-[#EAD0C7] dark:border-[#3F2522]',
          footer: 'bg-[#FFF9F7] dark:bg-[#18100F] border-[#EAD0C7] dark:border-[#3F2522]',
          rail: 'bg-[#F5E0DA] dark:bg-[#2B1B19]',
          primaryBtn: 'bg-[#9A3B29] dark:bg-rose-700 hover:bg-[#7D2E20] dark:hover:bg-rose-600',
        },
        sage: {
          canvas: 'bg-[#F0F7F3] dark:bg-[#111D19] text-stone-900 dark:text-stone-100 border-[#C6DDD1] dark:border-[#223A31]',
          header: 'bg-[#F8FCFA] dark:bg-[#0E1814] border-[#C6DDD1] dark:border-[#223A31]',
          footer: 'bg-[#F8FCFA] dark:bg-[#0E1814] border-[#C6DDD1] dark:border-[#223A31]',
          rail: 'bg-[#DCECE3] dark:bg-[#192B24]',
          primaryBtn: 'bg-[#1F5C48] dark:bg-emerald-700 hover:bg-[#174637] dark:hover:bg-emerald-600',
        },
        sand: {
          canvas: 'bg-[#FBF8F2] dark:bg-[#1A1814] text-stone-900 dark:text-stone-100 border-[#E2D9CA] dark:border-[#332E26]',
          header: 'bg-white dark:bg-[#151310] border-[#E2D9CA] dark:border-[#332E26]',
          footer: 'bg-white dark:bg-[#151310] border-[#E2D9CA] dark:border-[#332E26]',
          rail: 'bg-stone-200/75 dark:bg-stone-800',
          primaryBtn: 'bg-[#57493A] dark:bg-sky-700 hover:bg-[#43372B] dark:hover:bg-sky-600',
        },
      };
      return toneMap[selectedCustomSalon.accentTone] ?? toneMap.ink;
    }
    const salonMap: Record<
      StoryThemeId,
      { canvas: string; header: string; footer: string; rail: string; primaryBtn: string }
    > = {
      creation: {
        canvas: 'bg-[#F3F6FA] dark:bg-[#121822] text-stone-900 dark:text-stone-100 border-[#CBD6E6] dark:border-[#24324A]',
        header: 'bg-[#FAFCFF] dark:bg-[#0E131C] border-[#CBD6E6] dark:border-[#24324A]',
        footer: 'bg-[#FAFCFF] dark:bg-[#0E131C] border-[#CBD6E6] dark:border-[#24324A]',
        rail: 'bg-[#E5ECF6] dark:bg-[#1A2436]',
        primaryBtn: 'bg-[#1B365D] dark:bg-[#3B629B] hover:bg-[#132744] dark:hover:bg-[#2F5082]',
      },
      rencontres: {
        canvas: 'bg-[#FCF7EE] dark:bg-[#1D1811] text-stone-900 dark:text-stone-100 border-[#EAD7B6] dark:border-[#3A2F1F]',
        header: 'bg-[#FFFDF8] dark:bg-[#18140D] border-[#EAD7B6] dark:border-[#3A2F1F]',
        footer: 'bg-[#FFFDF8] dark:bg-[#18140D] border-[#EAD7B6] dark:border-[#3A2F1F]',
        rail: 'bg-[#F4E8D2] dark:bg-[#2A2217]',
        primaryBtn: 'bg-[#8C4D0E] dark:bg-sky-700 hover:bg-[#6E3C0A] dark:hover:bg-sky-600',
      },
      solitudes: {
        canvas: 'bg-[#F7F4FA] dark:bg-[#17141F] text-stone-900 dark:text-stone-100 border-[#DDD3EA] dark:border-[#2E2740]',
        header: 'bg-[#FCFAFF] dark:bg-[#121019] border-[#DDD3EA] dark:border-[#2E2740]',
        footer: 'bg-[#FCFAFF] dark:bg-[#121019] border-[#DDD3EA] dark:border-[#2E2740]',
        rail: 'bg-[#EAE2F4] dark:bg-[#221D30]',
        primaryBtn: 'bg-[#4E3872] dark:bg-violet-600 hover:bg-[#3D2B5A] dark:hover:bg-violet-500',
      },
      'premiers-elans': {
        canvas: 'bg-[#FDF5F3] dark:bg-[#1E1414] text-stone-900 dark:text-stone-100 border-[#ECCFC9] dark:border-[#3C2524]',
        header: 'bg-[#FFFAF9] dark:bg-[#181010] border-[#ECCFC9] dark:border-[#3C2524]',
        footer: 'bg-[#FFFAF9] dark:bg-[#181010] border-[#ECCFC9] dark:border-[#3C2524]',
        rail: 'bg-[#F5E2DE] dark:bg-[#2B1C1B]',
        primaryBtn: 'bg-[#8F3A2B] dark:bg-rose-700 hover:bg-[#722D21] dark:hover:bg-rose-600',
      },
      quotidien: {
        canvas: 'bg-[#F2F7F4] dark:bg-[#111C18] text-stone-900 dark:text-stone-100 border-[#C9DED2] dark:border-[#223930]',
        header: 'bg-[#F9FCFA] dark:bg-[#0E1713] border-[#C9DED2] dark:border-[#223930]',
        footer: 'bg-[#F9FCFA] dark:bg-[#0E1713] border-[#C9DED2] dark:border-[#223930]',
        rail: 'bg-[#E0EDE5] dark:bg-[#192A23]',
        primaryBtn: 'bg-[#215A46] dark:bg-emerald-700 hover:bg-[#184535] dark:hover:bg-emerald-600',
      },
      faq: {
        canvas: 'bg-[#FBF8F1] dark:bg-[#1A1711] text-stone-900 dark:text-stone-100 border-[#E6DAC2] dark:border-[#362F21]',
        header: 'bg-[#FFFDF9] dark:bg-[#15120D] border-[#E6DAC2] dark:border-[#362F21]',
        footer: 'bg-[#FFFDF9] dark:bg-[#15120D] border-[#E6DAC2] dark:border-[#362F21]',
        rail: 'bg-[#EFE6D4] dark:bg-[#262016]',
        primaryBtn: 'bg-[#6F5328] dark:bg-sky-700 hover:bg-[#57401E] dark:hover:bg-sky-600',
      },
    };
    return salonMap[theme] ?? salonMap.creation;
  })();

  const composerKicker = editingStory
    ? 'Modifier un texte'
    : isAppendMode
      ? 'Suite de roman'
      : 'Table d’écriture';
  const composerTitle = editingStory
    ? 'Relire et ajuster votre publication'
    : isAppendMode
      ? 'Ajouter un chapitre'
      : 'Publier une confession ou un roman';

  return (
    <AppModal
      open={isOpen}
      onClose={onClose}
      asForm
      onSubmit={handleSubmit}
      size="3xl"
      fullHeightOnMobile
      disableClose={submitting}
      titleId="composer-title"
      closeLabel="Fermer la table d’écriture"
      kicker={composerKicker}
      title={composerTitle}
      subtitle={`${destinationSummaryLabel} · ${
        storyFormat === 'roman' ? 'Format roman' : 'Format confession'
      }`}
      bodyRef={scrollBodyRef}
      canvasClassName={composerTheme.canvas}
      headerClassName={composerTheme.header}
      footerClassName={composerTheme.footer}
      bodyClassName="px-4 sm:px-6 py-5 space-y-5"
      headerExtra={
        <nav
          aria-label="Étapes de publication"
          className={`grid grid-cols-3 gap-1.5 p-1 rounded-xl ${composerTheme.rail}`}
        >
          {stepsMeta.map((item) => {
            const isCurrent = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleGoToStep(item.id)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 truncate ${
                  isCurrent
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm font-semibold'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                {item.done && !isCurrent && (
                  <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
                <span className="truncate">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          {step === 1 ? (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-3.5 py-2 text-sm font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 transition-colors whitespace-nowrap rounded-xl"
            >
              Annuler
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleGoToStep((step - 1) as ComposerStep)}
              className="min-h-[42px] px-4 py-2 text-sm font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 rounded-xl hover:bg-stone-200 dark:hover:bg-stone-700 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Précédent</span>
            </button>
          )}

          <div className="flex items-center gap-2.5">
            {step < 3 ? (
              <button
                type="button"
                onClick={handleNextStep}
                className={`min-h-[42px] px-5 py-2 text-sm font-semibold text-white rounded-xl transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm ${composerTheme.primaryBtn}`}
              >
                <span>{step === 1 ? 'Passer à l’écriture' : 'Options & publication'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className={`min-h-[42px] px-5 py-2 text-sm font-semibold text-white rounded-xl disabled:opacity-60 transition-colors whitespace-nowrap shadow-sm ${composerTheme.primaryBtn}`}
              >
                {submitting
                  ? botCheckBusy
                    ? 'Vérification par le bot…'
                    : 'Enregistrement…'
                  : isAppendMode
                    ? `Publier le chapitre ${(selectedNovel?.chapterCount ?? 1) + 1}`
                    : editingStory
                      ? 'Enregistrer'
                      : isPrivateCustomSalon
                        ? 'Publier en privé'
                        : visibility === 'public'
                          ? 'Publier dans le salon'
                          : 'Garder dans mon carnet'}
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* STEP 1: FORMAT & DESTINATION */}
      {step === 1 && (
        <div className="space-y-5">
          {/* 01 · Format Selector */}
          <div className="space-y-2.5">
            <span className="block text-[11px] uppercase tracking-widest font-semibold text-stone-600 dark:text-stone-300">
              01 · Format d’écriture
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'confession', icon: Feather },
                      { id: 'roman', icon: BookOpen },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = storyFormat === item.id;
                    const meta = STORY_FORMAT_LABELS[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setStoryFormat(item.id);
                          setError(null);
                        }}
                        className={`text-left p-3.5 rounded-md border transition-colors ${
                          active
                            ? 'bg-white dark:bg-stone-900 border-[#1B365D] dark:border-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                            : 'bg-white/70 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <Icon
                            className={`w-4 h-4 ${active ? 'text-[#1B365D] dark:text-[#93B4E2]' : 'text-stone-500 dark:text-stone-400'}`}
                          />
                          <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">{meta.label}</span>
                        </div>
                        <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">{meta.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Existing Novels Toggle */}
              {!editingStory && storyFormat === 'roman' && myNovels.length > 0 && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Vous avez déjà {myNovels.length} roman{myNovels.length > 1 ? 's' : ''} :
                    </span>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-md">
                      <button
                        type="button"
                        onClick={() => {
                          setRomanMode('new');
                          setError(null);
                        }}
                        className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded transition-colors inline-flex items-center justify-center gap-1.5 ${
                          romanMode === 'new'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nouveau</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRomanMode('append');
                          if (!selectedNovelId && myNovels[0]) {
                            setSelectedNovelId(myNovels[0].storyId);
                            setAppendSeriesStatus(
                              myNovels[0].seriesStatus === 'termine' ? 'termine' : 'en-cours'
                            );
                          }
                          setError(null);
                        }}
                        className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded transition-colors inline-flex items-center justify-center gap-1.5 ${
                          romanMode === 'append'
                            ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Chapitre suivant</span>
                      </button>
                    </div>
                  </div>

                  {romanMode === 'append' && (
                    <div className="space-y-2 pt-1">
                      <span className="block text-xs text-stone-600 dark:text-stone-400">
                        Choisissez le roman à poursuivre :
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {myNovels.map((novel) => {
                          const active = selectedNovel?.storyId === novel.storyId;
                          const genreLabel = novel.novelGenre
                            ? NOVEL_GENRE_LABELS[novel.novelGenre]
                            : null;
                          const statusLabel =
                            SERIES_STATUS_LABELS[novel.seriesStatus ?? 'en-cours'];
                          return (
                            <button
                              key={novel.storyId}
                              type="button"
                              onClick={() => {
                                setSelectedNovelId(novel.storyId);
                                setAppendSeriesStatus(
                                  novel.seriesStatus === 'termine' ? 'termine' : 'en-cours'
                                );
                              }}
                              className={`text-left p-2.5 rounded-md border flex items-center gap-3 transition-colors ${
                                active
                                  ? 'bg-[#F3F6FA] dark:bg-[#1B365D]/25 border-[#1B365D] dark:border-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                                  : 'bg-[#FBF9F5] dark:bg-stone-950 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
                              }`}
                            >
                              <NovelCoverArt
                                coverUrl={novel.coverUrl}
                                title={novel.title}
                                genre={novel.novelGenre}
                                size="xs"
                                showFallbackWhenMissing={true}
                              />
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <p className="font-display text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                                  {novel.title}
                                </p>
                                <p className="text-[11px] text-stone-600 dark:text-stone-400 truncate tabular-nums">
                                  {novel.chapterCount ?? 1} chap. · {statusLabel}
                                  {genreLabel ? ` · ${genreLabel}` : ''}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 02 · Destination Selector (for new story / editing) */}
              {!isAppendMode && (
                <div className="space-y-3">
                  <span className="block text-[11px] uppercase tracking-widest font-semibold text-stone-600 dark:text-stone-300">
                    02 · Lieu de publication
                  </span>

                  {editingStory?.customSalonId ? (
                    <div className="px-4 py-3 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md text-xs text-stone-700 dark:text-stone-300 flex items-center gap-2">
                      {editingStory.customSalonVisibility === 'private' ? (
                        <Lock className="w-3.5 h-3.5 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                      )}
                      <span>
                        Salon communautaire : <strong>{editingStory.customSalonName}</strong>
                      </span>
                    </div>
                  ) : selectedCustomSalon && !showDestinationPicker ? (
                    (() => {
                      const pal =
                        ACCENT_TONE_PALETTES[selectedCustomSalon.accentTone] ??
                        ACCENT_TONE_PALETTES.ink;
                      return (
                        <div
                          style={{ backgroundColor: pal.softBg, borderColor: pal.borderTint }}
                          className="p-4 border rounded-md flex items-center justify-between gap-4 dark:brightness-95"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {sanitizeMediaUrl(selectedCustomSalon.avatarUrl) && (
                              <img
                                src={sanitizeMediaUrl(selectedCustomSalon.avatarUrl)}
                                alt={selectedCustomSalon.name}
                                className="w-10 h-10 rounded-md object-cover border border-stone-200 shrink-0"
                              />
                            )}
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p
                                  style={{ color: pal.textAccent }}
                                  className="text-xs font-semibold inline-flex items-center gap-1.5"
                                >
                                  {selectedCustomSalon.visibility === 'private' ? (
                                    <>
                                      <Lock className="w-3.5 h-3.5 shrink-0" />
                                      <span>Salon privé</span>
                                    </>
                                  ) : (
                                    <>
                                      <Globe className="w-3.5 h-3.5 shrink-0" />
                                      <span>Salon public communautaire</span>
                                    </>
                                  )}
                                </p>
                                <MatureContentBadge minAge={selectedCustomSalon.minAge} compact />
                              </div>
                              <p className="font-display text-lg font-medium text-stone-900 dark:text-stone-100 truncate">
                                {selectedCustomSalon.name}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowDestinationPicker(true)}
                            className="text-xs font-medium text-stone-700 dark:text-stone-300 hover:underline shrink-0"
                          >
                            Changer
                          </button>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setStoryScope('salon');
                            if (!editingStory && !initialPrompt && !selectedCustomSalonId) {
                              setPromptQuestion(THEME_MAP[theme].promptQuestion);
                            }
                          }}
                          className={`text-left p-3.5 rounded-md border transition-colors ${
                            storyScope === 'salon' || Boolean(selectedCustomSalonId)
                              ? 'bg-white dark:bg-stone-900 border-[#1B365D] dark:border-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                              : 'bg-white/70 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-0.5">
                            <Globe
                              className={`w-4 h-4 ${
                                storyScope === 'salon' || Boolean(selectedCustomSalonId)
                                  ? 'text-[#1B365D] dark:text-[#93B4E2]'
                                  : 'text-stone-500 dark:text-stone-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                              Dans un salon thématique
                            </span>
                          </div>
                          <p className="text-xs text-stone-600 dark:text-stone-400">
                            Publier dans l’un des 6 salons Lisière ou un salon communautaire.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setStoryScope('pelemele');
                            setSelectedCustomSalonId(null);
                            if (!editingStory && !initialPrompt) {
                              setPromptQuestion('');
                            }
                          }}
                          className={`text-left p-3.5 rounded-md border transition-colors ${
                            storyScope === 'pelemele' && !selectedCustomSalonId
                              ? 'bg-white dark:bg-stone-900 border-[#1B365D] dark:border-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                              : 'bg-white/70 dark:bg-stone-900/60 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
                          }`}
                        >
                          <div className="flex items-center gap-2 mb-0.5">
                            <Compass
                              className={`w-4 h-4 ${
                                storyScope === 'pelemele' && !selectedCustomSalonId
                                  ? 'text-[#1B365D] dark:text-[#93B4E2]'
                                  : 'text-stone-500 dark:text-stone-400'
                              }`}
                            />
                            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                              Hors salon (Pêle-mêle)
                            </span>
                          </div>
                          <p className="text-xs text-stone-600 dark:text-stone-400">
                            Visible directement dans la bibliothèque ouverte pour tous.
                          </p>
                        </button>
                      </div>

                      {(storyScope === 'salon' || Boolean(selectedCustomSalonId)) && (
                        <div className="space-y-3 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md p-3.5">
                          {!selectedCustomSalonId && (
                            <div className="space-y-2">
                              <span className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                                Choisissez le salon :
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {STORY_THEMES.map((item) => {
                                  const active = theme === item.id;
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onClick={() => handleThemeChange(item.id)}
                                      style={
                                        active
                                          ? {
                                              backgroundColor: item.palette.accent,
                                              borderColor: item.palette.accent,
                                              color: '#FFFFFF',
                                            }
                                          : {
                                              borderColor: item.palette.borderTint,
                                            }
                                      }
                                      className={`text-left px-3 py-2 rounded-md border transition-colors flex items-center justify-between gap-2 ${
                                        active
                                          ? ''
                                          : 'bg-[#FBF9F5] dark:bg-stone-950 text-stone-800 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800'
                                      }`}
                                    >
                                      <span className="text-xs font-semibold truncate">
                                        {item.romanIndex} · {item.shortSalonName}
                                      </span>
                                      <span
                                        className={`text-[11px] truncate ${
                                          active ? 'text-white/80' : 'text-stone-500 dark:text-stone-400'
                                        }`}
                                      >
                                        {item.atmosphere}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {!editingStory && selectableCustomSalons.length > 0 && (
                            <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-1.5">
                              <label
                                htmlFor="custom-salon-select"
                                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
                              >
                                Ou un salon de la communauté (optionnel)
                              </label>
                              <LisiereSelect
                                id="custom-salon-select"
                                sheetTitle="Salon de la communauté"
                                value={selectedCustomSalonId ?? ''}
                                onChange={(val) => handleCustomSalonSelect(val)}
                                options={[
                                  {
                                    value: '',
                                    label: '— Utiliser le salon Lisière sélectionné ci-dessus —',
                                  },
                                  ...selectableCustomSalons.map((cs) => ({
                                    value: cs.salonId,
                                    label: `${cs.name} (${
                                      cs.visibility === 'private' ? 'Salon privé' : 'Salon public'
                                    }${cs.minAge ? ` · ${cs.minAge}+` : ''})`,
                                  })),
                                ]}
                                className="w-full min-h-[40px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 03 · Roman Genre, Cadence, Status & Cover Art */}
              {!isAppendMode && storyFormat === 'roman' && (
                <div className="space-y-4">
                  <span className="block text-[11px] uppercase tracking-widest font-semibold text-stone-600 dark:text-stone-300">
                    03 · Cadre &amp; couverture du roman
                  </span>
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label
                          htmlFor="roman-genre"
                          className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5"
                        >
                          Type de roman *
                        </label>
                        <LisiereSelect
                          id="roman-genre"
                          sheetTitle="Type de roman"
                          value={novelGenre}
                          onChange={(val) => setNovelGenre(val as StrictNovelGenre | '')}
                          options={[
                            { value: '', label: '— Choisir un genre précis —' },
                            ...NOVEL_GENRES.map((g) => ({
                              value: g,
                              label: NOVEL_GENRE_LABELS[g],
                              description: NOVEL_GENRE_DESCRIPTIONS[g],
                            })),
                          ]}
                          className={`w-full min-h-[40px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30 ${
                            !isStrictNovelGenre(novelGenre)
                              ? 'border-[#1B365D]/60 dark:border-[#93B4E2]/60'
                              : 'border-stone-200/85 dark:border-white/[0.09]'
                          }`}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="roman-cadence"
                          className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5"
                        >
                          Rythme
                        </label>
                        <LisiereSelect
                          id="roman-cadence"
                          sheetTitle="Rythme de publication"
                          value={releaseCadence}
                          onChange={(val) => setReleaseCadence(val as ReleaseCadence)}
                          options={(['hebdomadaire', 'bihebdomadaire', 'libre'] as ReleaseCadence[]).map(
                            (cad) => ({
                              value: cad,
                              label: RELEASE_CADENCE_LABELS[cad],
                            })
                          )}
                          className="w-full min-h-[40px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="roman-status"
                          className="block text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1.5"
                        >
                          Statut
                        </label>
                        <LisiereSelect
                          id="roman-status"
                          sheetTitle="Statut du roman"
                          value={seriesStatus}
                          onChange={(val) => setSeriesStatus(val as SeriesStatus)}
                          options={(['en-cours', 'termine'] as SeriesStatus[]).map((st) => ({
                            value: st,
                            label: SERIES_STATUS_LABELS[st],
                          }))}
                          className="w-full min-h-[40px] px-3.5 py-2 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-sm text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-stone-600 dark:text-stone-400 pt-1 border-t border-stone-100 dark:border-stone-800">
                      {isStrictNovelGenre(novelGenre) ? (
                        <>
                          <span className="font-medium text-[#1B365D] dark:text-[#93B4E2]">
                            {NOVEL_GENRE_LABELS[novelGenre]} :
                          </span>{' '}
                          {NOVEL_GENRE_DESCRIPTIONS[novelGenre]}
                        </>
                      ) : (
                        <span className="text-[#1B365D] dark:text-[#93B4E2] font-medium">
                          Catégorisation stricte : sélectionnez obligatoirement le type exact de ce roman pour le classer dans le bon rayon.
                        </span>
                      )}
                    </p>
                  </div>

                  {/* Collapsible Novel Cover Image Picker */}
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={showCoverPicker}
                      onClick={() => setShowCoverPicker((prev) => !prev)}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FBF9F5] dark:hover:bg-stone-800/60 transition-colors"
                    >
                      <span className="text-xs font-medium text-stone-800 dark:text-stone-200 inline-flex items-center gap-2">
                        <ImagePlus className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2]" />
                        <span>
                          {coverUrl
                            ? 'Couverture ajoutée (cliquer pour modifier)'
                            : 'Ajouter une image de couverture (facultatif)'}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-500 dark:text-stone-400 transition-transform duration-200 ${
                          showCoverPicker ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showCoverPicker && (
                      <div className="px-4 pb-4 pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row items-start gap-4">
                        <NovelCoverArt
                          coverUrl={coverUrl}
                          title={title || 'Nouveau roman'}
                          genre={isStrictNovelGenre(novelGenre) ? novelGenre : undefined}
                          size="md"
                          showFallbackWhenMissing={true}
                        />
                        <div className="flex-1 min-w-0 space-y-2.5 w-full">
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={coverFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={(e) => void handleCoverFileChange(e)}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={coverUploadBusy}
                              onClick={() => coverFileInputRef.current?.click()}
                              className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-[#1B365D] dark:text-[#93B4E2] bg-[#F3F6FA] dark:bg-stone-800 border border-[#CBD6E6] dark:border-stone-700 rounded-md hover:border-[#1B365D] dark:hover:border-[#93B4E2] disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>
                                {coverUploadBusy
                                  ? 'Compression…'
                                  : coverUrl
                                    ? 'Changer l’image'
                                    : 'Importer depuis l’appareil'}
                              </span>
                            </button>

                            {coverUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCoverUrl('');
                                  setCoverError(null);
                                }}
                                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Retirer</span>
                              </button>
                            )}
                          </div>

                          <input
                            id="roman-cover-url"
                            type="url"
                            aria-label="Lien d’image pour la couverture"
                            maxLength={FIELD_LIMITS.coverUrl.max}
                            value={coverUrl.startsWith('data:') ? '' : coverUrl}
                            onChange={(e) => setCoverUrl(e.target.value)}
                            placeholder={
                              coverUrl.startsWith('data:')
                                ? 'Image importée depuis votre appareil'
                                : 'Ou collez une URL d’image (https://…)'
                            }
                            className="w-full px-3 py-1.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                          />

                          {coverError && (
                            <p role="alert" className="text-xs text-red-700 dark:text-red-400">
                              {coverError}
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: WRITING (Épuré & options bien rangées) */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Compact Context Banner */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-700 dark:text-stone-300 min-w-0">
                  <span className="text-stone-500 dark:text-stone-400">Destination : </span>
                  <strong className="text-stone-900 dark:text-stone-100">{destinationSummaryLabel}</strong>
                  <span className="text-stone-400 dark:text-stone-500">·</span>
                  <span>
                    {storyFormat === 'roman'
                      ? isAppendMode
                        ? 'Suite de roman'
                        : isStrictNovelGenre(novelGenre)
                          ? `Roman (${NOVEL_GENRE_LABELS[novelGenre]})`
                          : 'Roman (type à préciser)'
                      : 'Confession / Récit'}
                  </span>
                  {adultCharterBypass && !isAppendMode && (
                    <MatureContentBadge
                      minAge={18}
                      isMature={true}
                      adultCharterBypass={true}
                      preventionFlags={preventionFlags}
                      compact
                    />
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {!isAppendMode && (
                    <button
                      type="button"
                      onClick={() =>
                        adultCharterBypass ? disableAdult18Category(0) : enableAdult18Category()
                      }
                      className={`text-xs font-medium inline-flex items-center gap-1 px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap ${
                        adultCharterBypass
                          ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                          : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-rose-300 dark:hover:border-rose-700'
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>{adultCharterBypass ? 'Catégorie +18 active' : 'Passer en +18'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleGoToStep(1)}
                    className="text-xs font-medium text-[#1E3A8A] dark:text-[#93B4E2] hover:underline whitespace-nowrap shrink-0"
                  >
                    Modifier le cadre
                  </button>
                </div>
              </div>

              {isAppendMode && selectedNovel ? (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400">
                        Prochain chapitre
                      </p>
                      <p className="font-display text-lg font-medium text-stone-900 dark:text-stone-100">
                        Chapitre {(selectedNovel.chapterCount ?? 1) + 1} · {selectedNovel.title}
                      </p>
                    </div>
                    <div className="sm:w-52">
                      <label
                        htmlFor="append-roman-status"
                        className="block text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400 mb-1"
                      >
                        Statut après publication
                      </label>
                      <LisiereSelect
                        id="append-roman-status"
                        sheetTitle="Statut après publication"
                        value={appendSeriesStatus}
                        onChange={(val) => setAppendSeriesStatus(val as SeriesStatus)}
                        options={(['en-cours', 'termine'] as SeriesStatus[]).map((st) => ({
                          value: st,
                          label: SERIES_STATUS_LABELS[st],
                        }))}
                        className="w-full min-h-[38px] px-3 py-1.5 bg-[#FAF8F5] dark:bg-[#080A0F]/80 border border-stone-200/85 dark:border-white/[0.09] rounded-xl text-xs text-stone-900 dark:text-slate-100 hover:border-stone-400 dark:hover:border-white/25 focus:outline-none focus:border-stone-500 dark:focus:border-white/30"
                      />
                    </div>
                  </div>

                  {/* Clean Writing Sheet */}
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-4">
                    <div>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <label htmlFor="append-chap-title" className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                          Titre du chapitre {(selectedNovel.chapterCount ?? 1) + 1}
                        </label>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                          {chapterTitle.length}/{FIELD_LIMITS.chapterTitle.max}
                        </span>
                      </div>
                      <input
                        id="append-chap-title"
                        type="text"
                        maxLength={FIELD_LIMITS.chapterTitle.max}
                        value={chapterTitle}
                        onChange={(e) => setChapterTitle(e.target.value)}
                        placeholder="Ex. La gare du matin…"
                        className="w-full px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg font-display text-lg text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                      />
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <label htmlFor="append-chap-content" className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                          Texte du chapitre
                        </label>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                          {chapterContent.length}/{FIELD_LIMITS.chapterContent.max} · {readingMinutes} min
                        </span>
                      </div>
                      <textarea
                        id="append-chap-content"
                        rows={11}
                        maxLength={FIELD_LIMITS.chapterContent.max}
                        value={chapterContent}
                        onChange={(e) => setChapterContent(e.target.value)}
                        placeholder="Poursuivez le fil de votre roman (minimum 2 pages / 3 000 caractères)…"
                        className="w-full px-3.5 py-3 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-base leading-relaxed text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-medium ${
                            novelLengthEval.ok
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-stone-600 dark:text-sky-300'
                          }`}
                        >
                          {novelLengthEval.ok
                            ? 'Longueur conforme (2 pages minimum atteintes)'
                            : 'Minimum requis : 2 pages (3 000 caractères)'}
                        </span>
                        <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                          {novelLengthEval.estimatedPages.toFixed(1).replace('.', ',')} / 2,0 p. ·{' '}
                          {novelLengthEval.chars.toLocaleString('fr-FR')} /{' '}
                          {novelLengthEval.minChars.toLocaleString('fr-FR')} car.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Organized Chapter Options */}
                  <div className="space-y-3">
                    <span className="block text-[11px] uppercase tracking-widest font-semibold text-stone-500 dark:text-stone-400">
                      Options du chapitre (facultatif)
                    </span>

                    <ChapterMusicThemePicker
                      authorId={authorId}
                      value={themeTrack}
                      onChange={setThemeTrack}
                      label="Son à thème du chapitre"
                      helperText="Chercher en ligne ou importer un fichier audio de votre téléphone."
                    />

                    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={showWritingExtras}
                        onClick={() => setShowWritingExtras((prev) => !prev)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FBF9F5] dark:hover:bg-stone-800/60 transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold text-stone-900 dark:text-stone-100">
                            Mot de fin pour les lecteurs
                          </span>
                          <span className="block text-[11px] text-stone-500 dark:text-stone-400 truncate">
                            {chapterNote.trim() ? chapterNote : 'Ajouter une petite note en fin de chapitre'}
                          </span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0 transition-transform duration-200 ${
                            showWritingExtras ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {showWritingExtras && (
                        <div className="px-4 pb-4 pt-3 border-t border-stone-100 dark:border-stone-800">
                          <div className="flex items-baseline justify-between mb-1.5">
                            <label htmlFor="append-chap-note" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                              Note d’auteur
                            </label>
                            <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                              {chapterNote.length}/{FIELD_LIMITS.chapterNote.max}
                            </span>
                          </div>
                          <input
                            id="append-chap-note"
                            type="text"
                            maxLength={FIELD_LIMITS.chapterNote.max}
                            value={chapterNote}
                            onChange={(e) => setChapterNote(e.target.value)}
                            placeholder="Ex. Rendez-vous la semaine prochaine pour la suite."
                            className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-sm text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Clean Writing Sheet */}
                  <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-4">
                    <div>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <label htmlFor="story-title" className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                          {storyFormat === 'roman' ? 'Titre du roman' : 'Titre de la confession'}
                        </label>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                          {title.length}/{FIELD_LIMITS.title.max}
                        </span>
                      </div>
                      <input
                        id="story-title"
                        type="text"
                        maxLength={FIELD_LIMITS.title.max}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={
                          storyFormat === 'roman'
                            ? 'Ex. Les Lettres de novembre…'
                            : 'Un titre simple et sincère…'
                        }
                        className="w-full px-3.5 py-2.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg font-display text-lg text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#93B4E2]"
                      />
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between mb-1.5">
                        <label htmlFor="story-content" className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-stone-300">
                          {storyFormat === 'roman'
                            ? 'Chapitre 1 — Ouverture du roman'
                            : 'Votre texte'}
                        </label>
                        <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                          {content.length}/{FIELD_LIMITS.content.max} · {readingMinutes} min
                        </span>
                      </div>
                      <textarea
                        id="story-content"
                        rows={11}
                        maxLength={FIELD_LIMITS.content.max}
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        placeholder={
                          storyFormat === 'roman'
                            ? 'Écrivez le premier chapitre de votre roman (minimum 2 pages / 3 000 caractères)…'
                            : 'Écrivez librement votre histoire, votre souvenir ou votre question (plus de 3 lignes)…'
                        }
                        className="w-full px-3.5 py-3 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-base leading-relaxed text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#93B4E2]"
                      />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        {storyFormat === 'roman' ? (
                          <>
                            <span
                              className={`font-medium ${
                                novelLengthEval.ok
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-stone-600 dark:text-sky-300'
                              }`}
                            >
                              {novelLengthEval.ok
                                ? 'Chapitre 1 conforme (2 pages min.)'
                                : 'Minimum requis : 2 pages (3 000 car.)'}
                            </span>
                            <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                              {novelLengthEval.estimatedPages.toFixed(1).replace('.', ',')} / 2,0 p. ·{' '}
                              {novelLengthEval.chars.toLocaleString('fr-FR')} /{' '}
                              {novelLengthEval.minChars.toLocaleString('fr-FR')} car.
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              className={`font-medium ${
                                confessionLengthEval.ok
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-stone-600 dark:text-sky-300'
                              }`}
                            >
                              {confessionLengthEval.ok
                                ? 'Longueur recevable (plus de 3 lignes)'
                                : 'Minimum requis : 4 lignes et 160 car.'}
                            </span>
                            <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                              {confessionLengthEval.lines} / {confessionLengthEval.minLines} lignes ·{' '}
                              {confessionLengthEval.chars} / {confessionLengthEval.minChars} car.
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Organized Optional Enhancements */}
                  <div className="space-y-3">
                    <span className="block text-[11px] uppercase tracking-widest font-semibold text-stone-500 dark:text-stone-400">
                      Options d’accompagnement (facultatif)
                    </span>

                    <ChapterMusicThemePicker
                      authorId={authorId}
                      value={themeTrack}
                      onChange={setThemeTrack}
                      label={
                        storyFormat === 'roman'
                          ? 'Son à thème du chapitre 1'
                          : 'Son à thème du récit'
                      }
                      helperText="Chercher en ligne ou importer un fichier audio depuis votre téléphone."
                    />

                    {/* Collapsible Prompt & Excerpt Drawer */}
                    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          aria-expanded={showWritingExtras}
                          onClick={() => setShowWritingExtras((prev) => !prev)}
                          className="text-xs font-semibold text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white inline-flex items-center gap-2"
                        >
                          <ChevronDown
                            className={`w-4 h-4 text-stone-500 dark:text-stone-400 transition-transform duration-200 ${
                              showWritingExtras ? 'rotate-180' : ''
                            }`}
                          />
                          <span>
                            {storyFormat === 'roman'
                              ? 'Amorce & synopsis court'
                              : 'Question d’amorce & accroche'}
                          </span>
                        </button>

                        {!editingStory && (
                          <button
                            type="button"
                            onClick={handleInsertStarter}
                            className="text-xs font-medium text-[#1E3A8A] dark:text-[#93B4E2] hover:underline whitespace-nowrap"
                          >
                            + Phrase d’élan
                          </button>
                        )}
                      </div>

                      {showWritingExtras && (
                        <div className="px-4 pb-4 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-3.5">
                          <div>
                            <label
                              htmlFor="story-prompt"
                              className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1"
                            >
                              Question d’amorce
                            </label>
                            <textarea
                              id="story-prompt"
                              rows={2}
                              maxLength={FIELD_LIMITS.promptQuestion.max}
                              value={promptQuestion}
                              onChange={(e) => setPromptQuestion(e.target.value)}
                              placeholder="Quelle question accompagne ce texte ?"
                              className="w-full text-sm leading-relaxed text-stone-800 dark:text-stone-100 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#93B4E2] placeholder:text-stone-400 dark:placeholder:text-stone-500 resize-none"
                            />
                          </div>

                          <div>
                            <div className="flex items-baseline justify-between mb-1">
                              <label htmlFor="story-excerpt" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                                {storyFormat === 'roman'
                                  ? 'Synopsis court'
                                  : 'Accroche dans le salon'}
                              </label>
                              <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                                {excerpt.length}/{FIELD_LIMITS.excerpt.max}
                              </span>
                            </div>
                            <textarea
                              id="story-excerpt"
                              rows={2}
                              maxLength={FIELD_LIMITS.excerpt.max}
                              value={excerpt}
                              onChange={(e) => setExcerpt(e.target.value)}
                              placeholder="Laissé vide, les premières lignes seront utilisées."
                              className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-sm text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1E3A8A] dark:focus:border-[#93B4E2] resize-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Solo Express Writing Challenge + 10-min Sprint Timer */}
                    {!editingStory && (
                      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            aria-expanded={showChallengeDrawer}
                            onClick={() => {
                              setShowChallengeDrawer((prev) => {
                                const next = !prev;
                                if (next && !expressChallenge) {
                                  setExpressChallenge(drawExpressWritingChallenge());
                                }
                                return next;
                              });
                            }}
                            className="text-xs font-semibold text-stone-800 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white inline-flex items-center gap-2"
                          >
                            <Sparkles className="w-4 h-4 text-[#1E3A8A] dark:text-[#93B4E2]" />
                            <span>Défi d’écriture express (3 contraintes &amp; chrono 10 min)</span>
                          </button>
                          {sprintRunning && (
                            <span className="text-xs font-medium text-[#1E3A8A] dark:text-sky-300 tabular-nums">
                              {Math.floor(sprintSecondsLeft / 60)}:
                              {String(sprintSecondsLeft % 60).padStart(2, '0')}
                            </span>
                          )}
                        </div>

                        {showChallengeDrawer && expressChallenge && (
                          <div className="px-4 pb-4 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                              <div className="rounded-lg bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-2.5">
                                <span className="block text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                  Lieu
                                </span>
                                <span className="font-medium text-stone-900 dark:text-stone-100">
                                  {expressChallenge.place}
                                </span>
                              </div>
                              <div className="rounded-lg bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-2.5">
                                <span className="block text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                  Objet caché
                                </span>
                                <span className="font-medium text-stone-900 dark:text-stone-100">
                                  {expressChallenge.object}
                                </span>
                              </div>
                              <div className="rounded-lg bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-2.5">
                                <span className="block text-[10px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                  Contrainte
                                </span>
                                <span className="font-medium text-stone-900 dark:text-stone-100">
                                  {expressChallenge.constraint}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpressChallenge((prev) =>
                                      drawExpressWritingChallenge(prev?.id)
                                    )
                                  }
                                  className="min-h-[34px] px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-xs font-medium text-stone-800 dark:text-stone-200 hover:border-stone-500 inline-flex items-center gap-1.5"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Nouveau tirage</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setContent((prev) =>
                                      prev.trim()
                                        ? `${prev.trim()}\n\n${expressChallenge.openingLine}`
                                        : `${expressChallenge.openingLine}\n\n`
                                    )
                                  }
                                  className="min-h-[34px] px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-xs font-medium text-[#1E3A8A] dark:text-[#93B4E2] hover:border-[#1E3A8A]"
                                >
                                  + Insérer l’amorce
                                </button>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-700 dark:text-stone-300 tabular-nums">
                                  <Timer className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400" />
                                  {Math.floor(sprintSecondsLeft / 60)}:
                                  {String(sprintSecondsLeft % 60).padStart(2, '0')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (sprintSecondsLeft === 0) setSprintSecondsLeft(600);
                                    setSprintRunning((prev) => !prev);
                                  }}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1B365D] dark:bg-[#3B629B] text-white text-xs font-medium inline-flex items-center gap-1"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>{sprintRunning ? 'Pause' : 'Sprint 10 min'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: ORGANIZED PUBLICATION SETTINGS */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Group 1: Recap, Visibility & Anonymity */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[11px] uppercase tracking-widest text-stone-500 dark:text-stone-400">
                      Récapitulatif
                    </p>
                    <h3 className="font-display text-lg font-medium text-stone-900 dark:text-stone-100 truncate">
                      {activeTitleValue.trim() || 'Sans titre'}
                    </h3>
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      {destinationSummaryLabel}
                      {themeTrack?.mediaUrl ? ` · Son : ${themeTrack.title}` : ''}
                    </p>
                  </div>
                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                    {readingMinutes} min de lecture
                  </span>
                </div>

                {/* Visibility */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-stone-800 dark:text-stone-200">
                    Visibilité
                  </span>
                  {isAppendMode ? (
                    <p className="text-xs text-stone-600 dark:text-stone-400">
                      Ce chapitre sera ajouté immédiatement à <strong className="text-stone-900 dark:text-stone-100">{selectedNovel?.title}</strong>.
                    </p>
                  ) : isPrivateCustomSalon ? (
                    <div className="inline-flex items-center gap-2 px-3 py-2 bg-stone-100 dark:bg-stone-800 rounded-lg text-xs text-stone-700 dark:text-stone-300">
                      <Lock className="w-3.5 h-3.5 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                      <span>
                        Salon privé : visible uniquement par les membres admis de ce salon.
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibility('public')}
                        className={`min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                          visibility === 'public'
                            ? 'bg-[#F3F6FA] dark:bg-[#1B365D]/30 border-[#1B365D] dark:border-[#93B4E2] text-[#1B365D] dark:text-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                            : 'bg-[#FBF9F5] dark:bg-stone-950 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600'
                        }`}
                      >
                        Partager publiquement
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibility('private')}
                        className={`min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                          visibility === 'private'
                            ? 'bg-[#F3F6FA] dark:bg-[#1B365D]/30 border-[#1B365D] dark:border-[#93B4E2] text-[#1B365D] dark:text-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                            : 'bg-[#FBF9F5] dark:bg-stone-950 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600'
                        }`}
                      >
                        Garder en brouillon privé
                      </button>
                    </div>
                  )}
                </div>

                {/* Anonymity Toggle */}
                {!isAppendMode && (
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        {isAnonymous ? (
                          <EyeOff className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                        ) : (
                          <UserIcon className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                        )}
                        <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          Publication anonyme
                        </span>
                      </div>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                        {isAnonymous
                          ? `Votre nom (${authorName}) est masqué : affiché sous « Auteur anonyme ».`
                          : `Signé sous votre nom (${authorName}).`}
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isAnonymous}
                      aria-label="Publier ce récit en mode anonyme"
                      onClick={() => setIsAnonymous((prev) => !prev)}
                      className={`min-h-[40px] px-4 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center ${
                        isAnonymous
                          ? 'bg-[#1B365D] dark:bg-[#3B629B] text-white border-[#1B365D] dark:border-[#3B629B] hover:bg-[#132744] dark:hover:bg-[#2F5082]'
                          : 'bg-[#FBF9F5] dark:bg-stone-950 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-stone-500'
                      }`}
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{isAnonymous ? 'Anonyme activé' : 'Rester anonyme'}</span>
                    </button>
                  </div>
                )}

                {/* Member tagging on confessions (both signed & anonymous) */}
                {!isAppendMode && storyFormat === 'confession' && (
                  <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <AtSign className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                        <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                          Taguer un membre dans cette confession (facultatif)
                        </span>
                      </div>
                      <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                        {taggedMembers.length}/{FIELD_LIMITS.taggedMembersMax}
                      </span>
                    </div>

                    <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                      {isAnonymous
                        ? 'En mode anonyme, votre identité reste masquée (« Auteur anonyme ») ; seuls les membres identifiés apparaîtront sous la confession.'
                        : 'Mentionnez des membres concernés ou inspirants. Leurs murs resteront accessibles depuis la confession.'}
                    </p>

                    {taggedMembers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {taggedMembers.map((member) => (
                          <button
                            key={member.userId}
                            type="button"
                            onClick={() =>
                              setTaggedMembers((prev) =>
                                prev.filter((item) => item.userId !== member.userId)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD6E6] dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/40 text-xs font-medium text-[#1B365D] dark:text-sky-200 hover:border-red-400"
                          >
                            <span>@{member.displayName}</span>
                            <X className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}

                    {tagCandidateMembers.length > 0 && (
                      <div className="space-y-2">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={tagSearch}
                            onChange={(e) => setTagSearch(e.target.value)}
                            placeholder="Rechercher un membre à taguer…"
                            aria-label="Rechercher un membre à taguer"
                            className="w-full min-h-[36px] pl-8 pr-3 py-1.5 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                          />
                        </div>

                        {filteredTagCandidates.length > 0 && (
                          <div className="max-h-36 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200/80 dark:border-stone-800 rounded-lg bg-[#FBF9F5] dark:bg-stone-950">
                            {filteredTagCandidates.slice(0, 30).map((member) => {
                              const selected = taggedMembers.some(
                                (item) => item.userId === member.userId
                              );
                              return (
                                <button
                                  key={member.userId}
                                  type="button"
                                  onClick={() => {
                                    setError(null);
                                    setTaggedMembers((prev) => {
                                      if (prev.some((item) => item.userId === member.userId)) {
                                        return prev.filter((item) => item.userId !== member.userId);
                                      }
                                      if (prev.length >= FIELD_LIMITS.taggedMembersMax) {
                                        setError(
                                          `Vous pouvez taguer au maximum ${FIELD_LIMITS.taggedMembersMax} membres dans une confession.`
                                        );
                                        return prev;
                                      }
                                      return [
                                        ...prev,
                                        { userId: member.userId, displayName: member.displayName },
                                      ];
                                    });
                                  }}
                                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                    selected
                                      ? 'bg-[#F3F6FA] dark:bg-sky-950/40 text-[#1B365D] dark:text-sky-200 font-medium'
                                      : 'text-stone-700 dark:text-stone-200 hover:bg-stone-100/70 dark:hover:bg-stone-800/60'
                                  }`}
                                >
                                  <span className="truncate">
                                    @{member.displayName}
                                    {member.isContact && (
                                      <span className="ml-2 text-[10px] text-stone-500 dark:text-stone-400 font-normal">
                                        · Suivi
                                      </span>
                                    )}
                                  </span>
                                  {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Group 2: Age Classification, +18 Category & Prevention Flags */}
              {!isAppendMode && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-sky-400 shrink-0" />
                      <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        Public conseillé &amp; catégorie +18
                      </span>
                    </div>
                    <MatureContentBadge
                      minAge={minAge}
                      isMature={isMature}
                      adultCharterBypass={adultCharterBypass}
                      preventionFlags={preventionFlags}
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {AGE_RATING_OPTIONS.map((opt) => {
                      const active = adultCharterBypass ? opt.value === 18 : minAge === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => {
                            if (opt.value === 18) {
                              enableAdult18Category();
                            } else {
                              disableAdult18Category(opt.value);
                            }
                          }}
                          className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                            active
                              ? opt.value === 18
                                ? 'bg-rose-50 dark:bg-rose-950/45 border-rose-500 dark:border-rose-500 ring-1 ring-rose-500'
                                : 'bg-[#F3F6FA] dark:bg-[#1B365D]/30 border-[#1B365D] dark:border-[#93B4E2] ring-1 ring-[#1B365D] dark:ring-[#93B4E2]'
                              : 'bg-[#FBF9F5] dark:bg-stone-950 border-stone-200 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
                          }`}
                        >
                          <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                            {opt.shortLabel}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 mt-0.5">
                            {opt.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {/* Dedicated +18 Charter Override & Prevention Flags Panel */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                      adultCharterBypass
                        ? 'border-rose-300/90 dark:border-rose-800/80 bg-rose-50/60 dark:bg-rose-950/25'
                        : 'border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-950'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 inline-flex items-center gap-1.5">
                          <Flag className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                          <span>
                            Catégorie +18 · Public avisé (outrepasser les restrictions de la charte)
                          </span>
                        </p>
                        <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                          Autorise les récits adultes, érotiques, sombres ou au langage cru en assouplissant la charte éditoriale, avec avertissement obligatoire avant la lecture. (Toujours interdit : atteinte aux mineurs, haine réelle ou harcèlement.)
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={adultCharterBypass}
                        onClick={() =>
                          adultCharterBypass ? disableAdult18Category(0) : enableAdult18Category()
                        }
                        className={`min-h-[36px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-center ${
                          adultCharterBypass
                            ? 'bg-rose-900 dark:bg-rose-600 text-white border-rose-900 dark:border-rose-500'
                            : 'bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 border-stone-300 dark:border-stone-700 hover:border-rose-400'
                        }`}
                      >
                        {adultCharterBypass ? 'Activée (+18)' : 'Activer (+18)'}
                      </button>
                    </div>

                    {(adultCharterBypass || isMature || minAge >= 16) && (
                      <div className="pt-2.5 border-t border-rose-200/70 dark:border-rose-900/50 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-900 dark:text-rose-200">
                            Drapeaux de prévention affichés aux lecteurs
                          </span>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400">
                            Sélectionnez un ou plusieurs drapeaux
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {ADULT_PREVENTION_FLAGS.map((flag) => {
                            const selected = preventionFlags.includes(flag.id);
                            return (
                              <button
                                key={flag.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => togglePreventionFlag(flag.id)}
                                className={`px-3 py-2 rounded-lg border text-left transition-colors flex items-start gap-2 ${
                                  selected
                                    ? 'bg-rose-900/10 dark:bg-rose-500/20 border-rose-500 dark:border-rose-400 text-rose-950 dark:text-rose-100'
                                    : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-300 hover:border-rose-300'
                                }`}
                              >
                                <span
                                  className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-rose-800 dark:bg-rose-500 border-rose-800 dark:border-rose-500 text-white'
                                      : 'border-stone-300 dark:border-stone-600'
                                  }`}
                                >
                                  {selected && <Check className="w-2.5 h-2.5" />}
                                </span>
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold leading-tight">
                                    {flag.label}
                                  </span>
                                  <span className="block text-[11px] text-stone-500 dark:text-stone-400 leading-snug mt-0.5">
                                    {flag.description}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {adultCharterBypass && (
                          <div className="rounded-lg bg-white/90 dark:bg-stone-900/80 border border-rose-200/80 dark:border-rose-900/60 px-3 py-2 space-y-1.5">
                            <p className="text-[11px] text-stone-700 dark:text-stone-300">
                              Mise en garde affichée avant lecture :{' '}
                              <strong className="text-rose-950 dark:text-rose-200">
                                « Cette histoire et ce contenu sont destinés à un public avisé (+18). Voulez-vous vraiment le lire ? »
                              </strong>
                            </p>
                            <AdultPreventionFlagsRow
                              minAge={18}
                              isMature={true}
                              adultCharterBypass={true}
                              preventionFlags={preventionFlags}
                              matureReason={matureReason}
                              compact
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!adultCharterBypass && (
                    <label className="flex items-start gap-2.5 text-xs text-stone-800 dark:text-stone-200 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={isMature || minAge >= 16}
                        disabled={minAge >= 16}
                        onChange={(e) => setIsMature(e.target.checked)}
                        className="mt-0.5 rounded border-stone-300 dark:border-stone-600 text-[#1B365D] focus:ring-[#1B365D]"
                      />
                      <span className="leading-relaxed">
                        Afficher un avertissement <strong>« Contenu mature »</strong> avant l’ouverture (thèmes sensibles).
                      </span>
                    </label>
                  )}

                  {(adultCharterBypass || isMature || minAge >= 16) && (
                    <input
                      id="story-mature-reason"
                      type="text"
                      aria-label="Précision pour l’avertissement"
                      maxLength={FIELD_LIMITS.matureReason.max}
                      value={matureReason}
                      onChange={(e) => setMatureReason(e.target.value)}
                      placeholder={
                        adultCharterBypass
                          ? 'Précision complémentaire de prévention (facultatif)…'
                          : 'Précision facultative (ex. deuil, thèmes adultes…)'
                      }
                      className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                    />
                  )}
                </div>
              )}

              {/* Group 2B: Time Capsule & Secret Riddle */}
              {!isAppendMode && (
                <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showCapsuleDrawer}
                    onClick={() => setShowCapsuleDrawer((prev) => !prev)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#FBF9F5] dark:hover:bg-stone-800/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Clock className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                      <div className="min-w-0">
                        <span className="block text-xs font-semibold text-stone-900 dark:text-stone-100">
                          Capsule temporelle &amp; message secret (facultatif)
                        </span>
                        <span className="block text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {capsulePreset !== 'none' || riddleEnabled
                            ? `${capsulePreset !== 'none' ? 'Ouverture différée activée' : ''}${capsulePreset !== 'none' && riddleEnabled ? ' · ' : ''}${riddleEnabled ? 'Protégé par énigme' : ''}`
                            : 'Sceller jusqu’à une date future ou protéger par une petite énigme'}
                        </span>
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0 transition-transform duration-200 ${
                        showCapsuleDrawer ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {showCapsuleDrawer && (
                    <div className="px-4 pb-4 pt-3 border-t border-stone-100 dark:border-stone-800 space-y-4">
                      <div className="space-y-2">
                        <span className="block text-xs font-medium text-stone-800 dark:text-stone-200">
                          Ouverture programmée (capsule temporelle)
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'none', label: 'Ouvert dès maintenant' },
                              { id: '1d', label: 'Dans 24 heures' },
                              { id: '7d', label: 'Dans 7 jours' },
                              { id: '30d', label: 'Dans 30 jours' },
                              { id: 'custom', label: 'Date précise' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setCapsulePreset(opt.id)}
                              className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors ${
                                capsulePreset === opt.id
                                  ? 'bg-[#1B365D] dark:bg-[#3B629B] text-white border-[#1B365D] dark:border-[#3B629B]'
                                  : 'bg-[#FBF9F5] dark:bg-stone-950 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-stone-400'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        {capsulePreset === 'custom' && (
                          <input
                            type="datetime-local"
                            aria-label="Date et heure d’ouverture de la capsule"
                            value={capsuleCustomLocal}
                            onChange={(e) => setCapsuleCustomLocal(e.target.value)}
                            className="w-full sm:w-auto px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                          />
                        )}
                      </div>

                      <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
                        <label className="flex items-start gap-2.5 text-xs text-stone-800 dark:text-stone-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={riddleEnabled}
                            onChange={(e) => setRiddleEnabled(e.target.checked)}
                            className="mt-0.5 rounded border-stone-300 dark:border-stone-600 text-[#1B365D] focus:ring-[#1B365D]"
                          />
                          <span className="leading-relaxed">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <HelpCircle className="w-3.5 h-3.5 text-[#1B365D] dark:text-[#93B4E2]" />
                              Protéger l’ouverture par une énigme posée aux lecteurs
                            </span>
                          </span>
                        </label>

                        {riddleEnabled && (
                          <div className="space-y-2.5 pl-1">
                            <div>
                              <label
                                htmlFor="story-riddle-question"
                                className="block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1"
                              >
                                Question ou devinette
                              </label>
                              <input
                                id="story-riddle-question"
                                type="text"
                                maxLength={FIELD_LIMITS.riddleQuestion.max}
                                value={riddleQuestion}
                                onChange={(e) => setRiddleQuestion(e.target.value)}
                                placeholder="Ex. Quel mois avons-nous traversé la passerelle sous la pluie ?"
                                className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label
                                  htmlFor="story-riddle-answer"
                                  className="block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1"
                                >
                                  Réponse secrète (chiffrée localement)
                                </label>
                                <input
                                  id="story-riddle-answer"
                                  type="text"
                                  maxLength={80}
                                  value={riddleAnswer}
                                  onChange={(e) => setRiddleAnswer(e.target.value)}
                                  placeholder={
                                    existingRiddleHash
                                      ? 'Laisser vide pour garder la réponse actuelle'
                                      : 'Ex. novembre'
                                  }
                                  className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor="story-riddle-hint"
                                  className="block text-[11px] font-medium text-stone-600 dark:text-stone-300 mb-1"
                                >
                                  Indice facultatif
                                </label>
                                <input
                                  id="story-riddle-hint"
                                  type="text"
                                  maxLength={FIELD_LIMITS.riddleHint.max}
                                  value={riddleHint}
                                  onChange={(e) => setRiddleHint(e.target.value)}
                                  placeholder="Ex. Juste avant décembre"
                                  className="w-full px-3 py-2 bg-[#FBF9F5] dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:border-[#1B365D] dark:focus:border-[#93B4E2]"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Group 3: Combined Commitments (Charter + Anti-Plagiarism) */}
              <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#1B365D] dark:text-[#93B4E2] shrink-0" />
                    <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      Charte &amp; engagement d’originalité
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCharterDetails((prev) => !prev)}
                    className="text-[11px] font-medium text-[#1B365D] dark:text-[#93B4E2] hover:underline"
                  >
                    {showCharterDetails ? 'Masquer les règles' : 'Lire la charte'}
                  </button>
                </div>

                {showCharterDetails && (
                  <ul className="space-y-1 pl-5 text-xs text-stone-600 dark:text-stone-300 list-disc bg-[#FBF9F5] dark:bg-stone-950 rounded-lg p-3 border border-stone-100 dark:border-stone-800">
                    {CONTENT_CHARTER_RULES.map((rule) => (
                      <li key={rule} className="leading-relaxed">
                        {rule}
                      </li>
                    ))}
                  </ul>
                )}

                {storyFormat === 'roman' &&
                  plagiarismCheck &&
                  (plagiarismCheck.isSuspicious || plagiarismCheck.isModerateOverlap) &&
                  !plagiarismCheck.matchedIsOwnStory && (
                    <div
                      role="status"
                      className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                        plagiarismCheck.isSuspicious
                          ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-200'
                          : 'bg-amber-50 dark:bg-sky-950/40 border-amber-200 dark:border-sky-800/70 text-amber-900 dark:text-sky-200'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {plagiarismCheck.isSuspicious
                          ? `Similitude très élevée (${plagiarismCheck.similarityPercent} %) détectée avec « ${plagiarismCheck.matchedStoryTitle} ». Modifiez votre texte pour publier une œuvre originale.`
                          : `Attention : ${plagiarismCheck.similarityPercent} % de passages proches de « ${plagiarismCheck.matchedStoryTitle} ».`}
                      </span>
                    </div>
                  )}

                <label className="flex items-start gap-2.5 text-xs text-stone-800 dark:text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={charterAttested}
                    onChange={(e) => setCharterAttested(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 dark:border-stone-600 text-[#1B365D] focus:ring-[#1B365D]"
                  />
                  <span className="leading-relaxed">
                    {adultCharterBypass
                      ? 'Je confirme que ce récit relève de la catégorie +18 · Public avisé (sans atteinte aux mineurs, haine réelle ni harcèlement) et affichera les drapeaux de prévention.'
                      : 'Je respecte la charte anti-haine et de bienveillance de Lisière.'}
                  </span>
                </label>

                {storyFormat === 'roman' && (
                  <label className="flex items-start gap-2.5 text-xs text-stone-800 dark:text-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plagiarismAttested}
                      onChange={(e) => setPlagiarismAttested(e.target.checked)}
                      className="mt-0.5 rounded border-stone-300 dark:border-stone-600 text-[#1B365D] focus:ring-[#1B365D]"
                    />
                    <span className="leading-relaxed">
                      Je certifie que {isAppendMode ? 'ce chapitre' : 'ce roman'} est une création originale écrite par mes soins (politique anti-plagiat).
                    </span>
                  </label>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-sm text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 rounded-xl px-4 py-3 space-y-2.5"
            >
              <p>{error}</p>
              {bypassPromptHint && !adultCharterBypass && !isAppendMode && (
                <button
                  type="button"
                  onClick={() => {
                    enableAdult18Category();
                    setStep(3);
                  }}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-rose-900 dark:bg-rose-600 text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>Activer la catégorie +18 · Public avisé et continuer</span>
                </button>
              )}
            </div>
          )}
    </AppModal>
  );
}
