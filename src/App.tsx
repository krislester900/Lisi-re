import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Check,
  Clock,
  Compass,
  Eye,
  Feather,
  Globe,
  Heart,
  Home,
  KeyRound,
  Lock,
  Menu,
  MessageCircle,
  MessageSquareHeart,
  Plus,
  Repeat2,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { AgeOnboardingModal } from './components/AgeOnboardingModal';
import { CustomSalonModal } from './components/CustomSalonModal';
import { AppSidebar } from './components/AppSidebar';
import {
  AppThemeHeaderButton,
  useAppThemeMusic,
} from './components/AppThemeMusicPlayer';
import { CustomSalonRoomView } from './components/CustomSalonRoomView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExchangesView } from './components/ExchangesView';
import { HeroFloatingShowcase, HeroShowcaseActionId } from './components/HeroFloatingShowcase';
import { JournalSubTab, JournalView } from './components/JournalView';
import { KrisNdriCorpMark } from './components/KrisNdriCorpMark';
import { LaunchIntro } from './components/LaunchIntro';
import { LisiereLogo } from './components/LisiereLogo';
import {
  AdultCardPreventionNotice,
  MatureContentBadge,
} from './components/MatureContentBadge';
import { MembersDirectoryView } from './components/MembersDirectoryView';
import {
  AppUpdateToast,
  MobileAppModal,
  OfflineIndicator,
  PWAInstallButton,
} from './components/MobileAppModal';
import { ModerationCenterView } from './components/ModerationCenterView';
import { NovelCoverArt } from './components/NovelCoverArt';
import { PeleMeleStoriesView } from './components/PeleMeleStoriesView';
import { PhonePermissionsPrompt } from './components/PhonePermissionsPrompt';
import { PrivacyPolicyView } from './components/PrivacyPolicyView';
import { ProfileSettingsTab } from './components/ProfileSettingsPanel';
import { ReportDraft, ReportModal } from './components/ReportModal';
import { RepostModal } from './components/RepostModal';
import { SalonCarouselShowcase } from './components/SalonCarouselShowcase';
import { SalonRoomView } from './components/SalonRoomView';
import { ShareStoryModal } from './components/ShareStoryModal';
import { StoryComposerModal } from './components/StoryComposerModal';
import { StoryFilterBar } from './components/StoryFilterBar';
import { StoryFormatKicker } from './components/StoryFormatKicker';
import { StoryReaderModal } from './components/StoryReaderModal';
import { TaggedMembersRow } from './components/TaggedMembersRow';
import { ThemesView } from './components/ThemesView';
import { WelcomeAnnouncementBanner } from './components/WelcomeAnnouncementBanner';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import {
  getAnnouncementTimestampMs,
  getUnreadAnnouncementsCount,
  getWelcomeTimestampMs,
  markAnnouncementsSeenNow,
  readLastSeenAnnouncementMs,
  subscribeToAppAnnouncements,
  subscribeToMemberWelcomes,
} from './lib/announcementsService';
import {
  subscribeToAllAppFeedbackReports,
  subscribeToMyAppFeedbackReports,
  subscribeToNewAppFeedbackBadgeCount,
} from './lib/appFeedbackService';
import {
  evaluateStoryFormatCompliance,
  isAdult18Story,
  isContentAllowedForAge,
  isStoryCompliantForPublicFeed,
} from './lib/contentRegulation';
import { db } from './lib/firebase';
import { isModerationAdminEmail, WARNING_SEVERITY_LABELS } from './lib/moderationLabels';
import {
  dispatchBrowserNotification,
  getBrowserNotificationPermission,
  isCapacitorNativePlatform,
  readLastNotifiedAnnouncementMs,
  readLastNotifiedWelcomeMs,
  readNotificationPreferences,
  registerNativeNotificationTapHandler,
  writeLastNotifiedAnnouncementMs,
  writeLastNotifiedWelcomeMs,
} from './lib/notificationsService';
import { mergePaginatedItems } from './lib/paginationUtils';
import {
  createDefaultStoryFilterState,
  filterAndSortStories,
  StoryFilterState,
} from './lib/storyFilter';
import { getStoryCapsuleState } from './lib/storySecrets';
import {
  acknowledgeUserWarning,
  buildDirectExchangeId,
  fetchMoreAllModerationCases,
  fetchMoreCustomSalons,
  fetchMoreDiscoverableProfiles,
  fetchMorePublicStories,
  fetchMoreUserExchanges,
  fetchMoreUserStories,
  formatFriendlyFirestoreError,
  PaginationCursor,
  privatizeStoriesBatch,
  subscribeToAllModerationCases,
  subscribeToAllPredefinedSalonModerators,
  subscribeToAllWarnings,
  subscribeToCustomSalons,
  subscribeToDiscoverableProfiles,
  subscribeToMyModerationCases,
  subscribeToPendingModerationCasesCount,
  subscribeToPredefinedSalonModerators,
  subscribeToProfileReposts,
  subscribeToPublicStories,
  subscribeToUserBookmarks,
  subscribeToUserExchanges,
  subscribeToUserQuotes,
  subscribeToUserRelationships,
  subscribeToUserStories,
  subscribeToUserWarnings,
  toggleStoryBookmark,
} from './lib/storyService';
import {
  ACCENT_TONE_PALETTES,
  formatFrenchDate,
  STORY_THEMES,
  THEME_MAP,
} from './lib/themes';
import { sanitizeMediaUrl } from './lib/urlSecurity';
import {
  AppAnnouncement,
  AppFeedbackReport,
  CustomSalon,
  Exchange,
  MemberWarning,
  MemberWelcome,
  ModerationCase,
  NovelGenre,
  PredefinedSalonModerator,
  PublicProfile,
  Story,
  StoryBookmark,
  StoryFormat,
  StoryQuote,
  StoryRepost,
  StoryThemeId,
  UserRelationship,
} from './types/story';

type NavTab =
  | 'recits'
  | 'pelemele'
  | 'membres'
  | 'themes'
  | 'passerelles'
  | 'carnet'
  | 'moderation'
  | 'confidentialite';

const VALID_SALON_IDS = new Set<string>(STORY_THEMES.map((t) => t.id));

function parseLocationPath(pathname: string): {
  tab: NavTab;
  peleMeleFocus: 'all' | 'pour-vous';
  salonId: StoryThemeId | null;
  customSalonId: string | null;
  memberId: string | null;
  storyId: string | null;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/salons/')) {
    const slug = clean.slice('/salons/'.length);
    if (VALID_SALON_IDS.has(slug)) {
      return {
        tab: 'recits',
        peleMeleFocus: 'all',
        salonId: slug as StoryThemeId,
        customSalonId: null,
        memberId: null,
        storyId: null,
      };
    }
  }
  if (clean.startsWith('/communaute/')) {
    const customSlug = decodeURIComponent(clean.slice('/communaute/'.length));
    if (customSlug) {
      return {
        tab: 'recits',
        peleMeleFocus: 'all',
        salonId: null,
        customSalonId: customSlug,
        memberId: null,
        storyId: null,
      };
    }
  }
  if (clean === '/pour-vous') {
    return {
      tab: 'pelemele',
      peleMeleFocus: 'pour-vous',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean.startsWith('/histoires/')) {
    const storySlug = decodeURIComponent(clean.slice('/histoires/'.length));
    if (storySlug) {
      return {
        tab: 'pelemele',
        peleMeleFocus: 'all',
        salonId: null,
        customSalonId: null,
        memberId: null,
        storyId: storySlug,
      };
    }
  }
  if (clean === '/histoires') {
    return {
      tab: 'pelemele',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean === '/membres' || clean === '/profils') {
    return {
      tab: 'membres',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean.startsWith('/membres/')) {
    const memberSlug = decodeURIComponent(clean.slice('/membres/'.length));
    if (memberSlug) {
      return {
        tab: 'membres',
        peleMeleFocus: 'all',
        salonId: null,
        customSalonId: null,
        memberId: memberSlug,
        storyId: null,
      };
    }
  }
  if (clean.startsWith('/profils/')) {
    const memberSlug = decodeURIComponent(clean.slice('/profils/'.length));
    if (memberSlug) {
      return {
        tab: 'membres',
        peleMeleFocus: 'all',
        salonId: null,
        customSalonId: null,
        memberId: memberSlug,
        storyId: null,
      };
    }
  }
  if (clean === '/themes' || clean === '/palmares') {
    return {
      tab: 'themes',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean === '/passerelles') {
    return {
      tab: 'passerelles',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean === '/carnet') {
    return {
      tab: 'carnet',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean === '/moderation') {
    return {
      tab: 'moderation',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  if (clean === '/confidentialite') {
    return {
      tab: 'confidentialite',
      peleMeleFocus: 'all',
      salonId: null,
      customSalonId: null,
      memberId: null,
      storyId: null,
    };
  }
  return {
    tab: 'recits',
    peleMeleFocus: 'all',
    salonId: null,
    customSalonId: null,
    memberId: null,
    storyId: null,
  };
}

function buildLocationPath(
  tab: NavTab,
  salonId: StoryThemeId | null,
  memberId: string | null = null,
  customSalonId: string | null = null,
  storyId: string | null = null
): string {
  if (storyId) return `/histoires/${encodeURIComponent(storyId)}`;
  if (tab === 'pelemele') return '/histoires';
  if (tab === 'membres') {
    return memberId ? `/profils/${encodeURIComponent(memberId)}` : '/profils';
  }
  if (tab === 'themes') return '/palmares';
  if (tab === 'passerelles') return '/passerelles';
  if (tab === 'carnet') return '/carnet';
  if (tab === 'moderation') return '/moderation';
  if (tab === 'confidentialite') return '/confidentialite';
  if (customSalonId) return `/communaute/${encodeURIComponent(customSalonId)}`;
  if (salonId) return `/salons/${salonId}`;
  return '/';
}

function SalonApp({ introActive }: { introActive: boolean }) {
  const {
    user,
    profile,
    viewerAge,
    needsAgeOnboarding,
    dismissAgeOnboarding,
    authError,
    signInWithGoogle,
    clearAuthError,
  } = useAuth();
  const initialRoute = useMemo(() => parseLocationPath(window.location.pathname), []);
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [peleMeleFocus, setPeleMeleFocus] = useState<'all' | 'pour-vous'>(
    initialRoute.peleMeleFocus
  );
  const [highlightedTab, setHighlightedTab] = useState<NavTab>(initialRoute.tab);
  const [activeSalonId, setActiveSalonId] = useState<StoryThemeId | null>(initialRoute.salonId);
  const [activeCustomSalonId, setActiveCustomSalonId] = useState<string | null>(
    initialRoute.customSalonId
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(initialRoute.memberId);
  const [profilesSubTab, setProfilesSubTab] = useState<'directory' | 'my-profile' | 'edit-profile'>(
    'directory'
  );
  const [headerAvatarFailed, setHeaderAvatarFailed] = useState(false);
  useEffect(() => {
    setHeaderAvatarFailed(false);
  }, [profile?.avatarUrl, user?.photoURL]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showMobileAppModal, setShowMobileAppModal] = useState(false);
  const [openMobileModalWithDiagnostics, setOpenMobileModalWithDiagnostics] = useState(false);
  const [readerAudioActive, setReaderAudioActive] = useState(false);
  const appThemeAudio = useAppThemeMusic({ pausedByReader: readerAudioActive });
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('lisiere_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    const isDark = themeMode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem('lisiere_theme', themeMode);
    } catch {
      // Ignore storage errors
    }
    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.content = isDark ? '#12100E' : '#FBF9F5';
    }
  }, [themeMode]);
  useEffect(() => {
    const handleToggleTheme = () => {
      setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
    };
    window.addEventListener('lisiere:toggle-theme', handleToggleTheme);
    return () => window.removeEventListener('lisiere:toggle-theme', handleToggleTheme);
  }, []);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('lisiere_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const handleToggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('lisiere_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };
  const [isViewFading, setIsViewFading] = useState(false);
  const navTimerRef = useRef<number | null>(null);
  const storyRouteReturnPathRef = useRef<string | null>(null);
  const [livePublicStories, setLivePublicStories] = useState<Story[]>([]);
  const [extraPublicStories, setExtraPublicStories] = useState<Story[]>([]);
  const [publicStoriesLiveCursor, setPublicStoriesLiveCursor] = useState<PaginationCursor>(null);
  const [publicStoriesLiveHasMore, setPublicStoriesLiveHasMore] = useState(false);
  const [publicStoriesExtraCursor, setPublicStoriesExtraCursor] = useState<PaginationCursor>(null);
  const [publicStoriesExtraHasMore, setPublicStoriesExtraHasMore] = useState(false);
  const [hasLoadedMorePublicStories, setHasLoadedMorePublicStories] = useState(false);
  const [loadingMorePublicStories, setLoadingMorePublicStories] = useState(false);

  const [liveMyStories, setLiveMyStories] = useState<Story[]>([]);
  const [extraMyStories, setExtraMyStories] = useState<Story[]>([]);
  const [myStoriesLiveCursor, setMyStoriesLiveCursor] = useState<PaginationCursor>(null);
  const [myStoriesLiveHasMore, setMyStoriesLiveHasMore] = useState(false);
  const [myStoriesExtraCursor, setMyStoriesExtraCursor] = useState<PaginationCursor>(null);
  const [myStoriesExtraHasMore, setMyStoriesExtraHasMore] = useState(false);
  const [hasLoadedMoreMyStories, setHasLoadedMoreMyStories] = useState(false);
  const [loadingMoreMyStories, setLoadingMoreMyStories] = useState(false);

  const [liveCustomSalons, setLiveCustomSalons] = useState<CustomSalon[]>([]);
  const [extraCustomSalons, setExtraCustomSalons] = useState<CustomSalon[]>([]);
  const [customSalonsLiveCursor, setCustomSalonsLiveCursor] = useState<PaginationCursor>(null);
  const [customSalonsLiveHasMore, setCustomSalonsLiveHasMore] = useState(false);
  const [customSalonsExtraCursor, setCustomSalonsExtraCursor] = useState<PaginationCursor>(null);
  const [customSalonsExtraHasMore, setCustomSalonsExtraHasMore] = useState(false);
  const [hasLoadedMoreCustomSalons, setHasLoadedMoreCustomSalons] = useState(false);
  const [loadingMoreCustomSalons, setLoadingMoreCustomSalons] = useState(false);
  const [customSalonsLoaded, setCustomSalonsLoaded] = useState(false);
  const [customSalonFilter, setCustomSalonFilter] = useState<'all' | 'public' | 'private'>('all');

  const [liveExchanges, setLiveExchanges] = useState<Exchange[]>([]);
  const [extraExchanges, setExtraExchanges] = useState<Exchange[]>([]);
  const [exchangesLiveCursor, setExchangesLiveCursor] = useState<PaginationCursor>(null);
  const [exchangesLiveHasMore, setExchangesLiveHasMore] = useState(false);
  const [exchangesExtraCursor, setExchangesExtraCursor] = useState<PaginationCursor>(null);
  const [exchangesExtraHasMore, setExchangesExtraHasMore] = useState(false);
  const [hasLoadedMoreExchanges, setHasLoadedMoreExchanges] = useState(false);
  const [loadingMoreExchanges, setLoadingMoreExchanges] = useState(false);

  const [bookmarks, setBookmarks] = useState<StoryBookmark[]>([]);
  const [userQuotes, setUserQuotes] = useState<StoryQuote[]>([]);
  const [myReposts, setMyReposts] = useState<StoryRepost[]>([]);

  const [liveProfiles, setLiveProfiles] = useState<PublicProfile[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<PublicProfile[]>([]);
  const [profilesLiveCursor, setProfilesLiveCursor] = useState<PaginationCursor>(null);
  const [profilesLiveHasMore, setProfilesLiveHasMore] = useState(false);
  const [profilesExtraCursor, setProfilesExtraCursor] = useState<PaginationCursor>(null);
  const [profilesExtraHasMore, setProfilesExtraHasMore] = useState(false);
  const [hasLoadedMoreProfiles, setHasLoadedMoreProfiles] = useState(false);
  const [loadingMoreProfiles, setLoadingMoreProfiles] = useState(false);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [storiesLoaded, setStoriesLoaded] = useState(false);

  const [userRelationships, setUserRelationships] = useState<UserRelationship[]>([]);
  const [myModerationCases, setMyModerationCases] = useState<ModerationCase[]>([]);
  const [userWarnings, setUserWarnings] = useState<MemberWarning[]>([]);
  const [liveAllCases, setLiveAllCases] = useState<ModerationCase[]>([]);
  const [extraAllCases, setExtraAllCases] = useState<ModerationCase[]>([]);
  const [allCasesLiveCursor, setAllCasesLiveCursor] = useState<PaginationCursor>(null);
  const [allCasesLiveHasMore, setAllCasesLiveHasMore] = useState(false);
  const [allCasesExtraCursor, setAllCasesExtraCursor] = useState<PaginationCursor>(null);
  const [allCasesExtraHasMore, setAllCasesExtraHasMore] = useState(false);
  const [hasLoadedMoreAllCases, setHasLoadedMoreAllCases] = useState(false);
  const [loadingMoreAllCases, setLoadingMoreAllCases] = useState(false);
  const [badgePendingModerationCount, setBadgePendingModerationCount] = useState(0);
  const [allWarnings, setAllWarnings] = useState<MemberWarning[]>([]);
  const [predefinedSalonModerators, setPredefinedSalonModerators] = useState<
    Record<StoryThemeId, PredefinedSalonModerator[]>
  >(() => ({
    creation: [],
    rencontres: [],
    solitudes: [],
    'premiers-elans': [],
    quotidien: [],
    faq: [],
  }));
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null);
  const [ackBannerBusyId, setAckBannerBusyId] = useState<string | null>(null);
  const [journalSubTabRequest, setJournalSubTabRequest] = useState<{
    tab: JournalSubTab;
    nonce: number;
  } | null>(null);
  const [appAnnouncements, setAppAnnouncements] = useState<AppAnnouncement[]>([]);
  const [memberWelcomes, setMemberWelcomes] = useState<MemberWelcome[]>([]);
  const [lastSeenAnnouncementMs, setLastSeenAnnouncementMs] = useState<number>(0);
  const [appFeedbackReports, setAppFeedbackReports] = useState<AppFeedbackReport[]>([]);
  const [adminFeedbackBadgeCount, setAdminFeedbackBadgeCount] = useState<number>(0);
  const [settingsTabRequest, setSettingsTabRequest] = useState<{
    tab: ProfileSettingsTab;
    nonce: number;
  } | null>(null);
  const [feedbackDefaultArea, setFeedbackDefaultArea] = useState<string>('Général');

  const publicStories = useMemo(
    () => mergePaginatedItems(livePublicStories, extraPublicStories, (s) => s.storyId),
    [livePublicStories, extraPublicStories]
  );
  const myStories = useMemo(
    () => mergePaginatedItems(liveMyStories, extraMyStories, (s) => s.storyId),
    [liveMyStories, extraMyStories]
  );
  const customSalons = useMemo(
    () => mergePaginatedItems(liveCustomSalons, extraCustomSalons, (s) => s.salonId),
    [liveCustomSalons, extraCustomSalons]
  );
  const exchanges = useMemo(
    () => mergePaginatedItems(liveExchanges, extraExchanges, (e) => e.exchangeId),
    [liveExchanges, extraExchanges]
  );
  const discoverableProfiles = useMemo(
    () => mergePaginatedItems(liveProfiles, extraProfiles, (p) => p.userId),
    [liveProfiles, extraProfiles]
  );
  const allModerationCases = useMemo(
    () => mergePaginatedItems(liveAllCases, extraAllCases, (c) => c.caseId),
    [liveAllCases, extraAllCases]
  );

  const [feedFilter, setFeedFilter] = useState<StoryFilterState>(() =>
    createDefaultStoryFilterState('recent')
  );
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [salonImgFailedMap, setSalonImgFailedMap] = useState<Record<string, boolean>>({});
  const [customSalonImgFailedMap, setCustomSalonImgFailedMap] = useState<Record<string, boolean>>({});

  const [readingStory, setReadingStory] = useState<Story | null>(null);
  const [repostingStory, setRepostingStory] = useState<Story | null>(null);
  const [sharingStory, setSharingStory] = useState<Story | null>(null);
  const [selectedExchangeId, setSelectedExchangeId] = useState<string | null>(null);
  const [pendingDirectRecipientId, setPendingDirectRecipientId] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [composerDefaults, setComposerDefaults] = useState<{
    theme: StoryThemeId;
    scope: 'salon' | 'pelemele';
    prompt?: string;
    starter?: string;
    customSalonId?: string | null;
    format?: StoryFormat;
    romanMode?: 'new' | 'append';
    novelId?: string | null;
    novelGenre?: NovelGenre;
  }>({ theme: 'creation', scope: 'salon', customSalonId: null });

  const [customSalonModalOpen, setCustomSalonModalOpen] = useState(false);
  const [editingCustomSalon, setEditingCustomSalon] = useState<CustomSalon | null>(null);
  const [batchPrivatizeBusy, setBatchPrivatizeBusy] = useState(false);

  const [toastNotice, setToastNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubStories = subscribeToPublicStories((stories, meta) => {
      setLivePublicStories(stories);
      setPublicStoriesLiveCursor(meta?.lastDoc ?? null);
      setPublicStoriesLiveHasMore(Boolean(meta?.hasMore));
      setStoriesLoaded(true);
    });
    const unsubAnnouncements = subscribeToAppAnnouncements(setAppAnnouncements);
    const unsubWelcomes = subscribeToMemberWelcomes(setMemberWelcomes);
    return () => {
      unsubStories();
      unsubAnnouncements();
      unsubWelcomes();
    };
  }, []);

  const isSignedIn = Boolean(user);

  useEffect(() => {
    setExtraCustomSalons([]);
    setCustomSalonsLiveCursor(null);
    setCustomSalonsLiveHasMore(false);
    setCustomSalonsExtraCursor(null);
    setCustomSalonsExtraHasMore(false);
    setHasLoadedMoreCustomSalons(false);
    const unsubSalons = subscribeToCustomSalons((salons, meta) => {
      setLiveCustomSalons(salons);
      setCustomSalonsLiveCursor(meta?.lastDoc ?? null);
      setCustomSalonsLiveHasMore(Boolean(meta?.hasMore));
      setCustomSalonsLoaded(true);
    }, isSignedIn);
    return () => unsubSalons();
  }, [isSignedIn]);

  const isModerationAdmin = isModerationAdminEmail(user?.email);

  const adminUserIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of discoverableProfiles) {
      if (p.isAdmin) ids.add(p.userId);
    }
    if (user && (isModerationAdmin || profile?.isAdmin)) {
      ids.add(user.uid);
    }
    return ids;
  }, [discoverableProfiles, user, isModerationAdmin, profile?.isAdmin]);

  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const prevUid = prevUserIdRef.current;
    const nextUid = user?.uid ?? null;
    if (prevUid !== nextUid) {
      prevUserIdRef.current = nextUid;
      setLiveMyStories([]);
      setExtraMyStories([]);
      setMyStoriesLiveCursor(null);
      setMyStoriesLiveHasMore(false);
      setMyStoriesExtraCursor(null);
      setMyStoriesExtraHasMore(false);
      setHasLoadedMoreMyStories(false);

      setLiveExchanges([]);
      setExtraExchanges([]);
      setExchangesLiveCursor(null);
      setExchangesLiveHasMore(false);
      setExchangesExtraCursor(null);
      setExchangesExtraHasMore(false);
      setHasLoadedMoreExchanges(false);

      setBookmarks([]);
      setUserQuotes([]);
      setMyReposts([]);
      setUserRelationships([]);
      setMyModerationCases([]);
      setUserWarnings([]);

      setLiveAllCases([]);
      setExtraAllCases([]);
      setAllCasesLiveCursor(null);
      setAllCasesLiveHasMore(false);
      setAllCasesExtraCursor(null);
      setAllCasesExtraHasMore(false);
      setHasLoadedMoreAllCases(false);
      setBadgePendingModerationCount(0);

      setAllWarnings([]);
      setAppFeedbackReports([]);
      setAdminFeedbackBadgeCount(0);
      setSelectedExchangeId(null);
      setPendingDirectRecipientId(null);
      setComposerOpen(false);
      setEditingStory(null);
      setReadingStory(null);
      setRepostingStory(null);
      setSharingStory(null);
      setCustomSalonModalOpen(false);
      setEditingCustomSalon(null);
      setReportDraft(null);
      setSettingsTabRequest(null);
      if (prevUid && selectedMemberId === prevUid) {
        setSelectedMemberId(null);
      }
      if (prevUid && nextUid && prevUid !== nextUid) {
        const nextLabel = user?.displayName || user?.email || 'le nouveau compte';
        setToastNotice(`Compte actif basculé sur ${nextLabel}.`);
      }
    }

    if (!user) {
      setLiveProfiles([]);
      setExtraProfiles([]);
      setProfilesLiveCursor(null);
      setProfilesLiveHasMore(false);
      setProfilesExtraCursor(null);
      setProfilesExtraHasMore(false);
      setHasLoadedMoreProfiles(false);
      setProfilesLoaded(false);
      setLastSeenAnnouncementMs(0);
      return;
    }
    setLastSeenAnnouncementMs(readLastSeenAnnouncementMs(user.uid));
    const unsubMyStories = subscribeToUserStories(user.uid, (stories, meta) => {
      setLiveMyStories(stories);
      setMyStoriesLiveCursor(meta?.lastDoc ?? null);
      setMyStoriesLiveHasMore(Boolean(meta?.hasMore));
    });
    const unsubExchanges = subscribeToUserExchanges(user.uid, (list, meta) => {
      setLiveExchanges(list);
      setExchangesLiveCursor(meta?.lastDoc ?? null);
      setExchangesLiveHasMore(Boolean(meta?.hasMore));
    });
    const unsubBookmarks = subscribeToUserBookmarks(user.uid, setBookmarks);
    const unsubMyReposts = subscribeToProfileReposts(user.uid, user.uid, setMyReposts);
    const unsubProfiles = subscribeToDiscoverableProfiles((profilesList, meta) => {
      setLiveProfiles(profilesList);
      setProfilesLiveCursor(meta?.lastDoc ?? null);
      setProfilesLiveHasMore(Boolean(meta?.hasMore));
      setProfilesLoaded(true);
    });
    const unsubRelationships = subscribeToUserRelationships(user.uid, setUserRelationships);
    const unsubMyCases = subscribeToMyModerationCases(user.uid, setMyModerationCases);
    const unsubWarnings = subscribeToUserWarnings(user.uid, setUserWarnings);

    return () => {
      unsubMyStories();
      unsubExchanges();
      unsubBookmarks();
      unsubMyReposts();
      unsubProfiles();
      unsubRelationships();
      unsubMyCases();
      unsubWarnings();
    };
  }, [user]);

  // Scoped listener: predefined salon moderators (signed-in only, active scope only)
  useEffect(() => {
    if (!user) {
      setPredefinedSalonModerators({
        creation: [],
        rencontres: [],
        solitudes: [],
        'premiers-elans': [],
        quotidien: [],
        faq: [],
      });
      return;
    }
    if (activeTab === 'moderation' || activeTab === 'membres') {
      return subscribeToAllPredefinedSalonModerators(setPredefinedSalonModerators);
    }
    if (activeTab === 'recits' && activeSalonId) {
      return subscribeToPredefinedSalonModerators(activeSalonId, (list) =>
        setPredefinedSalonModerators((prev) => ({ ...prev, [activeSalonId]: list }))
      );
    }
    if (readingStory && !readingStory.customSalonId && readingStory.storyScope !== 'pelemele') {
      const targetTheme = readingStory.theme;
      return subscribeToPredefinedSalonModerators(targetTheme, (list) =>
        setPredefinedSalonModerators((prev) => ({ ...prev, [targetTheme]: list }))
      );
    }
  }, [
    user?.uid,
    activeTab,
    activeSalonId,
    readingStory?.storyId,
    readingStory?.theme,
    readingStory?.customSalonId,
    readingStory?.storyScope,
  ]);

  // Scoped listener: user quotes (only needed in Journal or Reader modal)
  useEffect(() => {
    if (!user || (activeTab !== 'carnet' && !readingStory)) {
      setUserQuotes([]);
      return;
    }
    return subscribeToUserQuotes(user.uid, setUserQuotes);
  }, [user?.uid, activeTab, Boolean(readingStory)]);

  // Scoped listener: app feedback reports (full list on Membres/Settings, lightweight count badge elsewhere for admin)
  useEffect(() => {
    if (!user) {
      setAppFeedbackReports([]);
      setAdminFeedbackBadgeCount(0);
      return;
    }
    if (activeTab === 'membres') {
      return isModerationAdmin
        ? subscribeToAllAppFeedbackReports(setAppFeedbackReports)
        : subscribeToMyAppFeedbackReports(user.uid, setAppFeedbackReports);
    }
    setAppFeedbackReports([]);
    if (isModerationAdmin) {
      return subscribeToNewAppFeedbackBadgeCount(setAdminFeedbackBadgeCount);
    }
    setAdminFeedbackBadgeCount(0);
  }, [user?.uid, isModerationAdmin, activeTab]);

  // Scoped listener: admin moderation cases & all warnings (full lists only on Moderation tab; pending badge count elsewhere)
  useEffect(() => {
    if (!user || !isModerationAdmin) {
      setLiveAllCases([]);
      setExtraAllCases([]);
      setAllWarnings([]);
      setBadgePendingModerationCount(0);
      return;
    }
    if (activeTab === 'moderation') {
      const unsubCases = subscribeToAllModerationCases((cases, meta) => {
        setLiveAllCases(cases);
        setAllCasesLiveCursor(meta?.lastDoc ?? null);
        setAllCasesLiveHasMore(Boolean(meta?.hasMore));
      });
      const unsubWarnings = subscribeToAllWarnings(setAllWarnings);
      return () => {
        unsubCases();
        unsubWarnings();
      };
    }
    setLiveAllCases([]);
    setExtraAllCases([]);
    setAllCasesLiveCursor(null);
    setAllCasesLiveHasMore(false);
    setAllCasesExtraCursor(null);
    setAllCasesExtraHasMore(false);
    setHasLoadedMoreAllCases(false);
    setAllWarnings([]);
    return subscribeToPendingModerationCasesCount(setBadgePendingModerationCount);
  }, [user?.uid, isModerationAdmin, activeTab]);

  const hasMorePublicStories = hasLoadedMorePublicStories
    ? publicStoriesExtraHasMore
    : publicStoriesLiveHasMore;
  const hasMoreMyStories = hasLoadedMoreMyStories
    ? myStoriesExtraHasMore
    : myStoriesLiveHasMore;
  const hasMoreCustomSalons = hasLoadedMoreCustomSalons
    ? customSalonsExtraHasMore
    : customSalonsLiveHasMore;
  const hasMoreExchanges = hasLoadedMoreExchanges
    ? exchangesExtraHasMore
    : exchangesLiveHasMore;
  const hasMoreProfiles = hasLoadedMoreProfiles
    ? profilesExtraHasMore
    : profilesLiveHasMore;
  const hasMoreAllCases = hasLoadedMoreAllCases
    ? allCasesExtraHasMore
    : allCasesLiveHasMore;

  const handleLoadMorePublicStories = useCallback(async () => {
    const cursor = hasLoadedMorePublicStories ? publicStoriesExtraCursor : publicStoriesLiveCursor;
    if (!cursor || loadingMorePublicStories) return;
    setLoadingMorePublicStories(true);
    try {
      const res = await fetchMorePublicStories(cursor);
      setExtraPublicStories((prev) => mergePaginatedItems(prev, res.items, (s) => s.storyId));
      setPublicStoriesExtraCursor(res.lastDoc);
      setPublicStoriesExtraHasMore(res.hasMore);
      setHasLoadedMorePublicStories(true);
    } finally {
      setLoadingMorePublicStories(false);
    }
  }, [
    hasLoadedMorePublicStories,
    publicStoriesExtraCursor,
    publicStoriesLiveCursor,
    loadingMorePublicStories,
  ]);

  const handleLoadMoreMyStories = useCallback(async () => {
    if (!user) return;
    const cursor = hasLoadedMoreMyStories ? myStoriesExtraCursor : myStoriesLiveCursor;
    if (!cursor || loadingMoreMyStories) return;
    setLoadingMoreMyStories(true);
    try {
      const res = await fetchMoreUserStories(user.uid, cursor);
      setExtraMyStories((prev) => mergePaginatedItems(prev, res.items, (s) => s.storyId));
      setMyStoriesExtraCursor(res.lastDoc);
      setMyStoriesExtraHasMore(res.hasMore);
      setHasLoadedMoreMyStories(true);
    } finally {
      setLoadingMoreMyStories(false);
    }
  }, [
    user,
    hasLoadedMoreMyStories,
    myStoriesExtraCursor,
    myStoriesLiveCursor,
    loadingMoreMyStories,
  ]);

  const handleLoadMoreCustomSalons = useCallback(async () => {
    const cursor = hasLoadedMoreCustomSalons ? customSalonsExtraCursor : customSalonsLiveCursor;
    if (!cursor || loadingMoreCustomSalons) return;
    setLoadingMoreCustomSalons(true);
    try {
      const res = await fetchMoreCustomSalons(isSignedIn, cursor);
      setExtraCustomSalons((prev) => mergePaginatedItems(prev, res.items, (s) => s.salonId));
      setCustomSalonsExtraCursor(res.lastDoc);
      setCustomSalonsExtraHasMore(res.hasMore);
      setHasLoadedMoreCustomSalons(true);
    } finally {
      setLoadingMoreCustomSalons(false);
    }
  }, [
    isSignedIn,
    hasLoadedMoreCustomSalons,
    customSalonsExtraCursor,
    customSalonsLiveCursor,
    loadingMoreCustomSalons,
  ]);

  const handleLoadMoreExchanges = useCallback(async () => {
    if (!user) return;
    const cursor = hasLoadedMoreExchanges ? exchangesExtraCursor : exchangesLiveCursor;
    if (!cursor || loadingMoreExchanges) return;
    setLoadingMoreExchanges(true);
    try {
      const res = await fetchMoreUserExchanges(user.uid, cursor);
      setExtraExchanges((prev) => mergePaginatedItems(prev, res.items, (e) => e.exchangeId));
      setExchangesExtraCursor(res.lastDoc);
      setExchangesExtraHasMore(res.hasMore);
      setHasLoadedMoreExchanges(true);
    } finally {
      setLoadingMoreExchanges(false);
    }
  }, [
    user,
    hasLoadedMoreExchanges,
    exchangesExtraCursor,
    exchangesLiveCursor,
    loadingMoreExchanges,
  ]);

  const handleLoadMoreProfiles = useCallback(async () => {
    const cursor = hasLoadedMoreProfiles ? profilesExtraCursor : profilesLiveCursor;
    if (!cursor || loadingMoreProfiles) return;
    setLoadingMoreProfiles(true);
    try {
      const res = await fetchMoreDiscoverableProfiles(cursor);
      setExtraProfiles((prev) => mergePaginatedItems(prev, res.items, (p) => p.userId));
      setProfilesExtraCursor(res.lastDoc);
      setProfilesExtraHasMore(res.hasMore);
      setHasLoadedMoreProfiles(true);
    } finally {
      setLoadingMoreProfiles(false);
    }
  }, [
    hasLoadedMoreProfiles,
    profilesExtraCursor,
    profilesLiveCursor,
    loadingMoreProfiles,
  ]);

  const handleLoadMoreAllCases = useCallback(async () => {
    const cursor = hasLoadedMoreAllCases ? allCasesExtraCursor : allCasesLiveCursor;
    if (!cursor || loadingMoreAllCases) return;
    setLoadingMoreAllCases(true);
    try {
      const res = await fetchMoreAllModerationCases(cursor);
      setExtraAllCases((prev) => mergePaginatedItems(prev, res.items, (c) => c.caseId));
      setAllCasesExtraCursor(res.lastDoc);
      setAllCasesExtraHasMore(res.hasMore);
      setHasLoadedMoreAllCases(true);
    } finally {
      setLoadingMoreAllCases(false);
    }
  }, [
    hasLoadedMoreAllCases,
    allCasesExtraCursor,
    allCasesLiveCursor,
    loadingMoreAllCases,
  ]);

  useEffect(() => {
    if (!readingStory) return;
    const updated =
      publicStories.find((s) => s.storyId === readingStory.storyId) ??
      myStories.find((s) => s.storyId === readingStory.storyId);
    if (updated) {
      setReadingStory(updated);
    }
  }, [publicStories, myStories, readingStory?.storyId]);

  const exchangeSeenMsRef = useRef<Map<string, number>>(new Map());
  const exchangesHydratedForUserRef = useRef<string | null>(null);
  const notifiedAnnouncementIdsRef = useRef<Set<string>>(new Set());
  const announcementsHydratedRef = useRef(false);
  const notifiedWelcomeIdsRef = useRef<Set<string>>(new Set());
  const memberWelcomesHydratedRef = useRef(false);

  // Real-time browser/PWA notifications for newly arriving private messages
  useEffect(() => {
    if (!user) {
      exchangeSeenMsRef.current.clear();
      exchangesHydratedForUserRef.current = null;
      return;
    }

    const toMs = (ex: Exchange) =>
      Math.max(
        ex.updatedAt && typeof ex.updatedAt.toMillis === 'function' ? ex.updatedAt.toMillis() : 0,
        ex.createdAt && typeof ex.createdAt.toMillis === 'function' ? ex.createdAt.toMillis() : 0
      );

    if (exchangesHydratedForUserRef.current !== user.uid) {
      exchangeSeenMsRef.current.clear();
      for (const ex of exchanges) {
        exchangeSeenMsRef.current.set(ex.exchangeId, toMs(ex));
      }
      exchangesHydratedForUserRef.current = user.uid;
      return;
    }

    const hiddenSet = new Set(userRelationships.map((r) => r.targetUserId));
    const prefs = readNotificationPreferences(user.uid);
    const canNotify =
      (isCapacitorNativePlatform()
        ? getBrowserNotificationPermission() !== 'denied'
        : getBrowserNotificationPermission() === 'granted') &&
      prefs.enabled &&
      prefs.messages;

    for (const ex of exchanges) {
      const nextMs = toMs(ex);
      const prevMs = exchangeSeenMsRef.current.get(ex.exchangeId) ?? 0;
      exchangeSeenMsRef.current.set(ex.exchangeId, Math.max(prevMs, nextMs));

      if (nextMs <= prevMs) continue;
      if ((ex.hiddenFor ?? []).includes(user.uid)) continue;
      if (!ex.lastSenderId || ex.lastSenderId === user.uid) continue;
      if (hiddenSet.has(ex.lastSenderId)) continue;

      const viewingSameThread =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        activeTab === 'passerelles' &&
        selectedExchangeId === ex.exchangeId;

      if (!canNotify || viewingSameThread) continue;

      const senderName =
        ex.lastSenderId === ex.initiatorId ? ex.initiatorName : ex.recipientName;
      const body =
        ex.lastMessagePreview?.trim() ||
        (ex.storyTitle && ex.kind !== 'direct'
          ? `Nouveau message à propos de « ${ex.storyTitle} »`
          : 'Nouveau message privé dans vos passerelles.');

      void dispatchBrowserNotification({
        title: `Message de ${senderName || 'un membre'}`,
        body,
        tag: `lisiere-msg-${ex.exchangeId}`,
        url: `/passerelles?exchange=${encodeURIComponent(ex.exchangeId)}`,
        onNavigate: () => {
          setSelectedExchangeId(ex.exchangeId);
          navigateTo('passerelles');
        },
      });
    }
  }, [exchanges, user, userRelationships, activeTab, selectedExchangeId]);

  // Real-time browser/PWA notifications for new announcements, updates & fixes
  useEffect(() => {
    if (appAnnouncements.length === 0) return;

    const prefs = readNotificationPreferences(user?.uid);
    const canNotify =
      (isCapacitorNativePlatform()
        ? getBrowserNotificationPermission() !== 'denied'
        : getBrowserNotificationPermission() === 'granted') &&
      prefs.enabled &&
      prefs.announcements;

    const newestMs = appAnnouncements.reduce(
      (max, item) => Math.max(max, getAnnouncementTimestampMs(item)),
      0
    );

    if (!announcementsHydratedRef.current) {
      announcementsHydratedRef.current = true;
      const storedWatermark = readLastNotifiedAnnouncementMs(user?.uid);
      if (storedWatermark === 0 && newestMs > 0) {
        writeLastNotifiedAnnouncementMs(user?.uid, newestMs);
        for (const item of appAnnouncements) {
          notifiedAnnouncementIdsRef.current.add(item.announcementId);
        }
        return;
      }
      if (!canNotify) {
        for (const item of appAnnouncements) {
          notifiedAnnouncementIdsRef.current.add(item.announcementId);
        }
        return;
      }
    }

    const lastNotifiedMs = readLastNotifiedAnnouncementMs(user?.uid);
    let maxDispatchedMs = lastNotifiedMs;

    for (const item of appAnnouncements) {
      const itemMs = getAnnouncementTimestampMs(item);
      if (notifiedAnnouncementIdsRef.current.has(item.announcementId)) continue;
      if (itemMs <= lastNotifiedMs) {
        notifiedAnnouncementIdsRef.current.add(item.announcementId);
        continue;
      }

      notifiedAnnouncementIdsRef.current.add(item.announcementId);
      if (!canNotify) continue;

      maxDispatchedMs = Math.max(maxDispatchedMs, itemMs);
      const categoryHeading =
        item.category === 'correctif'
          ? 'Correctif appliqué sur Lisière'
          : item.category === 'amelioration'
            ? 'Amélioration sur Lisière'
            : item.category === 'nouveaute'
              ? 'Nouveauté sur Lisière'
              : 'Annonce Lisière';

      void dispatchBrowserNotification({
        title: categoryHeading,
        body: `${item.title} — ${item.summary}`,
        tag: `lisiere-ann-${item.announcementId}`,
        url: '/?view=nouveautes',
        onNavigate: () => {
          void handleOpenSettingsTab('announcements');
        },
      });
    }

    if (maxDispatchedMs > lastNotifiedMs) {
      writeLastNotifiedAnnouncementMs(user?.uid, maxDispatchedMs);
    }
  }, [appAnnouncements, user?.uid]);

  // Real-time browser/PWA notifications for newly arriving member welcomes
  useEffect(() => {
    if (memberWelcomes.length === 0) return;

    const prefs = readNotificationPreferences(user?.uid);
    const canNotify =
      (isCapacitorNativePlatform()
        ? getBrowserNotificationPermission() !== 'denied'
        : getBrowserNotificationPermission() === 'granted') &&
      prefs.enabled &&
      prefs.announcements;

    const hiddenSet = new Set(userRelationships.map((r) => r.targetUserId));
    const newestMs = memberWelcomes.reduce(
      (max, item) => Math.max(max, getWelcomeTimestampMs(item)),
      0
    );

    if (!memberWelcomesHydratedRef.current) {
      memberWelcomesHydratedRef.current = true;
      const storedWatermark = readLastNotifiedWelcomeMs(user?.uid);
      if (storedWatermark === 0 && newestMs > 0) {
        writeLastNotifiedWelcomeMs(user?.uid, newestMs);
        for (const item of memberWelcomes) {
          notifiedWelcomeIdsRef.current.add(item.userId);
        }
        return;
      }
      if (!canNotify) {
        for (const item of memberWelcomes) {
          notifiedWelcomeIdsRef.current.add(item.userId);
        }
        return;
      }
    }

    const lastNotifiedMs = readLastNotifiedWelcomeMs(user?.uid);
    let maxDispatchedMs = lastNotifiedMs;

    for (const item of memberWelcomes) {
      const itemMs = getWelcomeTimestampMs(item);
      if (notifiedWelcomeIdsRef.current.has(item.userId)) continue;
      if (itemMs <= lastNotifiedMs) {
        notifiedWelcomeIdsRef.current.add(item.userId);
        continue;
      }

      notifiedWelcomeIdsRef.current.add(item.userId);
      if (!canNotify) continue;

      const isOwnWelcome = Boolean(user?.uid && item.userId === user.uid);
      if (!isOwnWelcome && hiddenSet.has(item.userId)) continue;

      maxDispatchedMs = Math.max(maxDispatchedMs, itemMs);
      if (isOwnWelcome) {
        void dispatchBrowserNotification({
          title: `Bienvenue sur Lisière, ${item.displayName} !`,
          body: 'Votre annonce de bienvenue est en ligne. Installez-vous dans les salons ou explorez les profils.',
          tag: `lisiere-welcome-self-${item.userId}`,
          url: '/?view=nouveautes',
          onNavigate: () => {
            void handleOpenSettingsTab('announcements');
          },
        });
      } else {
        void dispatchBrowserNotification({
          title: 'Nouveau membre sur Lisière',
          body: `Bienvenue à ${item.displayName} qui vient de nous rejoindre !`,
          tag: `lisiere-welcome-${item.userId}`,
          url: `/membres/${encodeURIComponent(item.userId)}`,
          onNavigate: () => {
            navigateTo('membres', null, item.userId);
          },
        });
      }
    }

    if (maxDispatchedMs > lastNotifiedMs) {
      writeLastNotifiedWelcomeMs(user?.uid, maxDispatchedMs);
    }
  }, [memberWelcomes, user?.uid, userRelationships]);

  const hiddenMemberIds = useMemo(
    () => new Set(userRelationships.map((r) => r.targetUserId)),
    [userRelationships]
  );

  const visibleExchangesCount = useMemo(() => {
    if (!user) return 0;
    return exchanges.filter((ex) => !(ex.hiddenFor ?? []).includes(user.uid)).length;
  }, [exchanges, user]);

  const bookmarkedStoryIds = useMemo(
    () => new Set(bookmarks.map((b) => b.storyId)),
    [bookmarks]
  );

  const repostedStoryIds = useMemo(
    () => new Set(myReposts.map((r) => r.storyId)),
    [myReposts]
  );

  const unreadAnnouncementsCount = useMemo(
    () =>
      user
        ? getUnreadAnnouncementsCount(appAnnouncements, lastSeenAnnouncementMs, memberWelcomes)
        : 0,
    [user, appAnnouncements, lastSeenAnnouncementMs, memberWelcomes]
  );

  const newFeedbackCount = useMemo(() => {
    if (!isModerationAdmin) return 0;
    if (activeTab === 'membres') {
      return appFeedbackReports.filter((r) => r.status === 'nouveau').length;
    }
    return adminFeedbackBadgeCount;
  }, [isModerationAdmin, activeTab, appFeedbackReports, adminFeedbackBadgeCount]);

  const handleMarkAnnouncementsSeen = useCallback(() => {
    if (!user) return;
    const latestAnnMs = appAnnouncements.reduce(
      (max, item) => Math.max(max, getAnnouncementTimestampMs(item)),
      0
    );
    const latestWelcomeMs = memberWelcomes.reduce(
      (max, item) => Math.max(max, getWelcomeTimestampMs(item)),
      0
    );
    const nextMs = markAnnouncementsSeenNow(user.uid, Math.max(latestAnnMs, latestWelcomeMs));
    setLastSeenAnnouncementMs(nextMs);
  }, [user, appAnnouncements, memberWelcomes]);

  const handleToggleBookmark = async (story: Story) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    try {
      const added = await toggleStoryBookmark(user.uid, story);
      showNotice(
        added
          ? 'Histoire enregistrée dans « À lire plus tard ».'
          : 'Histoire retirée de vos favoris.'
      );
    } catch {
      showNotice('Impossible d’enregistrer cette histoire pour le moment.');
    }
  };

  const handleOpenRepost = async (story: Story) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setRepostingStory(story);
  };

  const handleEditRepost = async (repost: StoryRepost) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    const localMatch =
      publicStories.find((s) => s.storyId === repost.storyId) ??
      myStories.find((s) => s.storyId === repost.storyId);
    if (localMatch) {
      setRepostingStory(localMatch);
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'stories', repost.storyId));
      if (snap.exists()) {
        setRepostingStory(snap.data() as Story);
        return;
      }
    } catch {
      // Fall back to minimal stub constructed from repost metadata
    }
    const fallbackStory: Story = {
      storyId: repost.storyId,
      authorId: repost.storyAuthorId,
      authorName: repost.storyAuthorName,
      title: repost.storyTitle,
      excerpt: repost.storyExcerpt,
      content: '',
      theme: repost.storyTheme,
      storyScope: repost.storyScope,
      customSalonId: repost.customSalonId,
      customSalonName: repost.customSalonName,
      storyFormat: repost.storyFormat,
      promptQuestion: '',
      visibility: 'public',
      readingMinutes: repost.readingMinutes,
      resonanceCount: 0,
      echoCount: 0,
      createdAt: repost.createdAt,
      updatedAt: repost.updatedAt,
    };
    setRepostingStory(fallbackStory);
  };

  const showNotice = (msg: string) => {
    setToastNotice(msg);
    window.setTimeout(() => {
      setToastNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const openComposer = async (options?: {
    theme?: StoryThemeId;
    scope?: 'salon' | 'pelemele';
    prompt?: string;
    starter?: string;
    customSalonId?: string | null;
    format?: StoryFormat;
    romanMode?: 'new' | 'append';
    novelId?: string | null;
    novelGenre?: NovelGenre;
    edit?: Story | null;
  }) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (options?.edit && options.edit.authorId !== user.uid) {
      showNotice('Ce récit appartient à un autre compte Google et ne peut pas être modifié ici.');
      return;
    }
    setEditingStory(options?.edit ?? null);
    setComposerDefaults({
      theme: options?.theme ?? 'creation',
      scope: options?.scope ?? 'salon',
      prompt: options?.prompt,
      starter: options?.starter,
      customSalonId: options?.customSalonId ?? null,
      format: options?.format ?? 'confession',
      romanMode: options?.romanMode ?? 'new',
      novelId: options?.novelId ?? null,
      novelGenre: options?.novelGenre,
    });
    setComposerOpen(true);
  };

  const openCustomSalonModal = async (salonToEdit: CustomSalon | null = null) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    setEditingCustomSalon(salonToEdit);
    setCustomSalonModalOpen(true);
  };

  const openStoryReader = (story: Story, skipHistoryPush = false) => {
    setReadingStory(story);
    if (
      !skipHistoryPush &&
      story.visibility === 'public' &&
      story.customSalonVisibility !== 'private'
    ) {
      const targetPath = `/histoires/${encodeURIComponent(story.storyId)}`;
      if (window.location.pathname !== targetPath) {
        if (!window.location.pathname.startsWith('/histoires/')) {
          storyRouteReturnPathRef.current = window.location.pathname;
        }
        window.history.pushState(
          {
            tab: activeTab,
            salonId: activeSalonId,
            memberId: selectedMemberId,
            customSalonId: activeCustomSalonId,
            storyId: story.storyId,
          },
          '',
          targetPath
        );
      }
    }
  };

  const closeStoryReader = () => {
    setReadingStory(null);
    if (window.location.pathname.startsWith('/histoires/')) {
      const backPath =
        storyRouteReturnPathRef.current &&
        !storyRouteReturnPathRef.current.startsWith('/histoires/')
          ? storyRouteReturnPathRef.current
          : buildLocationPath(activeTab, activeSalonId, selectedMemberId, activeCustomSalonId);
      storyRouteReturnPathRef.current = null;
      window.history.replaceState(
        {
          tab: activeTab,
          salonId: activeSalonId,
          memberId: selectedMemberId,
          customSalonId: activeCustomSalonId,
        },
        '',
        backPath
      );
    }
  };

  const handleOpenStoryById = async (storyId: string, skipHistoryPush = false) => {
    const localMatch =
      publicStories.find((s) => s.storyId === storyId) ??
      myStories.find((s) => s.storyId === storyId);
    if (localMatch) {
      openStoryReader(localMatch, skipHistoryPush);
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'stories', storyId));
      if (snap.exists()) {
        openStoryReader(snap.data() as Story, skipHistoryPush);
      } else {
        showNotice('Ce récit n’est plus accessible dans le salon.');
        if (window.location.pathname.startsWith('/histoires/')) {
          window.history.replaceState({}, '', '/histoires');
        }
      }
    } catch {
      showNotice('Ce récit n’est plus accessible.');
      if (window.location.pathname.startsWith('/histoires/')) {
        window.history.replaceState({}, '', '/histoires');
      }
    }
  };

  const hiddenUserIds = useMemo(
    () => new Set(userRelationships.map((r) => r.targetUserId)),
    [userRelationships]
  );

  const visiblePublicStories = useMemo(() => {
    if (hiddenUserIds.size === 0) return publicStories;
    return publicStories.filter(
      (story) => !hiddenUserIds.has(story.authorId) || story.authorId === user?.uid
    );
  }, [publicStories, hiddenUserIds, user?.uid]);

  // Retroactive format enforcement: confessions (> 3 lines) & novels (>= 2 pages ch.1)
  const regulatedPublicStories = useMemo(
    () => visiblePublicStories.filter((story) => isStoryCompliantForPublicFeed(story)),
    [visiblePublicStories]
  );

  const ownedStories = useMemo(
    () => (user ? myStories.filter((story) => story.authorId === user.uid) : []),
    [myStories, user]
  );

  const effectiveEditingStory = useMemo(
    () => (editingStory && user && editingStory.authorId === user.uid ? editingStory : null),
    [editingStory, user]
  );

  const nonCompliantMyPublicStories = useMemo(
    () =>
      ownedStories.filter(
        (story) =>
          story.visibility === 'public' && !evaluateStoryFormatCompliance(story).compliant
      ),
    [ownedStories]
  );

  const unacknowledgedWarnings = useMemo(
    () => userWarnings.filter((w) => !w.acknowledged),
    [userWarnings]
  );

  const pendingModerationCount = useMemo(() => {
    if (activeTab === 'moderation') {
      return allModerationCases.filter(
        (c) => c.status === 'open' || c.status === 'under_review'
      ).length;
    }
    return badgePendingModerationCount;
  }, [activeTab, allModerationCases, badgePendingModerationCount]);

  const openSalonEligibleStories = useMemo(() => {
    const privateCustomIds = new Set(
      customSalons.filter((cs) => cs.visibility === 'private').map((cs) => cs.salonId)
    );
    return regulatedPublicStories.filter((story) => {
      if (story.customSalonVisibility === 'private') return false;
      if (story.customSalonId && privateCustomIds.has(story.customSalonId)) return false;
      return true;
    });
  }, [regulatedPublicStories, customSalons]);

  const openFeedStories = useMemo(
    () =>
      openSalonEligibleStories.filter((story) =>
        isContentAllowedForAge(
          story,
          viewerAge,
          Boolean(user && story.authorId === user.uid)
        )
      ),
    [openSalonEligibleStories, viewerAge, user]
  );

  const hiddenFeedByAgeCount = Math.max(
    0,
    openSalonEligibleStories.length - openFeedStories.length
  );

  const deferredFeedFilter = useDeferredValue(feedFilter);

  const filteredPublicStories = useMemo(
    () => filterAndSortStories(openFeedStories, deferredFeedFilter, user?.uid ?? null),
    [openFeedStories, deferredFeedFilter, user?.uid]
  );

  const storyCountsBySalon = useMemo(() => {
    const counts: Record<StoryThemeId, number> = {
      creation: 0,
      'premiers-elans': 0,
      rencontres: 0,
      solitudes: 0,
      quotidien: 0,
      faq: 0,
    };
    for (const story of openFeedStories) {
      if (!story.customSalonId && story.storyScope !== 'pelemele' && counts[story.theme] !== undefined) {
        counts[story.theme] += 1;
      }
    }
    return counts;
  }, [openFeedStories]);

  const activeCustomSalon = useMemo(
    () =>
      activeCustomSalonId
        ? customSalons.find((s) => s.salonId === activeCustomSalonId) ?? null
        : null,
    [customSalons, activeCustomSalonId]
  );

  const filteredCustomSalons = useMemo(() => {
    if (customSalonFilter === 'all') return customSalons;
    return customSalons.filter((s) => s.visibility === customSalonFilter);
  }, [customSalons, customSalonFilter]);

  const applyRouteChangeWithFade = (
    tab: NavTab,
    salonId: StoryThemeId | null,
    memberId: string | null,
    customSalonId: string | null = null
  ) => {
    setHighlightedTab(tab);

    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setActiveTab(tab);
      setActiveSalonId(salonId);
      setActiveCustomSalonId(customSalonId);
      setSelectedMemberId(memberId);
      setIsViewFading(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    setIsViewFading(true);
    navTimerRef.current = window.setTimeout(() => {
      navTimerRef.current = null;
      setActiveTab(tab);
      setActiveSalonId(salonId);
      setActiveCustomSalonId(customSalonId);
      setSelectedMemberId(memberId);
      window.scrollTo({ top: 0, behavior: 'auto' });
      window.requestAnimationFrame(() => {
        setIsViewFading(false);
      });
    }, 135);
  };

  const navigateTo = (
    tab: NavTab,
    salonId: StoryThemeId | null = null,
    memberId: string | null = null,
    customSalonId: string | null = null
  ) => {
    if (
      tab === activeTab &&
      salonId === activeSalonId &&
      customSalonId === activeCustomSalonId &&
      memberId === selectedMemberId &&
      !isViewFading
    ) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setMobileMenuOpen(false);
    const nextPath = buildLocationPath(tab, salonId, memberId, customSalonId);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ tab, salonId, memberId, customSalonId }, '', nextPath);
    }
    applyRouteChangeWithFade(tab, salonId, memberId, customSalonId);
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (initialRoute.storyId) {
      void handleOpenStoryById(initialRoute.storyId, true);
    }
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    const exchangeParam = params.get('exchange');
    if (exchangeParam) {
      setSelectedExchangeId(exchangeParam);
      navigateTo('passerelles');
    } else if (viewParam === 'nouveautes' && user) {
      void handleOpenSettingsTab('announcements');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handleNotificationTargetUrl = (rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        const exchangeParam = parsed.searchParams.get('exchange');
        const viewParam = parsed.searchParams.get('view');
        if (parsed.pathname === '/passerelles' || exchangeParam) {
          if (exchangeParam) setSelectedExchangeId(exchangeParam);
          navigateTo('passerelles');
        } else if (parsed.pathname.startsWith('/membres/')) {
          const memberId = decodeURIComponent(
            parsed.pathname.replace('/membres/', '').split('/')[0] || ''
          );
          if (memberId) navigateTo('membres', null, memberId);
        } else if (viewParam === 'nouveautes') {
          void handleOpenSettingsTab('announcements');
        }
      } catch {
        // Ignore malformed notification URL
      }
    };

    const unregisterNativeTap = registerNativeNotificationTapHandler(
      handleNotificationTargetUrl
    );

    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return unregisterNativeTap;
    }

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (!data || data.type !== 'LISIERE_NOTIFICATION_CLICK' || !data.url) return;
      handleNotificationTargetUrl(data.url);
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      unregisterNativeTap();
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  });

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseLocationPath(window.location.pathname);
      if (parsed.storyId) {
        void handleOpenStoryById(parsed.storyId, true);
        return;
      }
      setReadingStory(null);
      setPeleMeleFocus(parsed.peleMeleFocus);
      applyRouteChangeWithFade(
        parsed.tab,
        parsed.salonId,
        parsed.memberId,
        parsed.customSalonId
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let nextTitle = 'Lisière — Récits personnels et échanges humains';
    if (readingStory) {
      nextTitle = `${readingStory.title} — Lisière`;
    } else if (activeTab === 'recits' && activeCustomSalonId) {
      nextTitle = activeCustomSalon
        ? `${activeCustomSalon.name} — Lisière`
        : 'Salon communautaire — Lisière';
    } else if (activeTab === 'recits' && activeSalonId) {
      const salon = THEME_MAP[activeSalonId];
      nextTitle = `${salon.salonName} — Lisière`;
    } else if (activeTab === 'pelemele') {
      nextTitle = 'Histoires pêle-mêle — Lisière';
    } else if (activeTab === 'membres') {
      nextTitle = selectedMemberId ? 'Profil du membre — Lisière' : 'Profils — Lisière';
    } else if (activeTab === 'themes') {
      nextTitle = 'Palmarès — Romans & confessions — Lisière';
    } else if (activeTab === 'passerelles') {
      nextTitle = 'Passerelles privées — Lisière';
    } else if (activeTab === 'carnet') {
      nextTitle = 'Mon carnet — Lisière';
    } else if (activeTab === 'moderation') {
      nextTitle = 'Modération & études de cas — Lisière';
    } else if (activeTab === 'confidentialite') {
      nextTitle = 'Politique de confidentialité — Lisière';
    }

    document.title = nextTitle;

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) {
      canonicalEl.href = canonicalUrl;
    } else {
      const link = document.createElement('link');
      link.rel = 'canonical';
      link.href = canonicalUrl;
      document.head.appendChild(link);
    }

    const ogUrlEl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrlEl) {
      ogUrlEl.content = canonicalUrl;
    } else {
      const meta = document.createElement('meta');
      meta.setAttribute('property', 'og:url');
      meta.content = canonicalUrl;
      document.head.appendChild(meta);
    }

    const ogTitleEl = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitleEl) ogTitleEl.content = nextTitle;

    const twitterTitleEl = document.querySelector<HTMLMetaElement>('meta[name="twitter:title"]');
    if (twitterTitleEl) twitterTitleEl.content = nextTitle;

    const isPrivateRoute =
      activeTab === 'passerelles' || activeTab === 'carnet' || activeTab === 'moderation';
    const robotsEl = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsEl) {
      robotsEl.content = isPrivateRoute ? 'noindex, nofollow' : 'index, follow';
    }
  }, [
    activeTab,
    activeSalonId,
    activeCustomSalonId,
    activeCustomSalon,
    selectedMemberId,
    readingStory,
  ]);

  const enterSalon = (salonId: StoryThemeId | null) => {
    navigateTo('recits', salonId, null, null);
  };

  const enterCustomSalon = (customSalonId: string) => {
    navigateTo('recits', null, null, customSalonId);
  };

  const openMemberWall = (memberId: string) => {
    setReadingStory(null);
    setSettingsTabRequest(null);
    navigateTo('membres', null, memberId);
  };

  const handleOpenSettingsTab = async (tab: ProfileSettingsTab) => {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    const inferredArea =
      activeTab === 'recits' || activeTab === 'pelemele'
        ? 'Salons & lecture'
        : activeTab === 'membres' || activeTab === 'passerelles'
          ? 'Profil & messagerie'
          : 'Général';
    if (tab === 'feedback') {
      setFeedbackDefaultArea(inferredArea);
    }
    setSettingsTabRequest({ tab, nonce: Date.now() });
    setProfilesSubTab('edit-profile');
    navigateTo('membres', null, null);
  };

  const handleStartDirectChat = (member: PublicProfile) => {
    if (!user) {
      void signInWithGoogle();
      return;
    }
    const isBlocked = userRelationships.some(
      (r) => r.targetUserId === member.userId && r.relation === 'blocked'
    );
    if (isBlocked) {
      showNotice(
        `Vous avez bloqué ${member.displayName}. Débloquez ce membre pour lui écrire en privé.`
      );
      return;
    }
    const directId = buildDirectExchangeId(user.uid, member.userId);
    const existing = exchanges.find(
      (ex) =>
        ex.exchangeId === directId ||
        ((ex.kind === 'direct' || ex.storyId === 'direct') &&
          ((ex.initiatorId === user.uid && ex.recipientId === member.userId) ||
            (ex.recipientId === user.uid && ex.initiatorId === member.userId)))
    );
    if (existing) {
      setSelectedExchangeId(existing.exchangeId);
      setPendingDirectRecipientId(null);
    } else {
      setPendingDirectRecipientId(member.userId);
    }
    navigateTo('passerelles');
  };

  const handleGreetWelcomeMember = (welcome: MemberWelcome) => {
    const existing = discoverableProfiles.find((p) => p.userId === welcome.userId);
    handleStartDirectChat(
      existing ?? {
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

  const handleAckBannerWarning = async (warningId: string) => {
    if (ackBannerBusyId) return;
    setAckBannerBusyId(warningId);
    try {
      await acknowledgeUserWarning(warningId);
      showNotice('Accusé de réception enregistré.');
    } catch (err) {
      showNotice(formatFriendlyFirestoreError(err, 'Action impossible pour le moment.'));
    } finally {
      setAckBannerBusyId(null);
    }
  };

  const leadStory = filteredPublicStories[0] ?? null;
  const secondaryStories = filteredPublicStories.slice(1);
  const rawAuthorCandidate = (profile?.displayName || user?.displayName || '').trim();
  const authorDisplayName =
    Array.from(rawAuthorCandidate).length >= 2 ? rawAuthorCandidate : 'Auteur';

  const isMyProfileActive = Boolean(
    user &&
      activeTab === 'membres' &&
      ((profilesSubTab !== 'directory' && !selectedMemberId) || selectedMemberId === user.uid)
  );
  const isOtherProfilesActive =
    activeTab === 'membres' && !isMyProfileActive;
  const headerAvatarUrl = sanitizeMediaUrl(profile?.avatarUrl || user?.photoURL || '');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5] dark:bg-[#080A0F] text-stone-900 dark:text-slate-100 transition-colors">
      {/* Compact Frosted Minimal Header */}
      <header className="sticky top-0 z-40 min-h-[57px] pt-[env(safe-area-inset-top)] border-b border-stone-200/60 dark:border-white/[0.06] bg-[#FAF8F5]/80 dark:bg-[#080A0F]/80 backdrop-blur-xl">
        <div className="h-[56px] px-2.5 min-[400px]:px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1 min-[400px]:gap-1.5 sm:gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              className="lg:hidden min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-full text-stone-700 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              {mobileMenuOpen ? <X className="w-[18px] h-[18px]" /> : <Menu className="w-[18px] h-[18px]" />}
            </button>

            <button
              type="button"
              onClick={handleToggleSidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Déployer le menu latéral' : 'Réduire le menu latéral'}
              title={sidebarCollapsed ? 'Déployer le menu latéral' : 'Réduire le menu latéral'}
              className="hidden lg:inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <Menu className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => enterSalon(null)}
              aria-label="Lisière — Retour aux salons"
              className="text-stone-950 dark:text-white whitespace-nowrap shrink-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-stone-400 flex items-center"
            >
              <LisiereLogo className="h-[20px] min-[400px]:h-[22px] sm:h-7 w-auto" />
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <AppThemeHeaderButton controller={appThemeAudio} />

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void openComposer();
              }}
              aria-label="Écrire un récit"
              className="min-h-[34px] sm:min-h-[36px] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Feather className="w-3.5 h-3.5" />
              <span className="md:hidden">Écrire</span>
              <span className="hidden md:inline">Écrire un récit</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setProfilesSubTab('my-profile');
                  navigateTo('membres', null, null);
                }}
                aria-current={isMyProfileActive ? 'page' : undefined}
                aria-label="Mon profil"
                title="Mon profil"
                className={`min-h-[34px] sm:min-h-[36px] pl-1 pr-2 sm:pr-3 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium ${
                  isMyProfileActive
                    ? 'bg-stone-900/[0.09] dark:bg-white/[0.14] text-stone-950 dark:text-white'
                    : 'bg-stone-900/[0.04] dark:bg-white/[0.06] border border-stone-200/70 dark:border-white/[0.08] text-stone-800 dark:text-slate-100 hover:bg-stone-900/[0.08] dark:hover:bg-white/[0.10]'
                }`}
              >
                {headerAvatarUrl && !headerAvatarFailed ? (
                  <img
                    src={headerAvatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setHeaderAvatarFailed(true)}
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-stone-900/10 dark:bg-white/15 text-stone-900 dark:text-white font-display text-xs flex items-center justify-center shrink-0">
                    {authorDisplayName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="sm:hidden">Profil</span>
                <span className="hidden sm:inline">Mon profil</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signInWithGoogle();
                }}
                className="min-h-[34px] sm:min-h-[36px] px-3 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-stone-800 dark:text-slate-100 bg-stone-900/[0.04] dark:bg-white/[0.06] border border-stone-200/70 dark:border-white/[0.08] rounded-full hover:bg-stone-900/[0.08] dark:hover:bg-white/[0.10] transition-colors whitespace-nowrap shrink-0"
              >
                Se connecter
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-w-0">
        <AppSidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={handleToggleSidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          activeTab={highlightedTab}
          isOtherProfilesActive={isOtherProfilesActive}
          activeSalonId={activeSalonId}
          activeCustomSalonId={activeCustomSalonId}
          exchangesCount={visibleExchangesCount}
          warningsCount={unacknowledgedWarnings.length}
          isModerationAdmin={isModerationAdmin}
          pendingModerationCount={pendingModerationCount}
          storyCountsBySalon={storyCountsBySalon}
          customSalons={customSalons}
          themeMode={themeMode}
          onToggleTheme={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          appThemeAudio={appThemeAudio}
          onNavigateTab={(tab) => {
            if (tab === 'membres') {
              setSettingsTabRequest(null);
              setProfilesSubTab('directory');
            }
            if (tab === 'pelemele') setPeleMeleFocus('all');
            navigateTo(tab, null, null, null);
          }}
          onEnterSalon={(id) => enterSalon(id)}
          onEnterCustomSalon={(id) => enterCustomSalon(id)}
          onCreateCustomSalon={() => void openCustomSalonModal(null)}
          onOpenMobileAppGuide={() => setShowMobileAppModal(true)}
          profilesBadge={unreadAnnouncementsCount + newFeedbackCount}
          onOpenFeedbackReport={() => void handleOpenSettingsTab('feedback')}
        />

        <div className="flex-1 min-w-0 flex flex-col">

      {/* Inline Feedback Banners */}
      {authError && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-200 px-4 py-3 rounded-md text-sm"
          >
            <span>{authError}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOpenMobileModalWithDiagnostics(true);
                  setShowMobileAppModal(true);
                }}
                className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 bg-white/80 dark:bg-stone-900/80 text-xs font-medium text-red-800 dark:text-red-200 hover:bg-white dark:hover:bg-stone-900"
              >
                Diagnostiquer
              </button>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Fermer l’alerte"
                className="text-red-700 dark:text-red-300 hover:text-red-900 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {toastNotice && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="flex items-center justify-between gap-4 bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 px-4 py-3 rounded-md text-sm shadow-sm">
            <span>{toastNotice}</span>
            <button
              type="button"
              onClick={() => setToastNotice(null)}
              aria-label="Fermer la notification"
              className="text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {unacknowledgedWarnings.length > 0 && (() => {
        const latestWarning = unacknowledgedWarnings[0];
        const sev = WARNING_SEVERITY_LABELS[latestWarning.severity];
        return (
          <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4">
            <div
              role="alert"
              className="bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900/60 rounded-md p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-red-900 dark:text-red-200">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Avertissement officiel de modération</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${sev.toneClass}`}>
                    {sev.label}
                  </span>
                  {unacknowledgedWarnings.length > 1 && (
                    <span className="text-red-800 dark:text-red-300 tabular-nums">
                      ({unacknowledgedWarnings.length} avertissements en attente)
                    </span>
                  )}
                </div>
                <p className="text-sm text-red-950 dark:text-red-100 leading-relaxed">{latestWarning.justification}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={ackBannerBusyId === latestWarning.warningId}
                  onClick={() => void handleAckBannerWarning(latestWarning.warningId)}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-white bg-red-800 rounded-md hover:bg-red-900 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {ackBannerBusyId === latestWarning.warningId
                      ? 'Confirmation…'
                      : 'Accuser réception'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setJournalSubTabRequest({ tab: 'moderation', nonce: Date.now() });
                    navigateTo('carnet');
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-red-900 dark:text-red-200 bg-white dark:bg-stone-900 border border-red-200 dark:border-red-800 rounded-md hover:border-red-400 whitespace-nowrap"
                >
                  Voir dans Mon carnet
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {user && nonCompliantMyPublicStories.length > 0 && activeTab !== 'carnet' && (
        <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4">
          <div className="bg-amber-50/90 dark:bg-sky-950/35 border border-amber-300 dark:border-sky-800/70 rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-amber-950 dark:text-sky-200 inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-sky-400 shrink-0" />
                <span>
                  Régulation rétroactive : {nonCompliantMyPublicStories.length} de vos récits publics{' '}
                  {nonCompliantMyPublicStories.length > 1
                    ? 'sont sous le seuil minimal'
                    : 'est sous le seuil minimal'}
                </span>
              </p>
              <p className="text-xs text-amber-900 dark:text-sky-200/80 leading-relaxed">
                Les histoires de 3 lignes ou moins et les chapitres de roman de moins de 2 pages publiés avant la mise à jour sont masqués des salons publics jusqu’à régularisation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setJournalSubTabRequest({ tab: 'stories', nonce: Date.now() });
                  navigateTo('carnet');
                }}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#1B365D] dark:text-sky-200 bg-white dark:bg-stone-900 border border-[#CBD6E6] dark:border-sky-800 rounded-md hover:border-[#1B365D] whitespace-nowrap"
              >
                Régulariser dans Mon carnet
              </button>
              <button
                type="button"
                disabled={batchPrivatizeBusy}
                onClick={async () => {
                  setBatchPrivatizeBusy(true);
                  try {
                    const count = await privatizeStoriesBatch(
                      nonCompliantMyPublicStories.map((s) => s.storyId)
                    );
                    showNotice(
                      `${count} récit${count > 1 ? 's' : ''} passé${count > 1 ? 's' : ''} en brouillon privé.`
                    );
                  } catch (err) {
                    showNotice(
                      formatFriendlyFirestoreError(
                        err,
                        'Impossible de passer ces textes en brouillon privé.'
                      )
                    );
                  } finally {
                    setBatchPrivatizeBusy(false);
                  }
                }}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-white bg-amber-900 dark:bg-sky-700 rounded-md hover:bg-amber-950 dark:hover:bg-sky-600 disabled:opacity-60 whitespace-nowrap"
              >
                {batchPrivatizeBusy ? 'En cours…' : 'Passer en brouillons'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main
        className={`flex-1 transition-opacity duration-200 ease-out ${
          isViewFading ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {activeTab === 'recits' && activeSalonId !== null && (
          <SalonRoomView
            salonId={activeSalonId}
            publicStories={regulatedPublicStories}
            storiesLoaded={storiesLoaded}
            hasMoreStories={hasMorePublicStories}
            loadingMoreStories={loadingMorePublicStories}
            onLoadMoreStories={() => void handleLoadMorePublicStories()}
            hiddenUserIds={hiddenUserIds}
            bookmarkedStoryIds={bookmarkedStoryIds}
            repostedStoryIds={repostedStoryIds}
            adminUserIds={adminUserIds}
            moderators={predefinedSalonModerators[activeSalonId] ?? []}
            discoverableProfiles={discoverableProfiles}
            onToggleBookmark={(story) => void handleToggleBookmark(story)}
            onOpenRepost={(story) => void handleOpenRepost(story)}
            onShareStory={setSharingStory}
            onSelectSalon={(id) => enterSalon(id)}
            onReadStory={(story) => openStoryReader(story)}
            onOpenStoryById={(id) => void handleOpenStoryById(id)}
            onWriteInSalon={(theme, prompt, starter) =>
              void openComposer({ theme, prompt, starter })
            }
            onOpenMemberWall={openMemberWall}
            onOpenReport={setReportDraft}
          />
        )}

        {activeTab === 'recits' && activeCustomSalonId !== null && (
          <CustomSalonRoomView
            salon={activeCustomSalon}
            salonsLoaded={customSalonsLoaded}
            publicStories={regulatedPublicStories}
            hasMorePublicStories={hasMorePublicStories}
            loadingMorePublicStories={loadingMorePublicStories}
            onLoadMorePublicStories={() => void handleLoadMorePublicStories()}
            myStories={ownedStories}
            hiddenUserIds={hiddenUserIds}
            bookmarkedStoryIds={bookmarkedStoryIds}
            repostedStoryIds={repostedStoryIds}
            adminUserIds={adminUserIds}
            discoverableProfiles={discoverableProfiles}
            onToggleBookmark={(story) => void handleToggleBookmark(story)}
            onOpenRepost={(story) => void handleOpenRepost(story)}
            onShareStory={setSharingStory}
            onBackToSalons={() => enterSalon(null)}
            onEditSalon={(salonToEdit) => void openCustomSalonModal(salonToEdit)}
            onReadStory={(story) => openStoryReader(story)}
            onOpenStoryById={(id) => void handleOpenStoryById(id)}
            onWriteInCustomSalon={(targetSalon, initialPrompt, starter) =>
              void openComposer({
                theme: 'creation',
                prompt: initialPrompt || targetSalon.promptQuestion || undefined,
                starter,
                customSalonId: targetSalon.salonId,
              })
            }
            onOpenMemberWall={openMemberWall}
            onOpenReport={setReportDraft}
          />
        )}

        {activeTab === 'pelemele' && (
          <PeleMeleStoriesView
            publicStories={regulatedPublicStories}
            customSalons={customSalons}
            storiesLoaded={storiesLoaded}
            hasMoreStories={hasMorePublicStories}
            loadingMoreStories={loadingMorePublicStories}
            onLoadMoreStories={() => void handleLoadMorePublicStories()}
            discoverableProfiles={discoverableProfiles}
            hiddenUserIds={hiddenUserIds}
            initialFocusMode={peleMeleFocus}
            bookmarkedStoryIds={bookmarkedStoryIds}
            repostedStoryIds={repostedStoryIds}
            onToggleBookmark={(story) => void handleToggleBookmark(story)}
            onOpenRepost={(story) => void handleOpenRepost(story)}
            onShareStory={setSharingStory}
            onReadStory={(story) => openStoryReader(story)}
            onEnterSalon={(id) => enterSalon(id)}
            onEnterCustomSalon={(id) => enterCustomSalon(id)}
            onOpenMemberWall={openMemberWall}
            onOpenDirectory={() => {
              setProfilesSubTab('directory');
              navigateTo('membres', null, null);
            }}
            onBackToSalons={() => enterSalon(null)}
            onWriteStory={() => void openComposer({ scope: 'pelemele' })}
            onShowNotice={showNotice}
          />
        )}

        {activeTab === 'confidentialite' && (
          <PrivacyPolicyView onBackToSalons={() => enterSalon(null)} />
        )}

        {activeTab === 'membres' && (
          <MembersDirectoryView
            profiles={discoverableProfiles}
            profilesLoaded={profilesLoaded}
            hasMoreProfiles={hasMoreProfiles}
            loadingMoreProfiles={loadingMoreProfiles}
            onLoadMoreProfiles={() => void handleLoadMoreProfiles()}
            selectedMemberId={selectedMemberId}
            subTab={profilesSubTab}
            initialSubTab={profilesSubTab}
            onChangeSubTab={(next) => {
              setProfilesSubTab(next);
              if (next !== 'edit-profile') {
                setSettingsTabRequest(null);
              }
            }}
            publicStories={regulatedPublicStories}
            myStories={ownedStories}
            myReposts={myReposts}
            existingExchanges={exchanges}
            customSalons={customSalons}
            relationships={userRelationships}
            adminUserIds={adminUserIds}
            predefinedSalonModerators={predefinedSalonModerators}
            themeMode={themeMode}
            onToggleTheme={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            onSelectMember={(memberId) => navigateTo('membres', null, memberId)}
            onReadStory={(story) => openStoryReader(story)}
            onOpenStoryById={(id) => void handleOpenStoryById(id)}
            onShareStory={setSharingStory}
            onEditRepost={(r) => void handleEditRepost(r)}
            onOpenExchange={(exchangeId) => {
              setSelectedExchangeId(exchangeId);
              navigateTo('passerelles');
            }}
            onStartDirectChat={handleStartDirectChat}
            onOpenReport={setReportDraft}
            announcements={appAnnouncements}
            memberWelcomes={memberWelcomes}
            unreadAnnouncementsCount={unreadAnnouncementsCount}
            lastSeenAnnouncementMs={lastSeenAnnouncementMs}
            onMarkAnnouncementsSeen={handleMarkAnnouncementsSeen}
            onGreetMember={handleGreetWelcomeMember}
            appFeedbackReports={appFeedbackReports}
            unreadFeedbackCount={newFeedbackCount}
            initialSettingsTab={settingsTabRequest}
            defaultFeedbackArea={feedbackDefaultArea}
          />
        )}

        {activeTab === 'recits' && activeSalonId === null && activeCustomSalonId === null && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-12 sm:space-y-16">
            {/* Top Hero: Floating Glass Intro Slides (3s auto-advance) + Blended Visual */}
            <HeroFloatingShowcase
              videoSrc="/assets/aistudio/47ff0bb4744e64c0c8407a4e6b76b085_df63053c.mp4"
              introActive={introActive}
              videoFailed={heroImgFailed}
              salonsCount={STORY_THEMES.length}
              storiesCount={publicStories.length}
              exchangesLabel={
                user
                  ? `${visibleExchangesCount} passerelle${visibleExchangesCount > 1 ? 's' : ''}`
                  : 'passerelles privées'
              }
              onVideoError={() => setHeroImgFailed(true)}
              onOpenComposer={() => void openComposer()}
              onOpenPeleMele={() => navigateTo('pelemele')}
              onAction={(actionId: HeroShowcaseActionId) => {
                if (actionId === 'salons') {
                  const el = document.getElementById('galerie-salons');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                  else enterSalon(STORY_THEMES[0].id);
                } else if (actionId === 'pelemele') {
                  navigateTo('pelemele');
                } else if (actionId === 'palmares') {
                  navigateTo('themes');
                } else if (actionId === 'passerelles') {
                  navigateTo('passerelles');
                } else if (actionId === 'composer') {
                  void openComposer();
                }
              }}
            />

            <WelcomeAnnouncementBanner
              welcomes={memberWelcomes}
              currentUserId={user?.uid ?? null}
              currentUserName={profile?.displayName ?? user?.displayName ?? null}
              hiddenMemberIds={hiddenMemberIds}
              onOpenProfile={(memberId) => navigateTo('membres', null, memberId)}
              onGreetMember={handleGreetWelcomeMember}
              onOpenAnnouncements={() => void handleOpenSettingsTab('announcements')}
            />

            {/* Predefined Salons Animated Slide Showcase */}
            <section
              id="galerie-salons"
              aria-labelledby="galerie-salons-title"
              className="pt-10 border-t border-stone-200/60 dark:border-white/[0.06] space-y-6"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
                    Architecture des lieux · Parcours en slides
                  </p>
                  <h2
                    id="galerie-salons-title"
                    className="font-display text-3xl font-medium text-stone-900 dark:text-slate-100"
                    style={{ textWrap: 'balance' }}
                  >
                    Les six salons de Lisière
                  </h2>
                  <p className="text-sm sm:text-base text-stone-600 dark:text-slate-400 leading-relaxed">
                    Parcourez chaque atmosphère au fil des slides — dont un Salon FAQ dédié à l’entraide et aux questions.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => enterSalon(STORY_THEMES[0].id)}
                  className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white/80 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start md:self-auto"
                >
                  <span>Commencer au Salon I</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <SalonCarouselShowcase
                storyCountsBySalon={storyCountsBySalon}
                salonImgFailedMap={salonImgFailedMap}
                onSalonImgError={(salonId) =>
                  setSalonImgFailedMap((prev) => ({ ...prev, [salonId]: true }))
                }
                onEnterSalon={(salonId) => enterSalon(salonId)}
                onWriteInSalon={(salonId, prompt, starter) =>
                  void openComposer({ theme: salonId, prompt, starter })
                }
              />
            </section>

            {/* User-Created Community Salons Section */}
            <section
              id="salons-communaute"
              aria-labelledby="salons-communaute-title"
              className="pt-10 border-t border-stone-200/60 dark:border-white/[0.06] space-y-7"
            >
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400">
                    Cercles fondés par les membres · Publics ou privés
                  </p>
                  <h2
                    id="salons-communaute-title"
                    className="font-display text-3xl font-medium text-stone-900 dark:text-slate-100"
                    style={{ textWrap: 'balance' }}
                  >
                    Salons de la communauté
                  </h2>
                  <p className="text-sm sm:text-base text-stone-600 dark:text-slate-400 leading-relaxed">
                    Chaque membre peut ouvrir son propre salon pour y partager des récits et définir librement ses règles d’admission, en accès public ou sur demande privée.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {customSalons.length > 0 && (
                    <div className="flex items-center gap-1 p-1 bg-stone-200/60 dark:bg-white/[0.04] rounded-full">
                      {(
                        [
                          { id: 'all', label: 'Tous' },
                          { id: 'public', label: 'Publics' },
                          { id: 'private', label: 'Privés' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setCustomSalonFilter(opt.id)}
                          className={`min-h-[32px] px-3 py-1 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                            customSalonFilter === opt.id
                              ? 'bg-white dark:bg-white text-stone-950 shadow-xs'
                              : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void openCustomSalonModal(null)}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Créer un salon</span>
                  </button>
                </div>
              </div>

              {!customSalonsLoaded ? (
                <div className="py-8 text-center text-sm text-stone-500 dark:text-slate-400">
                  Chargement des salons de la communauté…
                </div>
              ) : filteredCustomSalons.length === 0 ? (
                <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                  <div className="space-y-1.5 max-w-xl">
                    <h3 className="font-display text-xl font-medium text-stone-900 dark:text-slate-100">
                      {customSalons.length === 0
                        ? 'Aucun salon communautaire n’a encore été ouvert'
                        : 'Aucun salon dans cette catégorie'}
                    </h3>
                    <p className="text-sm text-stone-600 dark:text-slate-400">
                      Créez un cercle ouvert à tous ou un salon privé avec vos propres conditions d’admission pour réunir vos lecteurs et vos histoires.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openCustomSalonModal(null)}
                    className="min-h-[40px] px-4 py-2 text-xs font-medium text-stone-900 dark:text-white bg-white dark:bg-white/[0.06] border border-stone-300 dark:border-white/15 rounded-full hover:border-stone-500 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ouvrir le premier salon</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredCustomSalons.map((cs) => {
                    const pal = ACCENT_TONE_PALETTES[cs.accentTone] ?? ACCENT_TONE_PALETTES.ink;
                    return (
                      <article
                        key={cs.salonId}
                        className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl flex flex-col justify-between overflow-hidden transition-colors hover:border-stone-300/90 dark:hover:border-white/[0.14]"
                      >
                        <div className="p-6 space-y-3.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span
                                style={{ color: pal.textAccent }}
                                className="font-medium inline-flex items-center gap-1.5 dark:brightness-125"
                              >
                                {cs.visibility === 'private' ? (
                                  <>
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>Salon privé</span>
                                  </>
                                ) : (
                                  <>
                                    <Globe className="w-3.5 h-3.5" />
                                    <span>Salon public</span>
                                  </>
                                )}
                              </span>
                              <MatureContentBadge minAge={cs.minAge} compact />
                            </div>
                            <span className="text-stone-500 dark:text-slate-400 tabular-nums inline-flex items-center gap-1 shrink-0">
                              <Users className="w-3.5 h-3.5" />
                              {cs.memberCount}
                            </span>
                          </div>

                          <div className="flex items-start gap-3">
                            {sanitizeMediaUrl(cs.avatarUrl) && !customSalonImgFailedMap[cs.salonId] && (
                              <img
                                src={sanitizeMediaUrl(cs.avatarUrl)}
                                alt={`Photo du salon ${cs.name}`}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setCustomSalonImgFailedMap((prev) => ({
                                    ...prev,
                                    [cs.salonId]: true,
                                  }))
                                }
                                className="w-11 h-11 rounded-xl object-cover shrink-0 mt-0.5"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <h3 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 leading-snug">
                                <button
                                  type="button"
                                  onClick={() => enterCustomSalon(cs.salonId)}
                                  className="text-left hover:underline focus-visible:outline-none"
                                >
                                  {cs.name}
                                </button>
                              </h3>
                              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                                Par{' '}
                                <button
                                  type="button"
                                  onClick={() => openMemberWall(cs.ownerId)}
                                  className="font-medium text-stone-700 dark:text-slate-300 hover:underline"
                                >
                                  {cs.ownerName}
                                </button>
                              </p>
                            </div>
                          </div>

                          <p className="text-sm text-stone-600 dark:text-slate-400 leading-relaxed line-clamp-3">
                            {cs.description}
                          </p>

                          {cs.admissionRules.trim() && (
                            <div className="pt-2 border-t border-stone-200/60 dark:border-white/[0.06] text-xs text-stone-600 dark:text-slate-400 flex items-start gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 text-stone-400 dark:text-slate-500 shrink-0 mt-0.5" />
                              <span className="line-clamp-2">{cs.admissionRules}</span>
                            </div>
                          )}
                        </div>

                        <div className="px-6 py-3.5 border-t border-stone-200/60 dark:border-white/[0.06] flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => enterCustomSalon(cs.salonId)}
                            className="min-h-[36px] text-xs font-semibold text-stone-900 dark:text-white hover:opacity-70 inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity"
                          >
                            <span>
                              {cs.visibility === 'private'
                                ? 'Voir les règles & demander'
                                : 'Entrer dans le salon'}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {hasMoreCustomSalons && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMoreCustomSalons}
                    onClick={() => void handleLoadMoreCustomSalons()}
                    className="min-h-[40px] px-5 py-2 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white/80 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 disabled:opacity-60 transition-colors"
                  >
                    {loadingMoreCustomSalons
                      ? 'Chargement des salons…'
                      : 'Charger plus de salons'}
                  </button>
                </div>
              )}
            </section>

            {/* Community Stories Feed (when stories exist in Firestore) */}
            {!storiesLoaded ? (
              <div className="py-10 text-center text-sm text-stone-500 dark:text-stone-400">
                Lecture des récits publiés…
              </div>
            ) : publicStories.length === 0 ? (
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-stone-600 dark:text-stone-400">
                <p>
                  Aucun récit public n’a encore été déposé — entrez dans l’un des cinq salons ci-dessus pour ouvrir son premier cahier.
                </p>
                <button
                  type="button"
                  onClick={() => void openComposer()}
                  className="text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:underline whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  Publier le premier récit
                </button>
              </div>
            ) : (
              <div className="pt-8 border-t border-stone-200 dark:border-stone-800 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="font-display text-2xl sm:text-3xl font-medium text-stone-900 dark:text-stone-100">
                    Récits récents de la communauté
                  </h2>
                </div>

                {hiddenFeedByAgeCount > 0 && (
                  <div className="bg-amber-50/80 dark:bg-sky-950/35 border border-amber-200 dark:border-sky-800/70 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950 dark:text-sky-200">
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-sky-400 shrink-0 mt-0.5" />
                      <span>
                        {hiddenFeedByAgeCount} récit{hiddenFeedByAgeCount > 1 ? 's' : ''}{' '}
                        comportant une limite d’âge (13+, 16+ ou 18+) {hiddenFeedByAgeCount > 1 ? 'sont masqués' : 'est masqué'} selon votre profil d’âge.
                      </span>
                    </div>
                    {user && viewerAge === null ? (
                      <button
                        type="button"
                        onClick={() => {
                          setProfilesSubTab('edit-profile');
                          navigateTo('membres', null, null);
                        }}
                        className="font-medium text-[#1B365D] dark:text-sky-300 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Renseigner mon âge
                      </button>
                    ) : !user ? (
                      <button
                        type="button"
                        onClick={() => void signInWithGoogle()}
                        className="font-medium text-[#1B365D] dark:text-sky-300 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Se connecter
                      </button>
                    ) : null}
                  </div>
                )}

                <StoryFilterBar
                  value={feedFilter}
                  onChange={setFeedFilter}
                  defaultSort="recent"
                  showThemeFilter={true}
                  searchPlaceholder="Rechercher un titre, un auteur…"
                  ariaLabel="Trier et filtrer les récits publiés"
                  totalCount={openFeedStories.length}
                  filteredCount={filteredPublicStories.length}
                />

                {filteredPublicStories.length === 0 ? (
                  <div className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-10 text-center space-y-4">
                    <p className="font-display text-xl text-stone-900 dark:text-slate-100">
                      Aucun récit ne correspond à ce filtre
                    </p>
                    <p className="text-sm text-stone-600 dark:text-slate-400">
                      {feedFilter.audience === 'adult18' && hiddenFeedByAgeCount > 0
                        ? 'Les récits +18 · Public avisé sont masqués tant que votre âge (18+) n’est pas vérifié dans votre profil.'
                        : 'Essayez d’autres critères ou réinitialisez les filtres pour voir tous les récits publiés.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {feedFilter.audience === 'adult18' && hiddenFeedByAgeCount > 0 && user && viewerAge === null && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfilesSubTab('edit-profile');
                            navigateTo('membres', null, null);
                          }}
                          className="min-h-[40px] px-5 py-2 text-sm font-medium text-white bg-rose-900 dark:bg-rose-600 rounded-full hover:opacity-90"
                        >
                          Renseigner mon âge
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setFeedFilter(createDefaultStoryFilterState('recent'))}
                        className="min-h-[40px] px-5 py-2 text-sm font-medium text-stone-800 dark:text-slate-200 border border-stone-300 dark:border-white/15 rounded-full hover:border-stone-500"
                      >
                        Afficher tous les récits
                      </button>
                    </div>
                  </div>
                ) : (
                  <section className="space-y-8" aria-label="Récits publiés">
                    {/* Tier 1: Lead Story */}
                    {leadStory && (
                      <article className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-6 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
                        <div className="lg:col-span-8 space-y-4">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-slate-400">
                            {(() => {
                              const leadIsHorsSalon =
                                leadStory.storyScope === 'pelemele' && !leadStory.customSalonId;
                              const leadCustomSalon = leadStory.customSalonId
                                ? customSalons.find((cs) => cs.salonId === leadStory.customSalonId)
                                : undefined;
                              const leadPalette = leadIsHorsSalon
                                ? undefined
                                : leadCustomSalon
                                  ? ACCENT_TONE_PALETTES[leadCustomSalon.accentTone]
                                  : THEME_MAP[leadStory.theme]?.palette;
                              const leadOriginLabel =
                                leadStory.customSalonName ||
                                (leadIsHorsSalon
                                  ? 'Hors salon · Pêle-mêle'
                                  : THEME_MAP[leadStory.theme]?.salonName || 'Salon');
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    leadStory.customSalonId
                                      ? enterCustomSalon(leadStory.customSalonId)
                                      : leadIsHorsSalon
                                        ? navigateTo('pelemele')
                                        : enterSalon(leadStory.theme)
                                  }
                                  title={
                                    leadIsHorsSalon
                                      ? 'Histoire libre publiée hors salon — Voir tout Pêle-mêle'
                                      : `Salon d’origine : ${leadOriginLabel} — Cliquer pour y entrer`
                                  }
                                  style={
                                    leadPalette?.textAccent
                                      ? { color: leadPalette.textAccent }
                                      : undefined
                                  }
                                  className="group inline-flex items-center gap-1 font-medium text-stone-600 dark:text-slate-300 hover:underline cursor-pointer dark:brightness-125"
                                >
                                  <span>{leadOriginLabel}</span>
                                  <ArrowUpRight className="w-3 h-3 shrink-0 opacity-70 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                </button>
                              );
                            })()}
                            <span aria-hidden="true">·</span>
                            <StoryFormatKicker story={leadStory} showDetails={true} />
                            <span aria-hidden="true">·</span>
                            {leadStory.isAnonymous ? (
                              <span className="text-stone-600 dark:text-slate-400">Par Auteur anonyme</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openMemberWall(leadStory.authorId)}
                                className="hover:underline hover:text-stone-900 dark:hover:text-white"
                              >
                                Par {leadStory.authorName}
                              </button>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{leadStory.readingMinutes} min de lecture</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatFrenchDate(leadStory.createdAt?.toDate() ?? null)}</span>
                            <MatureContentBadge
                              minAge={leadStory.minAge}
                              isMature={leadStory.isMature}
                              adultCharterBypass={leadStory.adultCharterBypass}
                              preventionFlags={leadStory.preventionFlags}
                              compact
                            />
                          </div>

                          {leadStory.storyFormat === 'roman' && leadStory.coverUrl ? (
                            <div className="flex flex-col sm:flex-row items-start gap-5">
                              <NovelCoverArt
                                coverUrl={leadStory.coverUrl}
                                title={leadStory.title}
                                genre={leadStory.novelGenre}
                                size="md"
                              />
                              <div className="min-w-0 flex-1 space-y-3">
                                <h2
                                  className="font-display text-3xl sm:text-4xl font-medium text-stone-900 dark:text-slate-100 leading-tight"
                                  style={{ textWrap: 'balance' }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => openStoryReader(leadStory)}
                                    className="text-left hover:opacity-80 transition-opacity focus-visible:outline-none"
                                  >
                                    {leadStory.title}
                                  </button>
                                </h2>

                                {isAdult18Story(leadStory) && leadStory.authorId !== user?.uid ? (
                                  <AdultCardPreventionNotice
                                    minAge={leadStory.minAge}
                                    isMature={leadStory.isMature}
                                    adultCharterBypass={leadStory.adultCharterBypass}
                                    preventionFlags={leadStory.preventionFlags}
                                    matureReason={leadStory.matureReason}
                                    compact={false}
                                    className="max-w-2xl"
                                  />
                                ) : getStoryCapsuleState(leadStory, user?.uid).isLockedForViewer ? (
                                  <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-stone-50 dark:bg-white/[0.04] px-3.5 py-2.5 text-sm text-stone-700 dark:text-slate-300 flex items-start gap-2.5 max-w-2xl">
                                    {getStoryCapsuleState(leadStory, user?.uid).isTimeLocked ? (
                                      <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                                    ) : (
                                      <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                                    )}
                                    <span className="leading-relaxed">
                                      {getStoryCapsuleState(leadStory, user?.uid).teaserLabel}
                                    </span>
                                  </div>
                                ) : (
                                  <p className="text-base text-stone-600 dark:text-slate-300 leading-relaxed editorial-drop-cap max-w-2xl">
                                    {leadStory.excerpt}
                                  </p>
                                )}
                              </div>
                            </div>
                          ) : (
                            <>
                              <h2
                                className="font-display text-3xl sm:text-4xl font-medium text-stone-900 dark:text-slate-100 leading-tight"
                                style={{ textWrap: 'balance' }}
                              >
                                <button
                                  type="button"
                                  onClick={() => openStoryReader(leadStory)}
                                  className="text-left hover:opacity-80 transition-opacity focus-visible:outline-none"
                                >
                                  {leadStory.title}
                                </button>
                              </h2>

                              {isAdult18Story(leadStory) && leadStory.authorId !== user?.uid ? (
                                <AdultCardPreventionNotice
                                  minAge={leadStory.minAge}
                                  isMature={leadStory.isMature}
                                  adultCharterBypass={leadStory.adultCharterBypass}
                                  preventionFlags={leadStory.preventionFlags}
                                  matureReason={leadStory.matureReason}
                                  compact={false}
                                  className="max-w-2xl"
                                />
                              ) : getStoryCapsuleState(leadStory, user?.uid).isLockedForViewer ? (
                                <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-stone-50 dark:bg-white/[0.04] px-3.5 py-2.5 text-sm text-stone-700 dark:text-slate-300 flex items-start gap-2.5 max-w-2xl">
                                  {getStoryCapsuleState(leadStory, user?.uid).isTimeLocked ? (
                                    <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                                  ) : (
                                    <KeyRound className="w-4 h-4 shrink-0 mt-0.5" />
                                  )}
                                  <span className="leading-relaxed">
                                    {getStoryCapsuleState(leadStory, user?.uid).teaserLabel}
                                  </span>
                                </div>
                              ) : (
                                <p className="text-base text-stone-600 dark:text-slate-300 leading-relaxed editorial-drop-cap max-w-2xl">
                                  {leadStory.excerpt}
                                </p>
                              )}
                            </>
                          )}
                          <TaggedMembersRow
                            story={leadStory}
                            onOpenMemberWall={openMemberWall}
                            className="pt-1"
                            compact
                          />
                        </div>

                        <div className="lg:col-span-4 lg:border-l lg:border-stone-200/60 dark:lg:border-white/[0.06] lg:pl-8 flex flex-col justify-between h-full space-y-6">
                          {leadStory.promptQuestion && (
                            <div>
                              <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-slate-400 mb-1.5">
                                Fil d’origine
                              </p>
                              <p className="text-sm text-stone-700 dark:text-slate-300 italic leading-relaxed">
                                « {leadStory.promptQuestion} »
                              </p>
                            </div>
                          )}

                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                              <span className="inline-flex items-center gap-1.5" title="Vues">
                                <Eye className="w-3.5 h-3.5" />
                                {leadStory.viewCount ?? 0} vue
                                {(leadStory.viewCount ?? 0) > 1 ? 's' : ''}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <Heart className="w-3.5 h-3.5" />
                                {leadStory.resonanceCount} résonance
                                {leadStory.resonanceCount > 1 ? 's' : ''}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <MessageCircle className="w-3.5 h-3.5" />
                                {leadStory.echoCount} commentaire{leadStory.echoCount > 1 ? 's' : ''}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openStoryReader(leadStory)}
                                className="flex-1 min-h-[42px] px-4 py-2 text-sm font-medium text-white dark:text-stone-950 bg-stone-900 dark:bg-white rounded-full hover:opacity-90 transition-[opacity,transform] duration-150 ease-out active:scale-[0.97] inline-flex items-center justify-center gap-2 whitespace-nowrap"
                              >
                                <span>Lire le récit</span>
                                <ArrowRight className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleToggleBookmark(leadStory)}
                                title={
                                  bookmarkedStoryIds.has(leadStory.storyId)
                                    ? 'Retirer des favoris'
                                    : 'Enregistrer pour lire plus tard'
                                }
                                aria-label="Enregistrer pour lire plus tard"
                                className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full transition-colors shrink-0 ${
                                  bookmarkedStoryIds.has(leadStory.storyId)
                                    ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                    : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                                }`}
                              >
                                <Bookmark
                                  className={`w-4 h-4 ${
                                    bookmarkedStoryIds.has(leadStory.storyId) ? 'fill-current' : ''
                                  }`}
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleOpenRepost(leadStory)}
                                title={
                                  repostedStoryIds.has(leadStory.storyId)
                                    ? 'Repartagé — Modifier'
                                    : 'Repartager sur mon compte'
                                }
                                aria-label="Repartager"
                                className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full transition-colors shrink-0 ${
                                  repostedStoryIds.has(leadStory.storyId)
                                    ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                    : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                                }`}
                              >
                                <Repeat2 className="w-4 h-4" />
                              </button>

                              {leadStory.visibility === 'public' &&
                                leadStory.customSalonVisibility !== 'private' &&
                                isStoryCompliantForPublicFeed(leadStory) && (
                                  <button
                                    type="button"
                                    onClick={() => setSharingStory(leadStory)}
                                    title="Partager ce récit"
                                    aria-label={`Partager ${leadStory.title}`}
                                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-full text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] transition-colors shrink-0"
                                  >
                                    <Share2 className="w-4 h-4" />
                                  </button>
                                )}
                            </div>
                          </div>
                        </div>
                      </article>
                    )}

                    {/* Tier 2: Secondary Stories Grid */}
                    {secondaryStories.length > 0 && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {secondaryStories.map((story) => {
                          const salonInfo = THEME_MAP[story.theme];
                          const customSalonMatch = story.customSalonId
                            ? customSalons.find((cs) => cs.salonId === story.customSalonId)
                            : undefined;
                          const isHorsSalon = story.storyScope === 'pelemele' && !story.customSalonId;
                          const originPalette = isHorsSalon
                            ? undefined
                            : customSalonMatch
                              ? ACCENT_TONE_PALETTES[customSalonMatch.accentTone]
                              : salonInfo?.palette;
                          const originLabel =
                            story.customSalonName ||
                            (isHorsSalon ? 'Hors salon · Pêle-mêle' : salonInfo?.salonName || 'Salon');
                          const format = story.storyFormat ?? 'confession';
                          return (
                            <article
                              key={story.storyId}
                              className="bg-white/95 dark:bg-[#10131C]/95 border border-stone-200/75 dark:border-white/[0.07] rounded-2xl p-6 flex flex-col justify-between space-y-5 transition-colors hover:border-stone-300/90 dark:hover:border-white/[0.14]"
                            >
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-slate-400">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      story.customSalonId
                                        ? enterCustomSalon(story.customSalonId)
                                        : isHorsSalon
                                          ? navigateTo('pelemele')
                                          : enterSalon(story.theme)
                                    }
                                    title={
                                      isHorsSalon
                                        ? 'Histoire libre publiée hors salon — Voir tout Pêle-mêle'
                                        : `Salon d’origine : ${originLabel} — Cliquer pour y entrer`
                                    }
                                    style={
                                      originPalette?.textAccent
                                        ? { color: originPalette.textAccent }
                                        : undefined
                                    }
                                    className="group inline-flex items-center gap-1 font-medium text-stone-600 dark:text-slate-300 hover:underline cursor-pointer dark:brightness-125"
                                  >
                                    <span>{originLabel}</span>
                                    <ArrowUpRight className="w-3 h-3 shrink-0 opacity-70 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                                  </button>
                                  <span aria-hidden="true">·</span>
                                  <StoryFormatKicker story={story} showDetails={true} />
                                  <span aria-hidden="true">·</span>
                                  {story.isAnonymous ? (
                                    <span className="text-stone-600 dark:text-slate-400">Auteur anonyme</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openMemberWall(story.authorId)}
                                      className="hover:underline hover:text-stone-900 dark:hover:text-white"
                                    >
                                      {story.authorName}
                                    </button>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span>{story.readingMinutes} min</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatFrenchDate(story.createdAt?.toDate() ?? null)}</span>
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
                                      accentColor={originPalette?.textAccent ?? '#1B365D'}
                                      size="sm"
                                    />
                                    <div className="min-w-0 flex-1 space-y-2">
                                      <h3 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 leading-snug">
                                        <button
                                          type="button"
                                          onClick={() => openStoryReader(story)}
                                          className="text-left hover:opacity-80 transition-opacity focus-visible:outline-none"
                                        >
                                          {story.title}
                                        </button>
                                      </h3>
                                      {isAdult18Story(story) && story.authorId !== user?.uid ? (
                                        <AdultCardPreventionNotice
                                          minAge={story.minAge}
                                          isMature={story.isMature}
                                          adultCharterBypass={story.adultCharterBypass}
                                          preventionFlags={story.preventionFlags}
                                          matureReason={story.matureReason}
                                        />
                                      ) : getStoryCapsuleState(story, user?.uid).isLockedForViewer ? (
                                        <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-stone-50 dark:bg-white/[0.04] px-3 py-2 text-xs text-stone-700 dark:text-slate-300 flex items-start gap-2">
                                          {getStoryCapsuleState(story, user?.uid).isTimeLocked ? (
                                            <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                          ) : (
                                            <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                          )}
                                          <span className="leading-relaxed line-clamp-3">
                                            {getStoryCapsuleState(story, user?.uid).teaserLabel}
                                          </span>
                                        </div>
                                      ) : (
                                        <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                                          {story.excerpt}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <h3 className="font-display text-2xl font-medium text-stone-900 dark:text-slate-100 leading-snug">
                                      <button
                                        type="button"
                                        onClick={() => openStoryReader(story)}
                                        className="text-left hover:opacity-80 transition-opacity focus-visible:outline-none"
                                      >
                                        {story.title}
                                      </button>
                                    </h3>
                                    {isAdult18Story(story) && story.authorId !== user?.uid ? (
                                      <AdultCardPreventionNotice
                                        minAge={story.minAge}
                                        isMature={story.isMature}
                                        adultCharterBypass={story.adultCharterBypass}
                                        preventionFlags={story.preventionFlags}
                                        matureReason={story.matureReason}
                                      />
                                    ) : getStoryCapsuleState(story, user?.uid).isLockedForViewer ? (
                                      <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-stone-50 dark:bg-white/[0.04] px-3 py-2 text-xs text-stone-700 dark:text-slate-300 flex items-start gap-2">
                                        {getStoryCapsuleState(story, user?.uid).isTimeLocked ? (
                                          <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                        ) : (
                                          <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                        )}
                                        <span className="leading-relaxed line-clamp-3">
                                          {getStoryCapsuleState(story, user?.uid).teaserLabel}
                                        </span>
                                      </div>
                                    ) : (
                                      <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                                        {story.excerpt}
                                      </p>
                                    )}
                                  </>
                                )}
                                <TaggedMembersRow
                                  story={story}
                                  onOpenMemberWall={openMemberWall}
                                  className="pt-1"
                                  compact
                                />
                              </div>

                              <div className="pt-4 border-t border-stone-200/60 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-3.5 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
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
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleBookmark(story)}
                                    title={
                                      bookmarkedStoryIds.has(story.storyId)
                                        ? 'Retirer des favoris'
                                        : 'Enregistrer pour lire plus tard'
                                    }
                                    aria-label="Enregistrer pour lire plus tard"
                                    className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full transition-colors ${
                                      bookmarkedStoryIds.has(story.storyId)
                                        ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                        : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                                    }`}
                                  >
                                    <Bookmark
                                      className={`w-3.5 h-3.5 ${
                                        bookmarkedStoryIds.has(story.storyId) ? 'fill-current' : ''
                                      }`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void handleOpenRepost(story)}
                                    title={
                                      repostedStoryIds.has(story.storyId)
                                        ? 'Repartagé — Modifier'
                                        : 'Repartager sur mon compte'
                                    }
                                    aria-label="Repartager"
                                    className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full transition-colors ${
                                      repostedStoryIds.has(story.storyId)
                                        ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
                                        : 'text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
                                    }`}
                                  >
                                    <Repeat2 className="w-3.5 h-3.5" />
                                  </button>

                                  {story.visibility === 'public' &&
                                    story.customSalonVisibility !== 'private' &&
                                    isStoryCompliantForPublicFeed(story) && (
                                      <button
                                        type="button"
                                        onClick={() => setSharingStory(story)}
                                        title="Partager ce récit"
                                        aria-label={`Partager ${story.title}`}
                                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full text-stone-400 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                                      >
                                        <Share2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                  <button
                                    type="button"
                                    onClick={() => openStoryReader(story)}
                                    className="min-h-[36px] pl-2.5 pr-1.5 py-1 text-xs font-semibold text-stone-900 dark:text-white hover:opacity-70 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-opacity"
                                  >
                                    <span>Lire</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {hasMorePublicStories && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      disabled={loadingMorePublicStories}
                      onClick={() => void handleLoadMorePublicStories()}
                      className="min-h-[40px] px-5 py-2 text-xs font-medium text-stone-800 dark:text-slate-200 bg-white/80 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.10] rounded-full hover:border-stone-400 dark:hover:border-white/25 disabled:opacity-60 transition-colors"
                    >
                      {loadingMorePublicStories
                        ? 'Chargement des récits…'
                        : 'Charger plus de récits'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'themes' && (
          <ThemesView
            stories={openFeedStories}
            storiesLoaded={storiesLoaded}
            myStories={ownedStories}
            customSalons={customSalons}
            discoverableProfiles={discoverableProfiles}
            bookmarkedStoryIds={bookmarkedStoryIds}
            repostedStoryIds={repostedStoryIds}
            onToggleBookmark={(story) => void handleToggleBookmark(story)}
            onOpenRepost={(story) => void handleOpenRepost(story)}
            onShareStory={setSharingStory}
            onReadStory={(story) => openStoryReader(story)}
            onOpenMemberWall={openMemberWall}
            onEnterSalon={(salonId) => enterSalon(salonId)}
            onEnterCustomSalon={(customSalonId) => enterCustomSalon(customSalonId)}
            onOpenPeleMele={() => navigateTo('pelemele')}
            onWriteNovel={(genre) =>
              void openComposer({ format: 'roman', romanMode: 'new', novelGenre: genre })
            }
            onWriteConfession={(theme) =>
              void openComposer({ theme, format: 'confession' })
            }
            onShowNotice={showNotice}
          />
        )}

        {activeTab === 'passerelles' && (
          <ExchangesView
            exchanges={exchanges}
            hasMoreExchanges={hasMoreExchanges}
            loadingMoreExchanges={loadingMoreExchanges}
            onLoadMoreExchanges={() => void handleLoadMoreExchanges()}
            stories={openSalonEligibleStories}
            discoverableProfiles={discoverableProfiles}
            relationships={userRelationships}
            selectedExchangeId={selectedExchangeId}
            initialRecipientId={pendingDirectRecipientId}
            onClearInitialRecipient={() => setPendingDirectRecipientId(null)}
            onSelectExchange={setSelectedExchangeId}
            onReadStory={(story) => openStoryReader(story)}
            onOpenStoryById={(id) => void handleOpenStoryById(id)}
            onOpenMemberWall={openMemberWall}
            onExploreStories={() => enterSalon(null)}
            onOpenReport={setReportDraft}
          />
        )}

        {activeTab === 'carnet' && (
          <JournalView
            myStories={ownedStories}
            hasMoreStories={hasMoreMyStories}
            loadingMoreStories={loadingMoreMyStories}
            onLoadMoreStories={() => void handleLoadMoreMyStories()}
            publicStories={openFeedStories}
            existingExchanges={exchanges}
            bookmarks={bookmarks}
            quotes={userQuotes}
            reposts={myReposts}
            userWarnings={userWarnings}
            myModerationCases={myModerationCases}
            relationships={userRelationships}
            requestedSubTab={journalSubTabRequest}
            onReadStory={(story) => openStoryReader(story)}
            onOpenStoryById={(id) => void handleOpenStoryById(id)}
            onEditStory={(story) => void openComposer({ edit: story })}
            onEditRepost={(r) => void handleEditRepost(r)}
            onOpenMemberWall={openMemberWall}
            onAddChapterToNovel={(story) =>
              void openComposer({
                format: 'roman',
                romanMode: 'append',
                novelId: story.storyId,
                theme: story.theme,
                scope: story.storyScope,
                customSalonId: story.customSalonId ?? null,
              })
            }
            onNewStory={() => void openComposer()}
            onOpenExchange={(exchangeId) => {
              setSelectedExchangeId(exchangeId);
              navigateTo('passerelles');
            }}
            onOpenMyProfile={() => {
              setSettingsTabRequest(null);
              setProfilesSubTab('my-profile');
              navigateTo('membres', null, null);
            }}
          />
        )}

        {activeTab === 'moderation' && (
          <ModerationCenterView
            allCases={allModerationCases}
            hasMoreCases={hasMoreAllCases}
            loadingMoreCases={loadingMoreAllCases}
            onLoadMoreCases={() => void handleLoadMoreAllCases()}
            allWarnings={allWarnings}
            myCases={myModerationCases}
            userWarnings={userWarnings}
            publicStories={publicStories}
            discoverableProfiles={discoverableProfiles}
            predefinedSalonModerators={predefinedSalonModerators}
            onOpenMemberWall={openMemberWall}
          />
        )}
      </main>

      <footer className="border-t border-stone-200/60 dark:border-white/[0.06] bg-transparent mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-7 space-y-4 text-xs text-stone-400 dark:text-slate-500">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="truncate">
              Lisière · Créé par{' '}
              <span className="text-stone-600 dark:text-slate-300 font-medium">Kris Ivan N’dri</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button
                type="button"
                onClick={() => enterSalon('faq')}
                className="hover:text-stone-900 dark:hover:text-white transition-colors"
              >
                FAQ &amp; entraide
              </button>
              <button
                type="button"
                onClick={() => navigateTo('confidentialite')}
                className="hover:text-stone-900 dark:hover:text-white transition-colors"
              >
                À propos &amp; confidentialité
              </button>
              <PWAInstallButton
                variant="footer"
                onOpenMobileGuide={() => setShowMobileAppModal(true)}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-stone-200/50 dark:border-white/[0.05] flex items-center justify-between gap-3">
            <KrisNdriCorpMark variant="footer" />
          </div>
        </div>
      </footer>
        </div>
      </div>

      {/* Dedicated Frosted Mobile Bottom Tab Bar */}
      <nav
        aria-label="Navigation essentielle mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-stone-200/60 dark:border-white/[0.06] bg-[#FAF8F5]/85 dark:bg-[#080A0F]/85 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-14">
          <button
            type="button"
            onClick={() => enterSalon(null)}
            aria-current={highlightedTab === 'recits' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              highlightedTab === 'recits'
                ? 'text-stone-950 dark:text-white font-semibold'
                : 'text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Salons</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPeleMeleFocus('all');
              navigateTo('pelemele');
            }}
            aria-current={highlightedTab === 'pelemele' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              highlightedTab === 'pelemele'
                ? 'text-stone-950 dark:text-white font-semibold'
                : 'text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span>Pêle-mêle</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('passerelles')}
            aria-current={highlightedTab === 'passerelles' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              highlightedTab === 'passerelles'
                ? 'text-stone-950 dark:text-white font-semibold'
                : 'text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            <span className="relative">
              <MessageSquareHeart className="w-4 h-4 shrink-0" />
              {visibleExchangesCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-stone-900 dark:bg-white"
                />
              )}
            </span>
            <span>Passerelles</span>
          </button>

          <button
            type="button"
            onClick={() => navigateTo('carnet')}
            aria-current={highlightedTab === 'carnet' ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              highlightedTab === 'carnet'
                ? 'text-stone-950 dark:text-white font-semibold'
                : 'text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-slate-200'
            }`}
          >
            <span className="relative">
              <BookOpen className="w-4 h-4 shrink-0" />
              {unacknowledgedWarnings.length > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-red-600"
                />
              )}
            </span>
            <span>Mon carnet</span>
          </button>
        </div>
      </nav>

      {/* Reader Modal */}
      <StoryReaderModal
        story={readingStory}
        onClose={closeStoryReader}
        existingExchanges={exchanges}
        existingStories={[...publicStories, ...ownedStories]}
        customSalons={customSalons}
        userQuotes={userQuotes}
        discoverableProfiles={discoverableProfiles}
        hiddenUserIds={hiddenUserIds}
        adminUserIds={adminUserIds}
        moderatorsBySalon={predefinedSalonModerators}
        isBookmarked={Boolean(readingStory && bookmarkedStoryIds.has(readingStory.storyId))}
        isReposted={Boolean(readingStory && repostedStoryIds.has(readingStory.storyId))}
        onToggleBookmark={(story) => void handleToggleBookmark(story)}
        onOpenRepost={(story) => void handleOpenRepost(story)}
        onShareStory={setSharingStory}
        onOpenExchange={(exchangeId) => {
          setSelectedExchangeId(exchangeId);
          navigateTo('passerelles');
        }}
        onOpenMemberWall={openMemberWall}
        onEnterSalon={(salonId) => enterSalon(salonId)}
        onEnterCustomSalon={(customSalonId) => enterCustomSalon(customSalonId)}
        onOpenPeleMele={() => navigateTo('pelemele')}
        onOpenReport={setReportDraft}
        onOpenAgeSettings={() => {
          setReadingStory(null);
          setProfilesSubTab('edit-profile');
          navigateTo('membres', null, null);
        }}
        onEditStory={(storyToEdit) => {
          closeStoryReader();
          void openComposer({ edit: storyToEdit });
        }}
        onStoryClaimed={(claimedName) => {
          showNotice(`Cet écrit est désormais publié sous votre nom (${claimedName}).`);
        }}
        onReaderAudioActiveChange={setReaderAudioActive}
      />

      {/* Social & In-App Share Modal */}
      <ShareStoryModal
        story={sharingStory}
        customSalons={customSalons}
        discoverableProfiles={discoverableProfiles}
        hiddenUserIds={hiddenUserIds}
        onClose={() => setSharingStory(null)}
        onEnterSalon={(id) => enterSalon(id)}
        onEnterCustomSalon={(id) => enterCustomSalon(id)}
        onOpenExchange={(exchangeId) => {
          setSelectedExchangeId(exchangeId);
          navigateTo('passerelles');
        }}
        onSharedNotice={showNotice}
      />

      {/* Global Reporting Modal */}
      <ReportModal
        draft={reportDraft}
        onClose={() => setReportDraft(null)}
        onSubmitted={(_caseId, blockedNow) => {
          showNotice(
            blockedNow
              ? 'Signalement transmis pour étude de cas et membre bloqué.'
              : 'Signalement transmis pour étude de cas.'
          );
        }}
      />

      {/* Repost Modal */}
      <RepostModal
        story={repostingStory}
        existingRepost={
          repostingStory
            ? myReposts.find((r) => r.storyId === repostingStory.storyId) ?? null
            : null
        }
        userProfile={profile}
        discoverableProfiles={discoverableProfiles}
        onClose={() => setRepostingStory(null)}
        onSaved={(vis, removed) => {
          if (removed) {
            showNotice('Repartage retiré de votre compte.');
          } else {
            const msg =
              vis === 'public'
                ? 'Histoire repartagée publiquement sur votre mur.'
                : vis === 'contacts'
                  ? 'Repartage enregistré pour vos contacts uniquement.'
                  : vis === 'custom'
                    ? 'Repartage enregistré pour les membres sélectionnés.'
                    : 'Histoire repartagée en privé sur votre compte.';
            showNotice(msg);
          }
        }}
      />

      {/* Composer Modal */}
      {user && (
        <StoryComposerModal
          isOpen={composerOpen}
          onClose={() => {
            setComposerOpen(false);
            setEditingStory(null);
          }}
          authorId={user.uid}
          authorName={authorDisplayName}
          initialTheme={composerDefaults.theme}
          initialScope={composerDefaults.scope}
          initialPrompt={composerDefaults.prompt}
          initialStarter={composerDefaults.starter}
          initialFormat={composerDefaults.format ?? 'confession'}
          initialRomanMode={composerDefaults.romanMode ?? 'new'}
          initialNovelId={composerDefaults.novelId ?? null}
          initialNovelGenre={composerDefaults.novelGenre}
          customSalons={customSalons}
          initialCustomSalonId={composerDefaults.customSalonId ?? null}
          myStories={ownedStories}
          publicStories={publicStories}
          discoverableProfiles={discoverableProfiles}
          editingStory={effectiveEditingStory}
          onChapterSaved={(novel) => {
            showNotice(
              `Le chapitre ${(novel.chapterCount ?? 1) + 1} a été ajouté à « ${novel.title} ».`
            );
          }}
          onSaved={(_storyId, visibility, savedTheme, savedCustomSalonId, savedScope) => {
            if (savedCustomSalonId) {
              enterCustomSalon(savedCustomSalonId);
              showNotice('Votre récit a été déposé dans le salon communautaire.');
            } else if (visibility === 'public' && savedScope === 'pelemele') {
              navigateTo('pelemele');
              showNotice('Votre histoire libre a été publiée dans Histoires pêle-mêle.');
            } else if (visibility === 'public') {
              navigateTo('recits', savedTheme);
              showNotice('Votre récit est désormais partagé dans le salon.');
            } else {
              navigateTo('carnet');
              showNotice('Votre brouillon privé a été enregistré dans votre carnet.');
            }
          }}
        />
      )}

      {/* Create / Edit Community Salon Modal */}
      {user && (
        <CustomSalonModal
          isOpen={customSalonModalOpen}
          onClose={() => {
            setCustomSalonModalOpen(false);
            setEditingCustomSalon(null);
          }}
          ownerId={user.uid}
          ownerName={authorDisplayName}
          editingSalon={editingCustomSalon}
          onSaved={(salonId, isEdit) => {
            enterCustomSalon(salonId);
            showNotice(
              isEdit
                ? 'Les règles et informations du salon ont été mises à jour.'
                : 'Votre salon a été ouvert ! Vous pouvez maintenant y déposer vos histoires.'
            );
          }}
        />
      )}

      <AgeOnboardingModal
        isOpen={needsAgeOnboarding}
        onDismiss={dismissAgeOnboarding}
        onSaved={(age) =>
          showNotice(
            `Âge enregistré (${age} ans) : les récits proposés sont désormais adaptés à votre âge.`
          )
        }
      />

      <MobileAppModal
        open={showMobileAppModal}
        initialShowDiagnostics={openMobileModalWithDiagnostics}
        onClose={() => {
          setShowMobileAppModal(false);
          setOpenMobileModalWithDiagnostics(false);
        }}
      />

      <PhonePermissionsPrompt
        introActive={introActive}
        hasBlockingModal={
          needsAgeOnboarding ||
          composerOpen ||
          customSalonModalOpen ||
          showMobileAppModal ||
          Boolean(readingStory || repostingStory || sharingStory || reportDraft)
        }
        onOpenMobileGuide={() => setShowMobileAppModal(true)}
      />
      <AppUpdateToast />
      <OfflineIndicator />
      {appThemeAudio.renderPlayer()}
    </div>
  );
}

export default function App() {
  const [showIntro, setShowIntro] = useState(true);

  return (
    <ErrorBoundary>
      <AuthProvider>
        {showIntro && <LaunchIntro onComplete={() => setShowIntro(false)} />}
        <SalonApp introActive={showIntro} />
      </AuthProvider>
    </ErrorBoundary>
  );
}
