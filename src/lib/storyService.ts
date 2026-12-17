import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  Query,
  QueryDocumentSnapshot,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { sanitizeMemberBadges } from './memberBadges';
import { isModerationAdminEmail } from './moderationLabels';
import { estimateReadingMinutes, isStrictNovelGenre, STORY_THEMES } from './themes';
import {
  checkLocalContentHygiene,
  evaluateConfessionLength,
  evaluateNovelChapterLength,
  sanitizePreventionFlags,
} from './contentRegulation';
import {
  AdultPreventionFlagId,
  AgeRating,
  Chapter,
  ContentGuardKind,
  ContentGuardVerdict,
  CustomSalon,
  CustomSalonMessage,
  CustomSalonVisibility,
  Echo,
  EchoReplyType,
  Exchange,
  ExchangeMessage,
  ExchangeStatus,
  FavoriteAuthor,
  FIELD_LIMITS,
  ID_PATTERN,
  MemberBadgeId,
  MemberWarning,
  MobileDistributionConfig,
  ModerationAiAnalysis,
  ModerationCase,
  ModerationGravityLevel,
  ModerationReportCategory,
  ModerationReviewStep,
  ModerationTargetType,
  NovelGenre,
  PassageReaction,
  PassageReactionEmotion,
  PlagiarismReportReason,
  PredefinedSalonModerator,
  PrivateUserInfo,
  PublicProfile,
  ReleaseCadence,
  RepostVisibility,
  SalonMember,
  SalonMemberRole,
  SalonMemberStatus,
  SalonMessage,
  SalonThread,
  SalonThreadReply,
  SalonThreadScope,
  SeriesStatus,
  Story,
  StoryBookmark,
  StoryFormat,
  StoryQuote,
  StoryRepost,
  StoryResonanceEvent,
  StoryScope,
  StoryThemeId,
  StoryViewEvent,
  StoryVisibility,
  TaggedMember,
  ThemeTrackSource,
  UserRelationship,
  UserRelationshipKind,
  WallAccentTone,
  WallItem,
  WallItemKind,
  WallPhotoLayout,
  WallPhotoPlacement,
  WarningSeverity,
} from '../types/story';

declare const __LISIERE_BUILD_ID__: string | undefined;

const LISIERE_CLIENT_BUILD_ID =
  typeof __LISIERE_BUILD_ID__ === 'string' && __LISIERE_BUILD_ID__
    ? __LISIERE_BUILD_ID__
    : 'dev';

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (typeof code === 'string' && code.toLowerCase().includes('permission')) {
    return true;
  }
  const message = err instanceof Error ? err.message : String(err);
  return message.toLowerCase().includes('permission');
}

function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'failed-precondition') return true;
  const message = err instanceof Error ? err.message : String(err);
  return message.toLowerCase().includes('requires an index');
}

export type PaginationCursor = QueryDocumentSnapshot<DocumentData> | null;

export interface PaginationMeta {
  lastDoc: PaginationCursor;
  hasMore: boolean;
}

export interface PaginatedResult<T> {
  items: T[];
  lastDoc: PaginationCursor;
  hasMore: boolean;
}

function subscribeWithOrderedFallback<T>(params: {
  path: string;
  pageSize: number;
  buildOrderedQuery: () => Query<DocumentData>;
  buildFallbackQuery: () => Query<DocumentData>;
  sortFallback?: (items: T[]) => T[];
  mapItems?: (items: T[]) => T[];
  onData: (items: T[], meta: PaginationMeta) => void;
}): () => void {
  let activeUnsub = () => {};
  let disposed = false;

  const start = (ordered: boolean) => {
    const q = ordered ? params.buildOrderedQuery() : params.buildFallbackQuery();
    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        const raw = snapshot.docs.map((d) => d.data() as T);
        const sorted = ordered
          ? params.mapItems
            ? params.mapItems(raw)
            : raw
          : params.sortFallback
            ? params.sortFallback([...raw])
            : raw;
        const lastDoc =
          ordered && snapshot.docs.length > 0
            ? snapshot.docs[snapshot.docs.length - 1]
            : null;
        params.onData(sorted, {
          lastDoc,
          hasMore: ordered && snapshot.docs.length >= params.pageSize,
        });
      },
      (error) => {
        if (ordered && isMissingIndexError(error) && !disposed) {
          start(false);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, params.path);
      }
    );
  };

  start(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

async function fetchMorePaginatedDocs<T>(params: {
  path: string;
  buildQuery: () => Query<DocumentData>;
  pageSize: number;
  transform?: (items: T[]) => T[];
}): Promise<PaginatedResult<T>> {
  try {
    const snap = await getDocs(params.buildQuery());
    const raw = snap.docs.map((d) => d.data() as T);
    const items = params.transform ? params.transform(raw) : raw;
    const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      items,
      lastDoc,
      hasMore: snap.docs.length >= params.pageSize,
    };
  } catch (error) {
    if (isMissingIndexError(error)) {
      return { items: [], lastDoc: null, hasMore: false };
    }
    handleFirestoreError(error, OperationType.LIST, params.path);
  }
}

function buildSafeDiagnosticTag(parsed?: {
  operationType?: string;
  path?: string | null;
  ruleHints?: string[];
}): string {
  const op = parsed?.operationType || 'write';
  const rootPath = parsed?.path ? parsed.path.split('/').filter(Boolean)[0] || 'doc' : 'doc';
  const hint =
    Array.isArray(parsed?.ruleHints) && parsed.ruleHints.length > 0
      ? ` · ${parsed.ruleHints.slice(0, 3).join(',')}`
      : '';
  return `${op} · ${rootPath} · v${LISIERE_CLIENT_BUILD_ID}${hint}`;
}

export function formatFriendlyFirestoreError(
  err: unknown,
  fallback: string,
  permissionMessage?: string
): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      operationType?: string;
      path?: string | null;
      ruleHints?: string[];
      authInfo?: {
        userId?: string | null;
        emailVerified?: boolean | null;
      };
    };
    if (parsed?.error) {
      if (parsed.error.toLowerCase().includes('permission')) {
        if (parsed.authInfo?.userId === null || (!parsed.authInfo && !auth.currentUser)) {
          return 'Votre session Google n’est plus active sur cet appareil. Reconnectez-vous avec Google puis réessayez.';
        }
        if (parsed.authInfo?.emailVerified === false) {
          return 'Votre adresse e-mail Google n’est pas encore vérifiée. Reconnectez-vous avec Google pour actualiser votre session.';
        }
        const diag = buildSafeDiagnosticTag(parsed);
        const baseMsg =
          permissionMessage ||
          'Action refusée par les règles de sécurité. Vérifiez votre connexion Google ou actualisez l’application.';
        return `${baseMsg} [${diag}]`;
      }
      return parsed.error;
    }
  } catch {
    // Not JSON
  }
  if (err.message.toLowerCase().includes('permission')) {
    if (!auth.currentUser) {
      return 'Votre session Google n’est plus active sur cet appareil. Reconnectez-vous avec Google puis réessayez.';
    }
    const baseMsg =
      permissionMessage ||
      'Action refusée par les règles de sécurité. Vérifiez votre connexion Google ou actualisez l’application.';
    return `${baseMsg} [v${LISIERE_CLIENT_BUILD_ID}]`;
  }
  return err.message || fallback;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function clampString(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  let utf16Count = 0;
  let out = '';
  for (const ch of trimmed) {
    if (utf16Count + ch.length > max) break;
    out += ch;
    utf16Count += ch.length;
  }
  return out;
}

function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const id = `${prefix}_${randomPart}`;
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function assertValidId(id: string, label: string): void {
  if (!id || id.length > 128 || !ID_PATTERN.test(id)) {
    throw new Error(`Identifiant invalide (${label}).`);
  }
}

function toTimestampMs(ts: Timestamp | null | undefined): number {
  if (!ts) return 0;
  return ts.toMillis();
}

export function buildExchangeId(storyId: string, uidA: string, uidB: string): string {
  const pair = [uidA, uidB].sort();
  return `ex_${storyId.slice(0, 32)}_${pair[0]}_${pair[1]}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

export function buildDirectExchangeId(uidA: string, uidB: string): string {
  const pair = [uidA, uidB].sort();
  return `dm_${pair[0]}_${pair[1]}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export async function ensureUserProfiles(user: User): Promise<void> {
  assertValidId(user.uid, 'userId');
  try {
    await user.getIdToken(false);
  } catch {
    // Ignore transient token lookup failure; write paths retry with force-refresh if needed
  }

  const publicPath = `publicProfiles/${user.uid}`;
  const publicRef = doc(db, 'publicProfiles', user.uid);

  const syncPublicProfileAndWelcome = async (): Promise<void> => {
    const shouldBeAdmin = isModerationAdminEmail(user.email) && user.emailVerified !== false;
    const publicSnap = await getDoc(publicRef);
    if (!publicSnap.exists()) {
      const rawName = (user.displayName || user.email?.split('@')[0] || 'Auteur').trim();
      const displayName =
        rawName.length >= FIELD_LIMITS.displayName.min
          ? rawName.slice(0, FIELD_LIMITS.displayName.max)
          : 'Auteur';
      const normalizedPhotoUrl = normalizePersistedImageUrl(user.photoURL || '');
      const safePhotoUrl =
        normalizedPhotoUrl.length >= 8 && /^https?:\/\/[^\s<>"'`]+$/.test(normalizedPhotoUrl)
          ? clampString(normalizedPhotoUrl, FIELD_LIMITS.avatarUrl.max)
          : '';
      const batch = writeBatch(db);
      batch.set(publicRef, {
        userId: user.uid,
        displayName,
        bio: '',
        listeningNote: '',
        favoriteTrackTitle: '',
        favoriteTrackArtist: '',
        favoriteTrackUrl: '',
        favoriteNovel: '',
        interests: '',
        avatarUrl: safePhotoUrl,
        discoverable: true,
        ...(shouldBeAdmin ? { isAdmin: true, badges: ['administrateur'] } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (user.emailVerified !== false) {
        const welcomeHeadline = clampString(
          `Bienvenue sur Lisière, ${displayName}`,
          FIELD_LIMITS.welcomeHeadline.max
        );
        const welcomeMessage = clampString(
          `${displayName} vient de rejoindre les salons de Lisière. Souhaitez-lui la bienvenue ou invitez-le à découvrir vos récits.`,
          FIELD_LIMITS.welcomeMessage.max
        );
        batch.set(doc(db, 'memberWelcomes', user.uid), {
          userId: user.uid,
          displayName,
          avatarUrl: safePhotoUrl,
          headline: welcomeHeadline,
          message: welcomeMessage,
          isPublic: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const data = publicSnap.data() as Partial<PublicProfile>;
      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (typeof data.bio !== 'string') {
        patch.bio = '';
      }
      if (typeof data.listeningNote !== 'string') {
        patch.listeningNote = '';
      }
      if (data.discoverable === undefined) {
        patch.discoverable = true;
      }
      if (shouldBeAdmin && data.isAdmin !== true) {
        patch.isAdmin = true;
      }
      if (shouldBeAdmin) {
        const currentBadges = sanitizeMemberBadges(data.badges);
        if (!currentBadges.includes('administrateur')) {
          patch.badges = sanitizeMemberBadges(['administrateur', ...currentBadges]);
        }
      }
      if (Object.keys(patch).length > 1) {
        await updateDoc(publicRef, patch);
      }
    }
  };

  try {
    await syncPublicProfileAndWelcome();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await user.getIdToken(true);
        await syncPublicProfileAndWelcome();
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.WRITE, publicPath);
      }
    } else {
      handleFirestoreError(error, OperationType.WRITE, publicPath);
    }
  }

  const privatePath = `users/${user.uid}/private/info`;
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const syncPrivateInfo = async (): Promise<void> => {
    const privateSnap = await getDoc(privateRef);
    if (!privateSnap.exists()) {
      const email = clampString(user.email || 'utilisateur@lisiere.app', 200);
      await setDoc(privateRef, {
        userId: user.uid,
        email: email.length >= 3 ? email : 'utilisateur@lisiere.app',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  try {
    await syncPrivateInfo();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await user.getIdToken(true);
        await syncPrivateInfo();
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.WRITE, privatePath);
      }
    } else {
      handleFirestoreError(error, OperationType.WRITE, privatePath);
    }
  }
}

export function subscribeToPublicProfile(
  userId: string,
  onData: (profile: PublicProfile | null) => void
): () => void {
  const path = `publicProfiles/${userId}`;
  return onSnapshot(
    doc(db, 'publicProfiles', userId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as PublicProfile) : null);
    },
    (error) => {
      if (isPermissionDeniedError(error) && auth.currentUser?.uid !== userId) {
        onData(null);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToPrivateInfo(
  userId: string,
  onData: (info: PrivateUserInfo | null) => void
): () => void {
  assertValidId(userId, 'userId');
  const path = `users/${userId}/private/info`;
  return onSnapshot(
    doc(db, 'users', userId, 'private', 'info'),
    (snap) => {
      onData(snap.exists() ? (snap.data() as PrivateUserInfo) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function updateUserAgeProfile(userId: string, rawAge: number): Promise<number> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer votre âge');
  assertValidId(userId, 'userId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que votre propre profil privé.');
  }
  const parsed = Math.round(Number(rawAge));
  if (!Number.isFinite(parsed) || parsed < FIELD_LIMITS.userAge.min || parsed > FIELD_LIMITS.userAge.max) {
    throw new Error(
      `Veuillez indiquer un âge valide entre ${FIELD_LIMITS.userAge.min} et ${FIELD_LIMITS.userAge.max} ans.`
    );
  }

  const currentYear = new Date().getFullYear();
  const birthYear = Math.max(1900, Math.min(2026, currentYear - parsed));
  const privatePath = `users/${userId}/private/info`;
  const privateRef = doc(db, 'users', userId, 'private', 'info');

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, privatePath, async () => {
    const snap = await getDoc(privateRef);
    if (!snap.exists()) {
      const email = clampString(currentUser.email || 'utilisateur@lisiere.app', 200);
      await setDoc(privateRef, {
        userId,
        email: email.length >= 3 ? email : 'utilisateur@lisiere.app',
        declaredAge: parsed,
        birthYear,
        ageUpdatedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        declaredAge: parsed,
        birthYear,
        ageUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return parsed;
  });
}

const VALID_SALON_THEME_SET = new Set<StoryThemeId>([
  'creation',
  'rencontres',
  'solitudes',
  'premiers-elans',
  'quotidien',
  'faq',
]);

export async function updateUserFavoriteThemes(
  userId: string,
  rawThemes: StoryThemeId[]
): Promise<StoryThemeId[]> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer vos salons favoris');
  assertValidId(userId, 'userId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que vos propres préférences.');
  }
  const sanitized = Array.from(
    new Set(rawThemes.filter((t): t is StoryThemeId => VALID_SALON_THEME_SET.has(t)))
  ).slice(0, 6);

  const privatePath = `users/${userId}/private/info`;
  const privateRef = doc(db, 'users', userId, 'private', 'info');

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, privatePath, async () => {
    const snap = await getDoc(privateRef);
    if (!snap.exists()) {
      const email = clampString(currentUser.email || 'utilisateur@lisiere.app', 200);
      await setDoc(privateRef, {
        userId,
        email: email.length >= 3 ? email : 'utilisateur@lisiere.app',
        favoriteThemes: sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, {
        favoriteThemes: sanitized,
        updatedAt: serverTimestamp(),
      });
    }
    return sanitized;
  });
}

const DISCOVERABLE_PROFILES_PAGE_SIZE = 30;

export function subscribeToDiscoverableProfiles(
  onData: (profiles: PublicProfile[], meta?: PaginationMeta) => void
): () => void {
  return subscribeWithOrderedFallback<PublicProfile>({
    path: 'publicProfiles',
    pageSize: DISCOVERABLE_PROFILES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'publicProfiles'),
        where('discoverable', '==', true),
        orderBy('displayName', 'asc'),
        limit(DISCOVERABLE_PROFILES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'publicProfiles'),
        where('discoverable', '==', true),
        limit(DISCOVERABLE_PROFILES_PAGE_SIZE)
      ),
    sortFallback: (list) => list.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr')),
    onData,
  });
}

export async function fetchMoreDiscoverableProfiles(
  cursor: PaginationCursor,
  pageSize = DISCOVERABLE_PROFILES_PAGE_SIZE
): Promise<PaginatedResult<PublicProfile>> {
  if (!cursor) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<PublicProfile>({
    path: 'publicProfiles',
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'publicProfiles'),
        where('discoverable', '==', true),
        orderBy('displayName', 'asc'),
        startAfter(cursor),
        limit(pageSize)
      ),
  });
}

export async function fetchPublicProfile(userId: string): Promise<PublicProfile | null> {
  assertValidId(userId, 'userId');
  const path = `publicProfiles/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', userId));
    return snap.exists() ? (snap.data() as PublicProfile) : null;
  } catch (error) {
    if (isPermissionDeniedError(error) && auth.currentUser?.uid !== userId) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface ProfileUpdatePayload {
  displayName: string;
  bio: string;
  listeningNote: string;
  favoriteTrackTitle?: string;
  favoriteTrackArtist?: string;
  favoriteTrackUrl?: string;
  favoriteNovel?: string;
  interests?: string;
  avatarUrl?: string;
  photoLayout?: WallPhotoLayout;
  photoAlbumTitle?: string;
  photoAlbumNote?: string;
  discoverable?: boolean;
  commentsDisabled?: boolean;
}

const VALID_PHOTO_LAYOUT_SET = new Set<WallPhotoLayout>(['album', 'cote', 'bento', 'galerie']);
const VALID_PHOTO_PLACEMENT_SET = new Set<WallPhotoPlacement>(['auto', 'top', 'side']);

export async function updatePublicProfile(
  userId: string,
  payload: ProfileUpdatePayload
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('mettre à jour votre profil');
  assertValidId(userId, 'userId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que votre propre profil public.');
  }
  const displayName = clampString(payload.displayName, FIELD_LIMITS.displayName.max);
  if (codePointLength(displayName) < FIELD_LIMITS.displayName.min) {
    throw new Error('Votre nom affiché doit contenir au moins 2 caractères.');
  }

  const updateFields: Record<string, unknown> = {
    displayName,
    bio: clampString(payload.bio, FIELD_LIMITS.bio.max),
    listeningNote: clampString(payload.listeningNote, FIELD_LIMITS.listeningNote.max),
    updatedAt: serverTimestamp(),
  };

  if (payload.favoriteTrackTitle !== undefined) {
    updateFields.favoriteTrackTitle = clampString(
      payload.favoriteTrackTitle,
      FIELD_LIMITS.favoriteTrackTitle.max
    );
  }
  if (payload.favoriteTrackArtist !== undefined) {
    updateFields.favoriteTrackArtist = clampString(
      payload.favoriteTrackArtist,
      FIELD_LIMITS.favoriteTrackArtist.max
    );
  }
  if (payload.favoriteTrackUrl !== undefined) {
    const normalizedTrackUrl = normalizePersistedMusicUrl(payload.favoriteTrackUrl);
    if (normalizedTrackUrl.length > FIELD_LIMITS.favoriteTrackUrl.max) {
      throw new Error('Le lien musical du profil dépasse 500 caractères.');
    }
    if (!isAllowedPersistedMusicUrl(normalizedTrackUrl)) {
      throw new Error('Le lien musical du profil est invalide ou non sécurisé.');
    }
    updateFields.favoriteTrackUrl = normalizedTrackUrl;
  }
  if (payload.favoriteNovel !== undefined) {
    updateFields.favoriteNovel = clampString(payload.favoriteNovel, FIELD_LIMITS.favoriteNovel.max);
  }
  if (payload.interests !== undefined) {
    updateFields.interests = clampString(payload.interests, FIELD_LIMITS.interests.max);
  }
  if (payload.avatarUrl !== undefined) {
    const normalizedAvatarUrl = normalizePersistedImageUrl(payload.avatarUrl);
    if (normalizedAvatarUrl.length > FIELD_LIMITS.avatarUrl.max) {
      throw new Error('La photo de profil dépasse la taille maximale autorisée.');
    }
    if (!isAllowedPersistedImageUrl(normalizedAvatarUrl)) {
      throw new Error(
        'Le lien de photo de profil est invalide. Importez une image ou utilisez un lien https://.'
      );
    }
    updateFields.avatarUrl = normalizedAvatarUrl;
  }
  if (payload.photoLayout !== undefined && VALID_PHOTO_LAYOUT_SET.has(payload.photoLayout)) {
    updateFields.photoLayout = payload.photoLayout;
  }
  if (payload.photoAlbumTitle !== undefined) {
    updateFields.photoAlbumTitle = clampString(
      payload.photoAlbumTitle,
      FIELD_LIMITS.photoAlbumTitle.max
    );
  }
  if (payload.photoAlbumNote !== undefined) {
    updateFields.photoAlbumNote = clampString(
      payload.photoAlbumNote,
      FIELD_LIMITS.photoAlbumNote.max
    );
  }
  if (payload.discoverable !== undefined) {
    updateFields.discoverable = Boolean(payload.discoverable);
  }
  if (payload.commentsDisabled !== undefined) {
    updateFields.commentsDisabled = Boolean(payload.commentsDisabled);
  }

  const path = `publicProfiles/${userId}`;
  await ensurePublicProfileReady(currentUser);
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, async () => {
    const profileRef = doc(db, 'publicProfiles', userId);
    const welcomeRef = doc(db, 'memberWelcomes', userId);
    let welcomeExists = false;
    try {
      const welcomeSnap = await getDoc(welcomeRef);
      welcomeExists = welcomeSnap.exists();
    } catch {
      welcomeExists = false;
    }

    if (!welcomeExists) {
      await updateDoc(profileRef, updateFields);
      return;
    }

    const welcomePatch: Record<string, unknown> = {
      displayName,
      headline: clampString(
        `Bienvenue sur Lisière, ${displayName}`,
        FIELD_LIMITS.welcomeHeadline.max
      ),
      message: clampString(
        `${displayName} vient de rejoindre les salons de Lisière. Souhaitez-lui la bienvenue ou invitez-le à découvrir vos récits.`,
        FIELD_LIMITS.welcomeMessage.max
      ),
      updatedAt: serverTimestamp(),
    };
    if (payload.avatarUrl !== undefined) {
      welcomePatch.avatarUrl = updateFields.avatarUrl;
    }
    if (payload.discoverable !== undefined) {
      welcomePatch.isPublic = Boolean(payload.discoverable);
    }

    const batch = writeBatch(db);
    batch.update(profileRef, updateFields);
    batch.update(welcomeRef, welcomePatch);
    await batch.commit();
  });
}

export async function updateProfilePhotoGallerySettings(
  userId: string,
  patch: {
    photoLayout?: WallPhotoLayout;
    photoAlbumTitle?: string;
    photoAlbumNote?: string;
  }
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('mettre à jour votre galerie photo');
  assertValidId(userId, 'userId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que votre propre profil public.');
  }
  const updateFields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.photoLayout !== undefined && VALID_PHOTO_LAYOUT_SET.has(patch.photoLayout)) {
    updateFields.photoLayout = patch.photoLayout;
  }
  if (patch.photoAlbumTitle !== undefined) {
    updateFields.photoAlbumTitle = clampString(
      patch.photoAlbumTitle,
      FIELD_LIMITS.photoAlbumTitle.max
    );
  }
  if (patch.photoAlbumNote !== undefined) {
    updateFields.photoAlbumNote = clampString(
      patch.photoAlbumNote,
      FIELD_LIMITS.photoAlbumNote.max
    );
  }
  if (Object.keys(updateFields).length <= 1) return;

  const path = `publicProfiles/${userId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'publicProfiles', userId), updateFields)
  );
}

export async function updateProfileCommentsDisabled(
  userId: string,
  commentsDisabled: boolean
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('modifier ce réglage des commentaires');
  assertValidId(userId, 'userId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que votre propre profil public.');
  }
  const path = `publicProfiles/${userId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'publicProfiles', userId), {
      commentsDisabled: Boolean(commentsDisabled),
      updatedAt: serverTimestamp(),
    })
  );
}

export async function updateMemberProfileBadges(
  targetUserId: string,
  rawBadges: MemberBadgeId[]
): Promise<MemberBadgeId[]> {
  assertValidId(targetUserId, 'targetUserId');
  const currentUser = await ensureFreshVerifiedAuthUser('attribuer ou retirer des badges');
  if (!isModerationAdminEmail(currentUser.email)) {
    throw new Error('Seul l’administrateur de Lisière peut attribuer ou retirer des badges.');
  }

  const sanitized = sanitizeMemberBadges(rawBadges);
  const path = `publicProfiles/${targetUserId}`;
  return runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, async () => {
    await updateDoc(doc(db, 'publicProfiles', targetUserId), {
      badges: sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  });
}

// --- Yope-style Profile Wall Items ---

export function subscribeToWallItems(
  userId: string,
  onData: (items: WallItem[], meta?: PaginationMeta) => void
): () => void {
  const path = `publicProfiles/${userId}/wallItems`;
  const pageSize = 30;
  return subscribeWithOrderedFallback<WallItem>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'publicProfiles', userId, 'wallItems'),
        where('visibility', '==', 'public'),
        orderBy('displayOrder', 'asc'),
        orderBy('createdAt', 'desc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'publicProfiles', userId, 'wallItems'),
        where('visibility', '==', 'public'),
        limit(pageSize)
      ),
    sortFallback: (list) =>
      list.sort((a, b) => {
        const orderA = typeof a.displayOrder === 'number' ? a.displayOrder : 0;
        const orderB = typeof b.displayOrder === 'number' ? b.displayOrder : 0;
        if (orderA !== orderB) return orderA - orderB;
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }),
    onData,
  });
}

export interface CreateWallItemInput {
  kind: WallItemKind;
  title: string;
  subtitle: string;
  body: string;
  mediaUrl: string;
  accentTone: WallAccentTone;
  displayOrder?: number;
  photoPlacement?: WallPhotoPlacement;
}

export async function createWallItem(
  ownerId: string,
  ownerName: string,
  input: CreateWallItemInput
): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('publier sur votre mur');
  const effectiveOwnerId = currentUser.uid;
  assertValidId(effectiveOwnerId, 'ownerId');
  if (ownerId && ownerId !== effectiveOwnerId) {
    throw new Error('Vous ne pouvez publier que sur votre propre mur.');
  }

  const title = clampString(input.title, FIELD_LIMITS.wallTitle.max);
  if (codePointLength(title) < FIELD_LIMITS.wallTitle.min) {
    throw new Error('Ajoutez un titre à votre carte du mur.');
  }

  let normalizedMediaUrl = '';
  if (input.kind === 'photo') {
    normalizedMediaUrl = normalizePersistedImageUrl(input.mediaUrl ?? '');
    if (normalizedMediaUrl.length > FIELD_LIMITS.wallMediaUrl.max) {
      throw new Error('L’image dépasse la taille maximale autorisée.');
    }
    if (!isAllowedPersistedImageUrl(normalizedMediaUrl)) {
      throw new Error(
        'L’adresse de la photo est invalide. Importez une image ou collez un lien https://.'
      );
    }
  } else if (input.kind === 'music') {
    normalizedMediaUrl = normalizePersistedMusicUrl(input.mediaUrl ?? '');
    if (normalizedMediaUrl.length > FIELD_LIMITS.wallMediaUrl.max) {
      throw new Error('Le lien musical dépasse la taille maximale autorisée.');
    }
    if (!isAllowedPersistedMusicUrl(normalizedMediaUrl)) {
      throw new Error('Le lien musical est invalide ou non sécurisé.');
    }
  } else {
    normalizedMediaUrl = normalizePersistedHttpUrl(input.mediaUrl ?? '');
    if (normalizedMediaUrl.length > FIELD_LIMITS.wallMediaUrl.max) {
      throw new Error('Le lien associé dépasse la taille maximale autorisée.');
    }
    if (!isAllowedPersistedHttpUrl(normalizedMediaUrl)) {
      throw new Error('Le lien associé doit commencer par https:// ou http://.');
    }
  }

  const cleanOwnerName = clampString(ownerName, FIELD_LIMITS.displayName.max);
  const itemId = generateSafeId('wall');
  const path = `publicProfiles/${effectiveOwnerId}/wallItems/${itemId}`;
  const cleanOrder =
    typeof input.displayOrder === 'number' && Number.isFinite(input.displayOrder)
      ? Math.max(0, Math.min(10000, Math.round(input.displayOrder)))
      : 0;
  const cleanPlacement =
    input.photoPlacement && VALID_PHOTO_PLACEMENT_SET.has(input.photoPlacement)
      ? input.photoPlacement
      : 'auto';

  await ensurePublicProfileReady(currentUser);
  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(doc(db, 'publicProfiles', effectiveOwnerId, 'wallItems', itemId), {
      itemId,
      ownerId: effectiveOwnerId,
      ownerName: codePointLength(cleanOwnerName) >= 2 ? cleanOwnerName : 'Auteur',
      visibility: 'public',
      kind: input.kind,
      title,
      subtitle: clampString(input.subtitle, FIELD_LIMITS.wallSubtitle.max),
      body: clampString(input.body, FIELD_LIMITS.wallBody.max),
      mediaUrl: normalizedMediaUrl,
      accentTone: input.accentTone,
      ...(input.kind === 'photo'
        ? { displayOrder: cleanOrder, photoPlacement: cleanPlacement }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return itemId;
  });
}

export async function updateWallItemPhotoSettings(
  ownerId: string,
  itemId: string,
  patch: { displayOrder?: number; photoPlacement?: WallPhotoPlacement }
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('modifier cette photo du mur');
  assertValidId(ownerId, 'ownerId');
  assertValidId(itemId, 'itemId');
  if (currentUser.uid !== ownerId) {
    throw new Error('Vous ne pouvez modifier que les éléments de votre propre mur.');
  }
  const updateFields: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.displayOrder === 'number' && Number.isFinite(patch.displayOrder)) {
    updateFields.displayOrder = Math.max(0, Math.min(10000, Math.round(patch.displayOrder)));
  }
  if (patch.photoPlacement && VALID_PHOTO_PLACEMENT_SET.has(patch.photoPlacement)) {
    updateFields.photoPlacement = patch.photoPlacement;
  }
  if (Object.keys(updateFields).length <= 1) return;

  const path = `publicProfiles/${ownerId}/wallItems/${itemId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'publicProfiles', ownerId, 'wallItems', itemId), updateFields)
  );
}

export async function reorderWallPhotos(
  ownerId: string,
  orderedUpdates: Array<{
    itemId: string;
    displayOrder: number;
    photoPlacement?: WallPhotoPlacement;
  }>
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('réorganiser vos photos du mur');
  assertValidId(ownerId, 'ownerId');
  if (currentUser.uid !== ownerId) {
    throw new Error('Vous ne pouvez réorganiser que les photos de votre propre mur.');
  }
  if (orderedUpdates.length === 0) return;

  const path = `publicProfiles/${ownerId}/wallItems`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, async () => {
    const batch = writeBatch(db);
    for (const entry of orderedUpdates) {
      assertValidId(entry.itemId, 'itemId');
      const ref = doc(db, 'publicProfiles', ownerId, 'wallItems', entry.itemId);
      const fields: Record<string, unknown> = {
        displayOrder: Math.max(0, Math.min(10000, Math.round(entry.displayOrder))),
        updatedAt: serverTimestamp(),
      };
      if (entry.photoPlacement && VALID_PHOTO_PLACEMENT_SET.has(entry.photoPlacement)) {
        fields.photoPlacement = entry.photoPlacement;
      }
      batch.update(ref, fields);
    }
    await batch.commit();
  });
}

export async function deleteWallItem(ownerId: string, itemId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer cet élément du mur');
  assertValidId(ownerId, 'ownerId');
  assertValidId(itemId, 'itemId');
  if (currentUser.uid !== ownerId) {
    throw new Error('Vous ne pouvez supprimer que les éléments de votre propre mur.');
  }
  const path = `publicProfiles/${ownerId}/wallItems/${itemId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'publicProfiles', ownerId, 'wallItems', itemId))
  );
}

// --- Stories & Wattpad-style Serialized Novels ---

const PUBLIC_STORIES_PAGE_SIZE = 25;
const USER_STORIES_PAGE_SIZE = 30;

export function subscribeToPublicStories(
  onData: (stories: Story[], meta?: PaginationMeta) => void
): () => void {
  return subscribeWithOrderedFallback<Story>({
    path: 'stories',
    pageSize: PUBLIC_STORIES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'stories'),
        where('visibility', '==', 'public'),
        orderBy('updatedAt', 'desc'),
        limit(PUBLIC_STORIES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'stories'),
        where('visibility', '==', 'public'),
        limit(PUBLIC_STORIES_PAGE_SIZE)
      ),
    sortFallback: (list) =>
      list.sort((a, b) => toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)),
    onData,
  });
}

export async function fetchMorePublicStories(
  cursor: PaginationCursor,
  pageSize = PUBLIC_STORIES_PAGE_SIZE
): Promise<PaginatedResult<Story>> {
  if (!cursor) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<Story>({
    path: 'stories',
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'stories'),
        where('visibility', '==', 'public'),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
  });
}

export function subscribeToUserStories(
  authorId: string,
  onData: (stories: Story[], meta?: PaginationMeta) => void
): () => void {
  return subscribeWithOrderedFallback<Story>({
    path: 'stories',
    pageSize: USER_STORIES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'stories'),
        where('authorId', '==', authorId),
        orderBy('createdAt', 'desc'),
        limit(USER_STORIES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(collection(db, 'stories'), where('authorId', '==', authorId), limit(USER_STORIES_PAGE_SIZE)),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)),
    onData,
  });
}

export async function fetchMoreUserStories(
  authorId: string,
  cursor: PaginationCursor,
  pageSize = USER_STORIES_PAGE_SIZE
): Promise<PaginatedResult<Story>> {
  if (!cursor || !ID_PATTERN.test(authorId)) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<Story>({
    path: 'stories',
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'stories'),
        where('authorId', '==', authorId),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
  });
}

export interface StoryCustomSalonTarget {
  salonId: string;
  name: string;
  visibility: CustomSalonVisibility;
}

export interface StoryInput {
  title: string;
  excerpt: string;
  content: string;
  theme: StoryThemeId;
  storyScope?: StoryScope;
  customSalon?: StoryCustomSalonTarget | null;
  storyFormat?: StoryFormat;
  novelGenre?: NovelGenre;
  coverUrl?: string;
  plagiarismAttested?: boolean;
  releaseCadence?: ReleaseCadence;
  seriesStatus?: SeriesStatus;
  promptQuestion: string;
  visibility: StoryVisibility;
  isAnonymous?: boolean;
  minAge?: AgeRating;
  isMature?: boolean;
  matureReason?: string;
  adultCharterBypass?: boolean;
  preventionFlags?: AdultPreventionFlagId[];
  charterAttested?: boolean;
  themeTrackTitle?: string;
  themeTrackArtist?: string;
  themeTrackUrl?: string;
  themeTrackSource?: ThemeTrackSource;
  capsuleUnlockAt?: Date | Timestamp | null;
  riddleQuestion?: string;
  riddleHint?: string;
  riddleAnswerHash?: string;
  taggedMembers?: TaggedMember[];
}

function sanitizeTaggedMembersForStory(
  rawTags: TaggedMember[] | undefined,
  authorId: string | undefined,
  storyFormat: StoryFormat
): { ids: string[]; members: TaggedMember[] } {
  if (storyFormat === 'roman' || !Array.isArray(rawTags) || rawTags.length === 0) {
    return { ids: [], members: [] };
  }
  const seen = new Set<string>();
  const ids: string[] = [];
  const members: TaggedMember[] = [];
  for (const tag of rawTags) {
    if (!tag || typeof tag.userId !== 'string' || !ID_PATTERN.test(tag.userId)) continue;
    const uid = tag.userId.slice(0, 128);
    if (authorId && uid === authorId) continue;
    if (seen.has(uid)) continue;
    const rawName = clampString(tag.displayName ?? '', FIELD_LIMITS.displayName.max);
    const displayName =
      codePointLength(rawName) >= FIELD_LIMITS.displayName.min ? rawName : 'Membre';
    seen.add(uid);
    ids.push(uid);
    members.push({ userId: uid, displayName });
    if (ids.length >= FIELD_LIMITS.taggedMembersMax) break;
  }
  return { ids, members };
}

function sanitizeAgeRating(raw?: AgeRating): AgeRating {
  if (raw === 13 || raw === 16 || raw === 18) return raw;
  return 0;
}

function normalizePersistedHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^(https?):\/\//i, (_, scheme: string) => `${scheme.toLowerCase()}://`);
  }
  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function isAllowedPersistedHttpUrl(url: string): boolean {
  if (!url) return true;
  return url.length >= 8 && /^https?:\/\/[^\s<>"'`]+$/.test(url);
}

function normalizePersistedImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^(https?):\/\//i, (_, scheme: string) => `${scheme.toLowerCase()}://`);
  }
  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  const dataMatch = trimmed.match(
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i
  );
  if (dataMatch) {
    return `data:image/${dataMatch[1].toLowerCase()};base64,${dataMatch[2]}`;
  }
  return trimmed;
}

function isAllowedPersistedImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.length >= 8 && /^https?:\/\/[^\s<>"'`]+$/.test(url)) return true;
  if (
    url.length >= 22 &&
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url)
  ) {
    return true;
  }
  return false;
}

function normalizePersistedMusicUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^(https?):\/\//i, (_, scheme: string) => `${scheme.toLowerCase()}://`);
  }
  if (
    /^(www\.|open\.spotify\.com|youtu\.be|youtube\.com|music\.youtube\.com|soundcloud\.com|deezer\.com)/i.test(
      trimmed
    )
  ) {
    return `https://${trimmed}`;
  }
  if (/^spotify:(track|album|playlist|episode):[a-zA-Z0-9]+$/i.test(trimmed)) {
    return trimmed.replace(
      /^spotify:(track|album|playlist|episode):/i,
      (_, kind: string) => `spotify:${kind.toLowerCase()}:`
    );
  }
  return trimmed;
}

function isAllowedPersistedMusicUrl(url: string): boolean {
  if (!url) return true;
  if (url.length >= 8 && /^https?:\/\/[^\s<>"'`]+$/.test(url)) return true;
  if (url.length >= 20 && /^\/api\/music\/(audius|deezer)\/stream\/[a-zA-Z0-9_%-]+$/.test(url)) {
    return true;
  }
  if (url.length >= 20 && /^\/api\/music\/uploaded\/[a-zA-Z0-9_%-]+$/.test(url)) return true;
  if (url.length >= 15 && /^spotify:(track|album|playlist|episode):[a-zA-Z0-9]+$/.test(url)) {
    return true;
  }
  return false;
}

function assertVerifiedActiveAuthUser(actionLabel: string) {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(`Votre session Google a expiré. Reconnectez-vous pour ${actionLabel}.`);
  }
  if (currentUser.emailVerified === false) {
    throw new Error(
      `Votre adresse e-mail Google doit être vérifiée pour ${actionLabel}.`
    );
  }
  return currentUser;
}

export async function ensureFreshVerifiedAuthUser(actionLabel: string) {
  const currentUser = assertVerifiedActiveAuthUser(actionLabel);
  try {
    await currentUser.getIdToken(false);
  } catch {
    // Ignore transient token lookup error; write call will verify live state
  }
  return currentUser;
}

export async function runVerifiedMutationWithRetry<T>(
  currentUser: User,
  operationType: OperationType,
  path: string,
  mutation: () => Promise<T>
): Promise<T> {
  try {
    return await mutation();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        return await mutation();
      } catch (retryError) {
        handleFirestoreError(retryError, operationType, path);
      }
    }
    handleFirestoreError(error, operationType, path);
  }
}

async function ensurePublicProfileReady(currentUser: User): Promise<void> {
  const publicRef = doc(db, 'publicProfiles', currentUser.uid);
  try {
    const snap = await getDoc(publicRef);
    if (!snap.exists()) {
      await ensureUserProfiles(currentUser);
    }
  } catch {
    await ensureUserProfiles(currentUser);
  }
}

async function fetchAndVerifyOwnedStory(
  storyId: string,
  currentUser: User,
  actionLabel: string
): Promise<Story> {
  const storyRef = doc(db, 'stories', storyId);
  const path = `stories/${storyId}`;
  let snap;
  try {
    snap = await getDoc(storyRef);
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      try {
        await currentUser.getIdToken(true);
        snap = await getDoc(storyRef);
      } catch (retryErr) {
        if (isPermissionDeniedError(retryErr)) {
          throw new Error(
            `Ce récit appartient à un autre compte Google ou n’est pas accessible avec la session active pour ${actionLabel}.`
          );
        }
        handleFirestoreError(retryErr, OperationType.GET, path);
      }
    } else {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  if (!snap.exists()) {
    throw new Error('Ce récit n’existe plus ou a été supprimé.');
  }

  const liveStory = snap.data() as Story;
  if (liveStory.authorId !== currentUser.uid) {
    throw new Error(
      `Ce récit appartient à un autre compte Google. Reconnectez-vous avec le compte auteur pour ${actionLabel}.`
    );
  }

  return liveStory;
}

function isDeleteSentinel(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const methodName = (value as { _methodName?: unknown })._methodName;
  if (typeof methodName === 'string' && methodName.toLowerCase().includes('delete')) {
    return true;
  }
  const ctorName = (value as { constructor?: { name?: string } }).constructor?.name;
  return typeof ctorName === 'string' && ctorName.toLowerCase().includes('delete');
}

function isServerTimestampSentinel(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const methodName = (value as { _methodName?: unknown })._methodName;
  if (typeof methodName === 'string' && methodName.toLowerCase().includes('timestamp')) {
    return true;
  }
  const ctorName = (value as { constructor?: { name?: string } }).constructor?.name;
  return typeof ctorName === 'string' && ctorName.toLowerCase().includes('servertimestamp');
}

function diagnoseStoryUpdatePermissionMismatch(
  liveStory: Story,
  updatePayload: Record<string, unknown>,
  storyId: string,
  currentUser: User
): string[] {
  const hints: string[] = [];
  if (!currentUser.emailVerified) hints.push('unverified');
  if (!ID_PATTERN.test(storyId) || storyId.length > 128) hints.push('storyId_fmt');

  const oldData = liveStory as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...oldData };
  for (const [key, val] of Object.entries(updatePayload)) {
    if (isDeleteSentinel(val)) {
      delete merged[key];
    } else if (isServerTimestampSentinel(val)) {
      merged[key] = Timestamp.now();
    } else {
      merged[key] = val;
    }
  }

  if (oldData.authorId !== currentUser.uid) hints.push('author_neq');
  if (merged.authorId !== oldData.authorId) hints.push('author_changed');
  if (merged.storyId !== storyId) hints.push('storyId_neq');
  if (oldData.customSalonVisibility === 'private' && merged.visibility !== 'private') {
    hints.push('salon_priv');
  }

  const requiredKeys = [
    'storyId',
    'authorId',
    'authorName',
    'title',
    'excerpt',
    'content',
    'theme',
    'promptQuestion',
    'visibility',
    'readingMinutes',
    'resonanceCount',
    'echoCount',
    'createdAt',
    'updatedAt',
  ];
  for (const k of requiredKeys) {
    if (!(k in merged)) hints.push(`miss_${k}`);
  }
  for (const k of Object.keys(merged)) {
    if (!STORY_SCHEMA_KEYS.has(k)) hints.push(`extra_${k}`);
  }

  if (typeof merged.authorName !== 'string' || codePointLength(merged.authorName) < 2 || codePointLength(merged.authorName) > 60) {
    hints.push('bad_authorName');
  }
  if (typeof merged.title !== 'string' || codePointLength(merged.title) < 3 || codePointLength(merged.title) > 140) {
    hints.push('bad_title');
  }
  if (typeof merged.excerpt !== 'string' || codePointLength(merged.excerpt) < 10 || codePointLength(merged.excerpt) > 300) {
    hints.push('bad_excerpt');
  }
  if (typeof merged.content !== 'string' || codePointLength(merged.content) < 20 || codePointLength(merged.content) > 8000) {
    hints.push('bad_content_len');
  }
  if (merged.visibility !== 'public' && merged.visibility !== 'private') {
    hints.push('bad_visibility');
  }
  if (typeof merged.promptQuestion !== 'string' || codePointLength(merged.promptQuestion) > 240) {
    hints.push('bad_promptQ');
  }
  if (!STORY_THEMES.some((item) => item.id === merged.theme)) {
    hints.push('bad_theme');
  }
  if (typeof merged.readingMinutes !== 'number' || !Number.isInteger(merged.readingMinutes) || merged.readingMinutes < 1 || merged.readingMinutes > 60) {
    hints.push('bad_readMin');
  }
  if (!(merged.createdAt instanceof Timestamp)) {
    hints.push('bad_createdAt');
  }
  if ('storyScope' in merged && (typeof merged.storyScope !== 'string' || !VALID_STORY_SCOPES.has(merged.storyScope))) {
    hints.push('bad_scope');
  }
  if ('storyFormat' in merged && (typeof merged.storyFormat !== 'string' || !VALID_STORY_FORMATS.has(merged.storyFormat))) {
    hints.push('bad_format');
  }
  if ('novelGenre' in merged && (typeof merged.novelGenre !== 'string' || !VALID_STORY_NOVEL_GENRES.has(merged.novelGenre))) {
    hints.push('bad_genre');
  }
  if ('releaseCadence' in merged && (typeof merged.releaseCadence !== 'string' || !VALID_RELEASE_CADENCES.has(merged.releaseCadence))) {
    hints.push('bad_cadence');
  }
  if ('seriesStatus' in merged && (typeof merged.seriesStatus !== 'string' || !VALID_SERIES_STATUSES.has(merged.seriesStatus))) {
    hints.push('bad_seriesStatus');
  }
  if ('themeTrackSource' in merged && (typeof merged.themeTrackSource !== 'string' || !VALID_THEME_TRACK_SOURCES.has(merged.themeTrackSource))) {
    hints.push('bad_trackSrc');
  }
  if ('customSalonVisibility' in merged && merged.customSalonVisibility !== 'public' && merged.customSalonVisibility !== 'private') {
    hints.push('bad_salonVis');
  }
  if ('minAge' in merged && (typeof merged.minAge !== 'number' || !Number.isInteger(merged.minAge) || !VALID_STORY_MIN_AGES.has(merged.minAge))) {
    hints.push('bad_minAge');
  }
  for (const boolKey of ['isAnonymous', 'isMature', 'adultCharterBypass', 'charterAttested', 'plagiarismAttested'] as const) {
    if (boolKey in merged && typeof merged[boolKey] !== 'boolean') {
      hints.push(`bad_${boolKey}`);
    }
  }
  if (merged.adultCharterBypass === true && (merged.minAge !== 18 || merged.isMature !== true)) {
    hints.push('bad_adult18');
  }
  if ('preventionFlags' in merged) {
    if (!Array.isArray(merged.preventionFlags) || merged.preventionFlags.length > 6 || sanitizePreventionFlags(merged.preventionFlags).length !== merged.preventionFlags.length) {
      hints.push('bad_prevFlags');
    }
  }
  if ('capsuleUnlockAt' in merged && merged.capsuleUnlockAt !== null && !(merged.capsuleUnlockAt instanceof Timestamp)) {
    hints.push('bad_capsule');
  }
  for (const [strKey, maxLen] of [
    ['matureReason', 180],
    ['themeTrackTitle', 120],
    ['themeTrackArtist', 100],
    ['riddleQuestion', 180],
    ['riddleHint', 140],
  ] as const) {
    if (strKey in merged && (typeof merged[strKey] !== 'string' || codePointLength(merged[strKey]) > maxLen)) {
      hints.push(`bad_${strKey}`);
    }
  }
  if ('riddleAnswerHash' in merged) {
    const h = merged.riddleAnswerHash;
    if (typeof h !== 'string' || (h !== '' && !/^[a-f0-9]{64}$/.test(h))) {
      hints.push('bad_riddleHash');
    }
  }
  for (const idKey of ['customSalonId', 'lastChapterId', 'lastEchoId', 'lastViewId'] as const) {
    if (idKey in merged && (typeof merged[idKey] !== 'string' || merged[idKey].length === 0 || merged[idKey].length > 128 || !ID_PATTERN.test(merged[idKey]))) {
      hints.push(`bad_${idKey}`);
    }
  }
  if ('customSalonName' in merged) {
    if (
      typeof merged.customSalonName !== 'string' ||
      codePointLength(merged.customSalonName) < 3 ||
      codePointLength(merged.customSalonName) > 80
    ) {
      hints.push('bad_salonName');
    }
  }
  if ('coverUrl' in merged) {
    if (
      typeof merged.coverUrl !== 'string' ||
      merged.coverUrl.length > 160000 ||
      !isAllowedPersistedImageUrl(merged.coverUrl)
    ) {
      hints.push('bad_coverUrl');
    }
  }
  if ('themeTrackUrl' in merged) {
    if (
      typeof merged.themeTrackUrl !== 'string' ||
      merged.themeTrackUrl.length > 1000 ||
      !isAllowedPersistedMusicUrl(merged.themeTrackUrl)
    ) {
      hints.push('bad_trackUrl');
    }
  }
  if (merged.storyFormat === 'roman') {
    if (
      ('taggedMemberIds' in merged && Array.isArray(merged.taggedMemberIds) && merged.taggedMemberIds.length > 0) ||
      ('taggedMembers' in merged && Array.isArray(merged.taggedMembers) && merged.taggedMembers.length > 0)
    ) {
      hints.push('roman_tags');
    }
  }
  for (const k of ['resonanceCount', 'echoCount', 'chapterCount', 'viewCount', 'customSalonId', 'lastChapterId'] as const) {
    if (k in oldData && merged[k] !== oldData[k]) {
      hints.push(`diff_${k}`);
    }
  }

  return hints.length > 0 ? hints : ['local_ok'];
}

async function runOwnedStoryMutationWithRetry(
  storyId: string,
  currentUser: User,
  operationType: OperationType.UPDATE | OperationType.DELETE,
  mutation: () => Promise<void>,
  diagnosticContext?: { liveStory: Story; updatePayload: Record<string, unknown> }
): Promise<void> {
  const path = `stories/${storyId}`;
  const throwWithDiagnostics = (err: unknown): never => {
    if (diagnosticContext && isPermissionDeniedError(err)) {
      const ruleHints = diagnoseStoryUpdatePermissionMismatch(
        diagnosticContext.liveStory,
        diagnosticContext.updatePayload,
        storyId,
        currentUser
      );
      const errInfo = {
        error: err instanceof Error ? err.message : String(err),
        ruleHints,
        authInfo: {
          userId: auth.currentUser?.uid ?? null,
          email: auth.currentUser?.email ?? null,
          emailVerified: auth.currentUser?.emailVerified ?? null,
          isAnonymous: auth.currentUser?.isAnonymous ?? null,
          tenantId: auth.currentUser?.tenantId ?? null,
          providerInfo:
            auth.currentUser?.providerData?.map((provider) => ({
              providerId: provider.providerId,
              email: provider.email,
            })) ?? [],
        },
        operationType,
        path,
      };
      console.error('Firestore Error: ', JSON.stringify(errInfo));
      throw new Error(JSON.stringify(errInfo));
    }
    handleFirestoreError(err, operationType, path);
  };

  try {
    await mutation();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        await mutation();
        return;
      } catch (retryError) {
        throwWithDiagnostics(retryError);
      }
    }
    throwWithDiagnostics(error);
  }
}

async function verifyOwnedStoriesForBatch(
  storyIds: string[],
  currentUser: User,
  actionLabel: string
): Promise<Story[]> {
  const results = await Promise.all(
    storyIds.map(async (storyId) => {
      try {
        return await fetchAndVerifyOwnedStory(storyId, currentUser, actionLabel);
      } catch {
        return null;
      }
    })
  );
  const owned = results.filter((item): item is Story => item !== null);
  if (owned.length === 0 && storyIds.length > 0) {
    throw new Error(
      `Ces récits appartiennent à un autre compte Google ou ne sont plus disponibles pour ${actionLabel}.`
    );
  }
  return owned;
}

function buildValidatedStoryFields(
  input: StoryInput,
  authorName: string,
  authorId?: string,
  options?: { isCreate?: boolean }
) {
  const isCreate = Boolean(options?.isCreate);
  const isAnonymous = Boolean(input.isAnonymous);
  const cleanAuthorName = clampString(authorName, FIELD_LIMITS.displayName.max);
  if (!isAnonymous && codePointLength(cleanAuthorName) < FIELD_LIMITS.displayName.min) {
    throw new Error('Votre nom d’auteur doit contenir au moins 2 caractères.');
  }

  const title = clampString(input.title, FIELD_LIMITS.title.max);
  if (codePointLength(title) < FIELD_LIMITS.title.min) {
    throw new Error('Le titre doit contenir au moins 3 caractères.');
  }

  const allowAdultBypass = Boolean(input.adultCharterBypass);

  const titleHygiene = checkLocalContentHygiene(title, {
    label: 'Le titre',
    minWords: 1,
    strictSentenceQuality: false,
    allowAdultBypass,
  });
  if (!titleHygiene.ok) {
    throw new Error(titleHygiene.reason);
  }

  if (!STORY_THEMES.some((item) => item.id === input.theme)) {
    throw new Error('Le salon thématique sélectionné est invalide.');
  }

  const storyFormat: StoryFormat = input.storyFormat === 'roman' ? 'roman' : 'confession';

  const content = clampString(input.content, FIELD_LIMITS.content.max);
  if (storyFormat === 'roman') {
    const lengthEval = evaluateNovelChapterLength(content);
    if (!lengthEval.ok) {
      throw new Error(lengthEval.message);
    }
  } else {
    const lengthEval = evaluateConfessionLength(content);
    if (!lengthEval.ok) {
      throw new Error(lengthEval.message);
    }
  }

  const contentHygiene = checkLocalContentHygiene(content, {
    label: storyFormat === 'roman' ? 'Ce chapitre' : 'Votre confession',
    minWords: storyFormat === 'roman' ? 200 : 12,
    strictSentenceQuality: true,
    allowAdultBypass,
  });
  if (!contentHygiene.ok) {
    throw new Error(contentHygiene.reason);
  }

  if (input.charterAttested === false && !allowAdultBypass) {
    throw new Error(
      'Veuillez confirmer le respect de la charte anti-haine et de bienveillance de Lisière.'
    );
  }

  let excerpt = clampString(input.excerpt, FIELD_LIMITS.excerpt.max);
  if (codePointLength(excerpt) < FIELD_LIMITS.excerpt.min || excerpt.length < FIELD_LIMITS.excerpt.min) {
    excerpt = clampString(content.replace(/\s+/g, ' '), 180);
    if (codePointLength(excerpt) < FIELD_LIMITS.excerpt.min || excerpt.length < FIELD_LIMITS.excerpt.min) {
      excerpt = clampString(`${excerpt}...`, FIELD_LIMITS.excerpt.max);
    }
  }

  const allowedCadences: readonly ReleaseCadence[] = ['unique', 'hebdomadaire', 'bihebdomadaire', 'libre'];
  const requestedCadence = input.releaseCadence ?? 'hebdomadaire';
  const releaseCadence: ReleaseCadence =
    storyFormat === 'confession'
      ? 'unique'
      : allowedCadences.includes(requestedCadence)
        ? requestedCadence
        : 'hebdomadaire';

  const allowedStatuses: readonly SeriesStatus[] = ['complet', 'en-cours', 'termine'];
  const requestedStatus = input.seriesStatus ?? 'en-cours';
  const seriesStatus: SeriesStatus =
    storyFormat === 'confession'
      ? 'complet'
      : allowedStatuses.includes(requestedStatus)
        ? requestedStatus
        : 'en-cours';

  const promptQuestion = clampString(input.promptQuestion ?? '', FIELD_LIMITS.promptQuestion.max);
  const readingMinutes = estimateReadingMinutes(content);
  const baseVisibility: StoryVisibility = input.visibility === 'private' ? 'private' : 'public';
  const effectiveVisibility: StoryVisibility =
    input.customSalon?.visibility === 'private' ? 'private' : baseVisibility;
  const storyScope: StoryScope = input.customSalon
    ? 'salon'
    : input.storyScope === 'pelemele'
      ? 'pelemele'
      : 'salon';

  const minAge: AgeRating = allowAdultBypass ? 18 : sanitizeAgeRating(input.minAge);
  const isMature = Boolean(allowAdultBypass || input.isMature || minAge >= 16);
  const matureReason = clampString(input.matureReason ?? '', FIELD_LIMITS.matureReason.max);
  const cleanPreventionFlags = sanitizePreventionFlags(input.preventionFlags);
  if (allowAdultBypass && cleanPreventionFlags.length === 0) {
    cleanPreventionFlags.push('contenu_explicite');
  }

  const result: Record<string, unknown> = {
    authorName: isAnonymous ? 'Auteur anonyme' : cleanAuthorName,
    isAnonymous,
    title,
    excerpt,
    content,
    theme: input.theme,
    storyScope,
    storyFormat,
    releaseCadence,
    seriesStatus,
    promptQuestion,
    visibility: effectiveVisibility,
    minAge,
    isMature,
    charterAttested: true,
    readingMinutes,
  };

  if (!isCreate || allowAdultBypass) {
    result.adultCharterBypass = allowAdultBypass;
  }
  if (cleanPreventionFlags.length > 0) {
    result.preventionFlags = cleanPreventionFlags;
  } else if (!isCreate) {
    result.preventionFlags = deleteField();
  }

  if (matureReason !== '') {
    result.matureReason = matureReason;
  } else if (!isCreate) {
    result.matureReason = deleteField();
  }

  if (storyFormat === 'roman') {
    if (!isStrictNovelGenre(input.novelGenre)) {
      throw new Error(
        'Veuillez sélectionner obligatoirement un type de roman précis (Drame, Romance, Contemporain, Historique, Fantastique, Polar, Poème ou Essai).'
      );
    }
    result.novelGenre = input.novelGenre;
    const normalizedCoverUrl = normalizePersistedImageUrl(input.coverUrl ?? '');
    if (normalizedCoverUrl.length > FIELD_LIMITS.coverUrl.max) {
      throw new Error(
        'L’image ou l’adresse de la couverture dépasse la taille maximale autorisée.'
      );
    }
    if (!isAllowedPersistedImageUrl(normalizedCoverUrl)) {
      throw new Error(
        'L’adresse de la couverture est invalide. Collez un lien commençant par https:// (sans espaces) ou importez une image depuis votre appareil.'
      );
    }
    if (!isCreate) {
      // Sur une mise à jour, un champ vide doit supprimer la valeur précédente
      // plutôt qu'écrire une chaîne vide : le document fusionné reste ainsi
      // plus léger pour l'évaluation des règles Firestore.
      result.coverUrl = normalizedCoverUrl !== '' ? normalizedCoverUrl : deleteField();
    } else if (normalizedCoverUrl !== '') {
      result.coverUrl = normalizedCoverUrl;
    }
    if (input.plagiarismAttested !== undefined) {
      result.plagiarismAttested = Boolean(input.plagiarismAttested);
    }
  } else if (!isCreate && input.coverUrl !== undefined) {
    result.coverUrl = deleteField();
  }

  if (
    input.themeTrackUrl !== undefined ||
    input.themeTrackTitle !== undefined ||
    input.themeTrackArtist !== undefined
  ) {
    const normalizedTrackUrl = normalizePersistedMusicUrl(input.themeTrackUrl ?? '');
    if (normalizedTrackUrl.length > FIELD_LIMITS.themeTrackUrl.max) {
      throw new Error('Le lien audio du thème musical dépasse 1 000 caractères.');
    }
    if (!isAllowedPersistedMusicUrl(normalizedTrackUrl)) {
      throw new Error('Le lien audio du thème musical est invalide ou non sécurisé.');
    }
    const cleanTrackTitle = clampString(
      input.themeTrackTitle ?? '',
      FIELD_LIMITS.themeTrackTitle.max
    );
    const cleanTrackArtist = clampString(
      input.themeTrackArtist ?? '',
      FIELD_LIMITS.themeTrackArtist.max
    );
    if (normalizedTrackUrl !== '') {
      result.themeTrackUrl = normalizedTrackUrl;
      result.themeTrackTitle = cleanTrackTitle || 'Son à thème';
      result.themeTrackArtist = cleanTrackArtist;
      result.themeTrackSource = input.themeTrackSource === 'device' ? 'device' : 'online';
    } else if (!isCreate) {
      result.themeTrackUrl = deleteField();
      result.themeTrackTitle = deleteField();
      result.themeTrackArtist = deleteField();
      result.themeTrackSource = deleteField();
    }
  }

  if (input.capsuleUnlockAt !== undefined) {
    if (input.capsuleUnlockAt === null) {
      if (!isCreate) {
        result.capsuleUnlockAt = deleteField();
      }
    } else if (input.capsuleUnlockAt instanceof Timestamp) {
      result.capsuleUnlockAt = input.capsuleUnlockAt;
    } else if (
      input.capsuleUnlockAt instanceof Date &&
      !Number.isNaN(input.capsuleUnlockAt.getTime())
    ) {
      result.capsuleUnlockAt = Timestamp.fromDate(input.capsuleUnlockAt);
    }
  }

  if (
    input.riddleQuestion !== undefined ||
    input.riddleHint !== undefined ||
    input.riddleAnswerHash !== undefined
  ) {
    const cleanQuestion = clampString(
      input.riddleQuestion ?? '',
      FIELD_LIMITS.riddleQuestion.max
    );
    const cleanHint = clampString(input.riddleHint ?? '', FIELD_LIMITS.riddleHint.max);
    const cleanHash = (input.riddleAnswerHash ?? '').trim().toLowerCase();

    if (cleanHash) {
      if (!/^[a-f0-9]{64}$/.test(cleanHash)) {
        throw new Error('Empreinte d’énigme invalide.');
      }
      if (codePointLength(cleanQuestion) < FIELD_LIMITS.riddleQuestion.min) {
        throw new Error(
          `La question de l’énigme doit contenir au moins ${FIELD_LIMITS.riddleQuestion.min} caractères.`
        );
      }
      result.riddleQuestion = cleanQuestion;
      result.riddleHint = cleanHint;
      result.riddleAnswerHash = cleanHash;
    } else if (cleanQuestion.length > 0) {
      throw new Error('Veuillez saisir une réponse secrète pour verrouiller votre énigme.');
    } else if (!isCreate) {
      result.riddleQuestion = deleteField();
      result.riddleHint = deleteField();
      result.riddleAnswerHash = deleteField();
    }
  }

  if (input.taggedMembers !== undefined || storyFormat === 'roman') {
    const sanitizedTags = sanitizeTaggedMembersForStory(input.taggedMembers, authorId, storyFormat);
    if (sanitizedTags.ids.length > 0) {
      result.taggedMemberIds = sanitizedTags.ids;
      result.taggedMembers = sanitizedTags.members;
    } else if (!isCreate) {
      result.taggedMemberIds = deleteField();
      result.taggedMembers = deleteField();
    }
  }

  return result;
}

export async function createStory(
  authorId: string,
  authorName: string,
  input: StoryInput
): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('publier ce texte');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(effectiveAuthorId, 'authorId');
  const storyId = generateSafeId('story');
  const fields = buildValidatedStoryFields(input, authorName, effectiveAuthorId, {
    isCreate: true,
  });
  const path = `stories/${storyId}`;

  const docData: Record<string, unknown> = {
    storyId,
    authorId: effectiveAuthorId,
    ...fields,
    chapterCount: 1,
    resonanceCount: 0,
    echoCount: 0,
    viewCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.customSalon) {
    assertValidId(input.customSalon.salonId, 'customSalonId');
    let liveSalon: CustomSalon | null = null;
    try {
      const salonSnap = await getDoc(doc(db, 'customSalons', input.customSalon.salonId));
      if (!salonSnap.exists()) {
        throw new Error('Ce salon personnalisé n’existe plus ou vous n’y avez plus accès.');
      }
      liveSalon = salonSnap.data() as CustomSalon;
    } catch (err) {
      if (err instanceof Error && err.message.includes('salon personnalisé')) {
        throw err;
      }
      throw new Error('Impossible de vérifier ce salon personnalisé privé avant la publication.');
    }

    if (liveSalon.visibility === 'private') {
      docData.visibility = 'private';
      if (liveSalon.ownerId !== effectiveAuthorId) {
        try {
          const memberSnap = await getDoc(
            doc(db, 'customSalons', input.customSalon.salonId, 'members', effectiveAuthorId)
          );
          const memberData = memberSnap.exists() ? (memberSnap.data() as SalonMember) : null;
          if (!memberData || memberData.status !== 'approved') {
            throw new Error(
              'Vous devez être membre approuvé de ce salon privé pour y publier un récit.'
            );
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('membre approuvé')) {
            throw err;
          }
          throw new Error(
            'Vous devez être membre approuvé de ce salon privé pour y publier un récit.'
          );
        }
      }
    }

    docData.customSalonId = input.customSalon.salonId;
    docData.customSalonName = liveSalon.name;
    docData.customSalonVisibility = liveSalon.visibility;
  }

  try {
    await setDoc(doc(db, 'stories', storyId), docData);
    return storyId;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        await setDoc(doc(db, 'stories', storyId), docData);
        return storyId;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.CREATE, path);
      }
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

const STORY_SCHEMA_KEYS = new Set<string>([
  'storyId',
  'authorId',
  'authorName',
  'title',
  'excerpt',
  'content',
  'theme',
  'customSalonId',
  'customSalonName',
  'customSalonVisibility',
  'storyScope',
  'storyFormat',
  'novelGenre',
  'coverUrl',
  'plagiarismAttested',
  'releaseCadence',
  'seriesStatus',
  'chapterCount',
  'lastChapterId',
  'promptQuestion',
  'visibility',
  'isAnonymous',
  'minAge',
  'isMature',
  'matureReason',
  'adultCharterBypass',
  'preventionFlags',
  'charterAttested',
  'themeTrackTitle',
  'themeTrackArtist',
  'themeTrackUrl',
  'themeTrackSource',
  'capsuleUnlockAt',
  'riddleQuestion',
  'riddleHint',
  'riddleAnswerHash',
  'readingMinutes',
  'resonanceCount',
  'echoCount',
  'lastEchoId',
  'viewCount',
  'lastViewId',
  'taggedMemberIds',
  'taggedMembers',
  'createdAt',
  'updatedAt',
]);

const VALID_STORY_NOVEL_GENRES = new Set<string>([
  'poeme',
  'drame',
  'romance',
  'historique',
  'fantastique',
  'polar',
  'contemporain',
  'essai',
  'autre',
]);

const VALID_STORY_SCOPES = new Set<string>(['salon', 'pelemele']);
const VALID_STORY_FORMATS = new Set<string>(['confession', 'roman']);
const VALID_RELEASE_CADENCES = new Set<string>(['unique', 'hebdomadaire', 'bihebdomadaire', 'libre']);
const VALID_SERIES_STATUSES = new Set<string>(['complet', 'en-cours', 'termine']);
const VALID_THEME_TRACK_SOURCES = new Set<string>(['online', 'device']);
const VALID_STORY_MIN_AGES = new Set<number>([0, 13, 16, 18]);

function buildStoryLegacyCleanupPatch(
  liveStory: Story,
  storyId: string,
  nextFields?: Record<string, unknown>
): Record<string, unknown> {
  const raw = liveStory as unknown as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  const shouldInspectExistingField = (key: string): boolean =>
    key in raw && (!nextFields || nextFields[key] === undefined);

  for (const key of Object.keys(raw)) {
    if (!STORY_SCHEMA_KEYS.has(key)) {
      patch[key] = deleteField();
    }
  }

  const hasValidSalonId =
    typeof raw.customSalonId === 'string' &&
    raw.customSalonId.length > 0 &&
    raw.customSalonId.length <= 128 &&
    ID_PATTERN.test(raw.customSalonId);

  if (!hasValidSalonId) {
    if ('customSalonId' in raw) patch.customSalonId = deleteField();
    if ('customSalonName' in raw) patch.customSalonName = deleteField();
    if ('customSalonVisibility' in raw) patch.customSalonVisibility = deleteField();
  } else {
    if ('customSalonName' in raw) {
      const salonName = typeof raw.customSalonName === 'string' ? raw.customSalonName : '';
      if (
        codePointLength(salonName.trim()) < 3 ||
        codePointLength(salonName) < 3 ||
        codePointLength(salonName) > 80
      ) {
        patch.customSalonName = deleteField();
      }
    }
    if (
      'customSalonVisibility' in raw &&
      raw.customSalonVisibility !== 'public' &&
      raw.customSalonVisibility !== 'private'
    ) {
      patch.customSalonVisibility = deleteField();
    }
  }

  for (const idKey of ['lastViewId', 'lastEchoId', 'lastChapterId'] as const) {
    if (idKey in raw) {
      const val = raw[idKey];
      if (
        typeof val !== 'string' ||
        val.length === 0 ||
        val.length > 128 ||
        !ID_PATTERN.test(val)
      ) {
        patch[idKey] = deleteField();
      }
    }
  }

  if ('viewCount' in raw) {
    if (typeof raw.viewCount !== 'number' || !Number.isInteger(raw.viewCount) || raw.viewCount < 0) {
      patch.viewCount = deleteField();
    }
  }

  if ('chapterCount' in raw) {
    if (
      typeof raw.chapterCount !== 'number' ||
      !Number.isInteger(raw.chapterCount) ||
      raw.chapterCount < 0 ||
      raw.chapterCount > 500
    ) {
      patch.chapterCount = deleteField();
    }
  }

  if (shouldInspectExistingField('storyScope')) {
    if (typeof raw.storyScope !== 'string' || !VALID_STORY_SCOPES.has(raw.storyScope)) {
      patch.storyScope = deleteField();
    }
  }

  if (shouldInspectExistingField('storyFormat')) {
    if (typeof raw.storyFormat !== 'string' || !VALID_STORY_FORMATS.has(raw.storyFormat)) {
      patch.storyFormat = deleteField();
    }
  }

  if (shouldInspectExistingField('novelGenre')) {
    if (typeof raw.novelGenre !== 'string' || !VALID_STORY_NOVEL_GENRES.has(raw.novelGenre)) {
      patch.novelGenre = deleteField();
    }
  }

  if (shouldInspectExistingField('releaseCadence')) {
    if (
      typeof raw.releaseCadence !== 'string' ||
      !VALID_RELEASE_CADENCES.has(raw.releaseCadence)
    ) {
      patch.releaseCadence = deleteField();
    }
  }

  if (shouldInspectExistingField('seriesStatus')) {
    if (typeof raw.seriesStatus !== 'string' || !VALID_SERIES_STATUSES.has(raw.seriesStatus)) {
      patch.seriesStatus = deleteField();
    }
  }

  if (shouldInspectExistingField('themeTrackSource')) {
    if (
      typeof raw.themeTrackSource !== 'string' ||
      !VALID_THEME_TRACK_SOURCES.has(raw.themeTrackSource)
    ) {
      patch.themeTrackSource = deleteField();
    }
  }

  for (const boolKey of [
    'isAnonymous',
    'isMature',
    'adultCharterBypass',
    'charterAttested',
    'plagiarismAttested',
  ] as const) {
    if (shouldInspectExistingField(boolKey) && typeof raw[boolKey] !== 'boolean') {
      patch[boolKey] = deleteField();
    }
  }

  if (shouldInspectExistingField('minAge')) {
    if (
      typeof raw.minAge !== 'number' ||
      !Number.isInteger(raw.minAge) ||
      !VALID_STORY_MIN_AGES.has(raw.minAge)
    ) {
      patch.minAge = deleteField();
    }
  }

  if (shouldInspectExistingField('preventionFlags')) {
    if (!Array.isArray(raw.preventionFlags)) {
      patch.preventionFlags = deleteField();
    } else {
      const sanitizedFlags = sanitizePreventionFlags(raw.preventionFlags);
      if (
        raw.preventionFlags.length > 6 ||
        sanitizedFlags.length !== raw.preventionFlags.length
      ) {
        patch.preventionFlags = deleteField();
      }
    }
  }

  if (shouldInspectExistingField('capsuleUnlockAt')) {
    if (raw.capsuleUnlockAt !== null && !(raw.capsuleUnlockAt instanceof Timestamp)) {
      patch.capsuleUnlockAt = deleteField();
    }
  }

  for (const [strKey, maxLen] of [
    ['matureReason', FIELD_LIMITS.matureReason.max],
    ['themeTrackTitle', FIELD_LIMITS.themeTrackTitle.max],
    ['themeTrackArtist', FIELD_LIMITS.themeTrackArtist.max],
    ['riddleQuestion', FIELD_LIMITS.riddleQuestion.max],
    ['riddleHint', FIELD_LIMITS.riddleHint.max],
  ] as const) {
    if (shouldInspectExistingField(strKey)) {
      const val = raw[strKey];
      if (typeof val !== 'string' || val.length > maxLen) {
        patch[strKey] = deleteField();
      }
    }
  }

  if (shouldInspectExistingField('riddleAnswerHash')) {
    const val = raw.riddleAnswerHash;
    if (typeof val !== 'string' || (val !== '' && !/^[a-f0-9]{64}$/.test(val))) {
      patch.riddleAnswerHash = deleteField();
    }
  }

  if (shouldInspectExistingField('coverUrl')) {
    if (typeof raw.coverUrl !== 'string') {
      patch.coverUrl = deleteField();
    } else if (raw.coverUrl.length > 0) {
      const normalizedCover = normalizePersistedImageUrl(raw.coverUrl);
      if (
        normalizedCover.length > FIELD_LIMITS.coverUrl.max ||
        !isAllowedPersistedImageUrl(normalizedCover)
      ) {
        patch.coverUrl = deleteField();
      }
    }
  }

  if (shouldInspectExistingField('themeTrackUrl')) {
    if (typeof raw.themeTrackUrl !== 'string') {
      patch.themeTrackUrl = deleteField();
    } else if (raw.themeTrackUrl.length > 0) {
      const normalizedTrack = normalizePersistedMusicUrl(raw.themeTrackUrl);
      if (
        normalizedTrack.length > FIELD_LIMITS.themeTrackUrl.max ||
        !isAllowedPersistedMusicUrl(normalizedTrack)
      ) {
        patch.themeTrackUrl = deleteField();
      }
    }
  }

  if (!nextFields || (nextFields.taggedMemberIds === undefined && nextFields.taggedMembers === undefined)) {
    const hasTagIds = 'taggedMemberIds' in raw;
    const hasTagObjs = 'taggedMembers' in raw;
    if (raw.storyFormat === 'roman') {
      if (hasTagIds) patch.taggedMemberIds = deleteField();
      if (hasTagObjs) patch.taggedMembers = deleteField();
    } else if (hasTagIds || hasTagObjs) {
      const validIds =
        Array.isArray(raw.taggedMemberIds) &&
        raw.taggedMemberIds.length <= FIELD_LIMITS.taggedMembersMax &&
        raw.taggedMemberIds.every(
          (id) => typeof id === 'string' && id.length > 0 && id.length <= 128 && ID_PATTERN.test(id)
        );
      const validObjs =
        Array.isArray(raw.taggedMembers) &&
        raw.taggedMembers.length <= FIELD_LIMITS.taggedMembersMax &&
        raw.taggedMembers.every((item) => {
          if (!item || typeof item !== 'object') return false;
          const keys = Object.keys(item as Record<string, unknown>);
          if (keys.length !== 2 || !keys.includes('userId') || !keys.includes('displayName')) {
            return false;
          }
          const rec = item as { userId?: unknown; displayName?: unknown };
          return (
            typeof rec.userId === 'string' &&
            rec.userId.length > 0 &&
            rec.userId.length <= 128 &&
            ID_PATTERN.test(rec.userId) &&
            typeof rec.displayName === 'string' &&
            rec.displayName.length >= 2 &&
            rec.displayName.length <= 60
          );
        });
      const matchingLength =
        !hasTagIds ||
        !hasTagObjs ||
        (Array.isArray(raw.taggedMemberIds) &&
          Array.isArray(raw.taggedMembers) &&
          raw.taggedMemberIds.length === raw.taggedMembers.length);

      if ((hasTagIds && !validIds) || (hasTagObjs && !validObjs) || !matchingLength) {
        if (hasTagIds) patch.taggedMemberIds = deleteField();
        if (hasTagObjs) patch.taggedMembers = deleteField();
      }
    }
  }

  if (typeof raw.storyId !== 'string' || raw.storyId !== storyId) {
    patch.storyId = storyId;
  }

  if (!(raw.createdAt instanceof Timestamp)) {
    patch.createdAt = serverTimestamp();
  }

  if (
    typeof raw.resonanceCount !== 'number' ||
    !Number.isInteger(raw.resonanceCount) ||
    raw.resonanceCount < 0
  ) {
    patch.resonanceCount = 0;
  }

  if (
    typeof raw.echoCount !== 'number' ||
    !Number.isInteger(raw.echoCount) ||
    raw.echoCount < 0
  ) {
    patch.echoCount = 0;
  }

  return patch;
}

export async function updateStory(
  storyId: string,
  authorName: string,
  input: StoryInput
): Promise<void> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser('modifier ce texte');
  const liveStory = await fetchAndVerifyOwnedStory(storyId, currentUser, 'modifier ce texte');
  const fields = buildValidatedStoryFields(input, authorName, currentUser.uid, {
    isCreate: false,
  });
  if (liveStory.customSalonVisibility === 'private') {
    fields.visibility = 'private';
  }
  const cleanupPatch = buildStoryLegacyCleanupPatch(liveStory, storyId, fields);
  const updatePayload = {
    ...cleanupPatch,
    ...fields,
    updatedAt: serverTimestamp(),
  };

  await runOwnedStoryMutationWithRetry(
    storyId,
    currentUser,
    OperationType.UPDATE,
    () => updateDoc(doc(db, 'stories', storyId), updatePayload),
    { liveStory, updatePayload }
  );
}

function buildLegacyStoryRepairPatch(liveStory: Story, storyId?: string): Record<string, unknown> {
  const patch: Record<string, unknown> = buildStoryLegacyCleanupPatch(
    liveStory,
    storyId || liveStory.storyId
  );

  const rawAuthorName = typeof liveStory.authorName === 'string' ? liveStory.authorName : '';
  const clampedAuthorName = clampString(rawAuthorName, FIELD_LIMITS.displayName.max);
  if (
    codePointLength(rawAuthorName) < FIELD_LIMITS.displayName.min ||
    codePointLength(rawAuthorName) > FIELD_LIMITS.displayName.max ||
    rawAuthorName.length > FIELD_LIMITS.displayName.max
  ) {
    patch.authorName = liveStory.isAnonymous
      ? 'Auteur anonyme'
      : codePointLength(clampedAuthorName) >= FIELD_LIMITS.displayName.min
        ? clampedAuthorName
        : 'Auteur';
  }

  const rawExcerpt = typeof liveStory.excerpt === 'string' ? liveStory.excerpt : '';
  const currentExcerpt = rawExcerpt.trim();
  if (
    rawExcerpt.length < FIELD_LIMITS.excerpt.min ||
    rawExcerpt.length > FIELD_LIMITS.excerpt.max ||
    codePointLength(currentExcerpt) < FIELD_LIMITS.excerpt.min ||
    codePointLength(currentExcerpt) > FIELD_LIMITS.excerpt.max
  ) {
    const rawFallback = clampString(
      (liveStory.content || liveStory.title || 'Récit partagé sur Lisière.').replace(/\s+/g, ' '),
      180
    );
    let repaired = rawFallback;
    if (
      codePointLength(repaired) < FIELD_LIMITS.excerpt.min ||
      repaired.length < FIELD_LIMITS.excerpt.min
    ) {
      repaired = `${repaired} — Lisière`.slice(0, FIELD_LIMITS.excerpt.max);
    }
    patch.excerpt = repaired;
  }

  if (
    typeof liveStory.promptQuestion !== 'string' ||
    liveStory.promptQuestion.length > FIELD_LIMITS.promptQuestion.max
  ) {
    patch.promptQuestion =
      typeof liveStory.promptQuestion === 'string'
        ? clampString(liveStory.promptQuestion, FIELD_LIMITS.promptQuestion.max)
        : '';
  }

  if (
    typeof liveStory.readingMinutes !== 'number' ||
    !Number.isInteger(liveStory.readingMinutes) ||
    liveStory.readingMinutes < 1 ||
    liveStory.readingMinutes > 60
  ) {
    patch.readingMinutes = Math.max(
      1,
      Math.min(60, estimateReadingMinutes(liveStory.content || ''))
    );
  }

  if (liveStory.adultCharterBypass && (liveStory.minAge !== 18 || liveStory.isMature !== true)) {
    patch.minAge = 18;
    patch.isMature = true;
  }

  if (
    patch.coverUrl === undefined &&
    typeof liveStory.coverUrl === 'string' &&
    liveStory.coverUrl.length > 0
  ) {
    const normalizedCover = normalizePersistedImageUrl(liveStory.coverUrl);
    if (
      normalizedCover !== liveStory.coverUrl &&
      normalizedCover.length <= FIELD_LIMITS.coverUrl.max &&
      isAllowedPersistedImageUrl(normalizedCover)
    ) {
      patch.coverUrl = normalizedCover;
    }
  }

  if (
    patch.themeTrackUrl === undefined &&
    typeof liveStory.themeTrackUrl === 'string' &&
    liveStory.themeTrackUrl.length > 0
  ) {
    const normalizedTrack = normalizePersistedMusicUrl(liveStory.themeTrackUrl);
    if (
      normalizedTrack !== liveStory.themeTrackUrl &&
      normalizedTrack.length <= FIELD_LIMITS.themeTrackUrl.max &&
      isAllowedPersistedMusicUrl(normalizedTrack)
    ) {
      patch.themeTrackUrl = normalizedTrack;
    }
  }

  return patch;
}

export async function updateStoryVisibility(
  storyId: string,
  visibility: StoryVisibility
): Promise<void> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser('modifier la visibilité de ce récit');
  const liveStory = await fetchAndVerifyOwnedStory(
    storyId,
    currentUser,
    'modifier la visibilité de ce récit'
  );
  if (liveStory.customSalonVisibility === 'private' && visibility !== 'private') {
    throw new Error(
      'Un récit publié dans un salon privé ne peut pas être rendu public.'
    );
  }
  if (liveStory.visibility === visibility) {
    return;
  }

  if (visibility === 'public') {
    if (!STORY_THEMES.some((item) => item.id === liveStory.theme)) {
      throw new Error(
        'Veuillez ouvrir « Modifier » sur ce récit pour sélectionner un salon thématique valide avant de le publier.'
      );
    }
    if (
      typeof liveStory.title !== 'string' ||
      codePointLength(liveStory.title.trim()) < FIELD_LIMITS.title.min ||
      liveStory.title.length > FIELD_LIMITS.title.max
    ) {
      throw new Error(
        'Veuillez ouvrir « Modifier » sur ce récit pour ajuster son titre avant de le publier.'
      );
    }
    if (liveStory.storyFormat === 'roman') {
      const novelEval = evaluateNovelChapterLength(liveStory.content || '');
      if (!novelEval.ok) {
        throw new Error(novelEval.message);
      }
    } else {
      const confessionEval = evaluateConfessionLength(liveStory.content || '');
      if (!confessionEval.ok) {
        throw new Error(confessionEval.message);
      }
    }
    if (
      liveStory.charterAttested === false &&
      codePointLength(liveStory.content || '') > FIELD_LIMITS.content.max
    ) {
      throw new Error(
        'Veuillez ouvrir « Modifier » sur ce roman pour confirmer la charte avant de le publier.'
      );
    }
  }

  const repairPatch = buildLegacyStoryRepairPatch(liveStory, storyId);
  const updatePayload = {
    ...repairPatch,
    visibility,
    updatedAt: serverTimestamp(),
  };
  await runOwnedStoryMutationWithRetry(
    storyId,
    currentUser,
    OperationType.UPDATE,
    () => updateDoc(doc(db, 'stories', storyId), updatePayload),
    { liveStory, updatePayload }
  );
}

export async function privatizeStoriesBatch(storyIds: string[]): Promise<number> {
  const uniqueIds = Array.from(new Set(storyIds)).filter((id) => ID_PATTERN.test(id));
  if (uniqueIds.length === 0) return 0;

  const currentUser = await ensureFreshVerifiedAuthUser(
    'passer ces récits en brouillon privé'
  );
  const ownedStories = await verifyOwnedStoriesForBatch(
    uniqueIds,
    currentUser,
    'passer ces récits en brouillon privé'
  );
  const storiesToPrivatize = ownedStories.filter((s) => s.visibility !== 'private');
  if (storiesToPrivatize.length === 0) return 0;
  const idsToPrivatize = storiesToPrivatize.map((s) => s.storyId);

  const CHUNK_SIZE = 400;
  const commitAllChunks = async () => {
    for (let i = 0; i < storiesToPrivatize.length; i += CHUNK_SIZE) {
      const slice = storiesToPrivatize.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const storyItem of slice) {
        const repairPatch = buildLegacyStoryRepairPatch(storyItem, storyItem.storyId);
        batch.update(doc(db, 'stories', storyItem.storyId), {
          ...repairPatch,
          visibility: 'private',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  };

  try {
    await commitAllChunks();
    return idsToPrivatize.length;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        await commitAllChunks();
        return idsToPrivatize.length;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, `stories/${idsToPrivatize[0]}`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `stories/${idsToPrivatize[0]}`);
  }
}

export async function claimAnonymousStory(
  storyId: string,
  authorName: string
): Promise<string> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser('revendiquer cet écrit');
  const cleanName = clampString(authorName, FIELD_LIMITS.displayName.max);
  if (codePointLength(cleanName) < FIELD_LIMITS.displayName.min) {
    throw new Error('Votre nom d’auteur doit contenir au moins 2 caractères pour revendiquer cet écrit.');
  }
  const liveStory = await fetchAndVerifyOwnedStory(storyId, currentUser, 'revendiquer cet écrit');
  if (liveStory.isAnonymous === false && liveStory.authorName === cleanName) {
    return cleanName;
  }

  const repairPatch = buildLegacyStoryRepairPatch(liveStory, storyId);
  await runOwnedStoryMutationWithRetry(storyId, currentUser, OperationType.UPDATE, () =>
    updateDoc(doc(db, 'stories', storyId), {
      ...repairPatch,
      isAnonymous: false,
      authorName: cleanName,
      updatedAt: serverTimestamp(),
    })
  );
  return cleanName;
}

export async function setStoryAnonymity(
  storyId: string,
  isAnonymous: boolean,
  realAuthorName: string
): Promise<string> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser('modifier la signature de ce récit');
  const cleanName = clampString(realAuthorName, FIELD_LIMITS.displayName.max);
  if (!isAnonymous && codePointLength(cleanName) < FIELD_LIMITS.displayName.min) {
    throw new Error(
      'Votre nom d’auteur doit contenir au moins 2 caractères pour afficher votre identité réelle.'
    );
  }
  const nextAuthorName = isAnonymous ? 'Auteur anonyme' : cleanName;
  const liveStory = await fetchAndVerifyOwnedStory(
    storyId,
    currentUser,
    'modifier la signature de ce récit'
  );
  if (Boolean(liveStory.isAnonymous) === isAnonymous && liveStory.authorName === nextAuthorName) {
    return nextAuthorName;
  }

  const repairPatch = buildLegacyStoryRepairPatch(liveStory, storyId);
  await runOwnedStoryMutationWithRetry(storyId, currentUser, OperationType.UPDATE, () =>
    updateDoc(doc(db, 'stories', storyId), {
      ...repairPatch,
      isAnonymous,
      authorName: nextAuthorName,
      updatedAt: serverTimestamp(),
    })
  );
  return nextAuthorName;
}

export async function setStoriesAnonymityBatch(
  storyIds: string[],
  isAnonymous: boolean,
  realAuthorName: string
): Promise<string> {
  const uniqueIds = Array.from(new Set(storyIds)).filter((id) => ID_PATTERN.test(id));
  const cleanName = clampString(realAuthorName, FIELD_LIMITS.displayName.max);
  if (!isAnonymous && codePointLength(cleanName) < FIELD_LIMITS.displayName.min) {
    throw new Error(
      'Votre nom d’auteur doit contenir au moins 2 caractères pour afficher votre identité réelle.'
    );
  }
  const nextAuthorName = isAnonymous ? 'Auteur anonyme' : cleanName;
  if (uniqueIds.length === 0) return nextAuthorName;

  const currentUser = await ensureFreshVerifiedAuthUser(
    'modifier la signature de vos récits'
  );
  const ownedStories = await verifyOwnedStoriesForBatch(
    uniqueIds,
    currentUser,
    'modifier la signature de vos récits'
  );
  const storiesToUpdate = ownedStories.filter(
    (s) => Boolean(s.isAnonymous) !== isAnonymous || s.authorName !== nextAuthorName
  );
  if (storiesToUpdate.length === 0) return nextAuthorName;
  const idsToUpdate = storiesToUpdate.map((s) => s.storyId);

  const CHUNK_SIZE = 400;
  const commitAllChunks = async () => {
    for (let i = 0; i < storiesToUpdate.length; i += CHUNK_SIZE) {
      const slice = storiesToUpdate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const storyItem of slice) {
        const repairPatch = buildLegacyStoryRepairPatch(storyItem, storyItem.storyId);
        batch.update(doc(db, 'stories', storyItem.storyId), {
          ...repairPatch,
          isAnonymous,
          authorName: nextAuthorName,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  };

  try {
    await commitAllChunks();
    return nextAuthorName;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        await commitAllChunks();
        return nextAuthorName;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.UPDATE, `stories/${idsToUpdate[0]}`);
      }
    }
    handleFirestoreError(error, OperationType.UPDATE, `stories/${idsToUpdate[0]}`);
  }
}

export async function deleteStory(storyId: string): Promise<void> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce récit');
  await fetchAndVerifyOwnedStory(storyId, currentUser, 'supprimer ce récit');
  await runOwnedStoryMutationWithRetry(storyId, currentUser, OperationType.DELETE, () =>
    deleteDoc(doc(db, 'stories', storyId))
  );
}

export function subscribeToStoryChapters(
  storyId: string,
  storyVisibility: StoryVisibility,
  userId: string | null,
  _authorId: string,
  onData: (chapters: Chapter[]) => void,
  customSalonVisibility?: CustomSalonVisibility
): () => void {
  if (storyVisibility !== 'public' && customSalonVisibility !== 'private' && !userId) {
    onData([]);
    return () => {};
  }
  const path = `stories/${storyId}/chapters`;
  const pageSize = 50;
  return subscribeWithOrderedFallback<Chapter>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      storyVisibility === 'public'
        ? query(
            collection(db, 'stories', storyId, 'chapters'),
            where('storyVisibility', '==', 'public'),
            orderBy('chapterNumber', 'asc'),
            limit(pageSize)
          )
        : customSalonVisibility === 'private'
          ? query(
              collection(db, 'stories', storyId, 'chapters'),
              orderBy('chapterNumber', 'asc'),
              limit(pageSize)
            )
          : query(
              collection(db, 'stories', storyId, 'chapters'),
              where('authorId', '==', userId),
              orderBy('chapterNumber', 'asc'),
              limit(pageSize)
            ),
    buildFallbackQuery: () =>
      storyVisibility === 'public'
        ? query(
            collection(db, 'stories', storyId, 'chapters'),
            where('storyVisibility', '==', 'public'),
            limit(pageSize)
          )
        : customSalonVisibility === 'private'
          ? query(collection(db, 'stories', storyId, 'chapters'), limit(pageSize))
          : query(
              collection(db, 'stories', storyId, 'chapters'),
              where('authorId', '==', userId),
              limit(pageSize)
            ),
    sortFallback: (list) => list.sort((a, b) => a.chapterNumber - b.chapterNumber),
    onData: (list) => onData(list),
  });
}

export async function addStoryChapter(params: {
  story: Story;
  authorId: string;
  chapterNumber: number;
  title: string;
  content: string;
  authorNote: string;
  nextSeriesStatus?: SeriesStatus;
  themeTrackTitle?: string;
  themeTrackArtist?: string;
  themeTrackUrl?: string;
  themeTrackSource?: ThemeTrackSource;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('ajouter ce chapitre');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(params.story.storyId, 'storyId');
  assertValidId(effectiveAuthorId, 'authorId');

  const storyRef = doc(db, 'stories', params.story.storyId);
  let liveStory: Story;
  try {
    const storySnap = await getDoc(storyRef);
    if (!storySnap.exists()) {
      throw new Error('Ce roman n’existe plus.');
    }
    liveStory = storySnap.data() as Story;
  } catch (err) {
    if (err instanceof Error && err.message.includes('n’existe plus')) {
      throw err;
    }
    throw new Error('Impossible de vérifier l’état actuel du roman avant la publication du chapitre.');
  }

  if (liveStory.authorId !== effectiveAuthorId) {
    throw new Error('Seul l’auteur de ce roman peut y ajouter un chapitre.');
  }

  const title = clampString(params.title, FIELD_LIMITS.chapterTitle.max);
  if (codePointLength(title) < FIELD_LIMITS.chapterTitle.min) {
    throw new Error('Le titre du chapitre doit contenir au moins 2 caractères.');
  }
  const allowAdultBypass = Boolean(liveStory.adultCharterBypass || params.story.adultCharterBypass);
  const titleHygiene = checkLocalContentHygiene(title, {
    label: 'Le titre du chapitre',
    minWords: 1,
    strictSentenceQuality: false,
    allowAdultBypass,
  });
  if (!titleHygiene.ok) {
    throw new Error(titleHygiene.reason);
  }

  const content = clampString(params.content, FIELD_LIMITS.chapterContent.max);
  const lengthEval = evaluateNovelChapterLength(content);
  if (!lengthEval.ok) {
    throw new Error(lengthEval.message);
  }

  const contentHygiene = checkLocalContentHygiene(content, {
    label: 'Ce chapitre',
    minWords: 200,
    strictSentenceQuality: true,
    allowAdultBypass,
  });
  if (!contentHygiene.ok) {
    throw new Error(contentHygiene.reason);
  }

  const authorNote = clampString(params.authorNote, FIELD_LIMITS.chapterNote.max);
  const readingMinutes = estimateReadingMinutes(content);
  const chapterId = generateSafeId('chap');
  const chapterRef = doc(db, 'stories', params.story.storyId, 'chapters', chapterId);
  const path = `stories/${params.story.storyId}/chapters/${chapterId}`;

  const currentCount =
    typeof liveStory.chapterCount === 'number' &&
    Number.isFinite(liveStory.chapterCount) &&
    liveStory.chapterCount >= 1
      ? Math.round(liveStory.chapterCount)
      : 1;
  const nextChapterCount = currentCount + 1;
  if (nextChapterCount > 500) {
    throw new Error('Ce roman a atteint la limite maximale de 500 chapitres.');
  }
  const liveVisibility: StoryVisibility = liveStory.visibility === 'private' ? 'private' : 'public';
  const nextSeriesStatus: SeriesStatus =
    params.nextSeriesStatus ?? liveStory.seriesStatus ?? params.story.seriesStatus ?? 'en-cours';

  const cleanTrackUrl = normalizePersistedMusicUrl(params.themeTrackUrl ?? '');
  if (cleanTrackUrl.length > FIELD_LIMITS.themeTrackUrl.max) {
    throw new Error('Le lien audio du thème musical dépasse 1 000 caractères.');
  }
  if (!isAllowedPersistedMusicUrl(cleanTrackUrl)) {
    throw new Error('Le lien audio du thème musical est invalide ou non sécurisé.');
  }
  const cleanTrackTitle = clampString(
    params.themeTrackTitle ?? '',
    FIELD_LIMITS.themeTrackTitle.max
  );
  const cleanTrackArtist = clampString(
    params.themeTrackArtist ?? '',
    FIELD_LIMITS.themeTrackArtist.max
  );

  const commitChapterBatch = async () => {
    const batch = writeBatch(db);
    const chapterData: Record<string, unknown> = {
      chapterId,
      storyId: params.story.storyId,
      authorId: effectiveAuthorId,
      storyVisibility: liveVisibility,
      chapterNumber: nextChapterCount,
      title,
      content,
      authorNote,
      readingMinutes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanTrackUrl) {
      chapterData.themeTrackUrl = cleanTrackUrl;
      chapterData.themeTrackTitle = cleanTrackTitle || 'Son à thème';
      chapterData.themeTrackArtist = cleanTrackArtist;
      chapterData.themeTrackSource = params.themeTrackSource === 'device' ? 'device' : 'online';
    }
    batch.set(chapterRef, chapterData);
    batch.update(storyRef, {
      chapterCount: nextChapterCount,
      lastChapterId: chapterId,
      seriesStatus: nextSeriesStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  };

  try {
    await commitChapterBatch();
    return chapterId;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await currentUser.getIdToken(true);
        await commitChapterBatch();
        return chapterId;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateNovelSeriesStatus(
  storyId: string,
  seriesStatus: SeriesStatus
): Promise<void> {
  assertValidId(storyId, 'storyId');
  const currentUser = await ensureFreshVerifiedAuthUser(
    'mettre à jour le statut de ce roman'
  );
  const liveStory = await fetchAndVerifyOwnedStory(
    storyId,
    currentUser,
    'mettre à jour le statut de ce roman'
  );
  if (liveStory.storyFormat !== 'roman') {
    throw new Error('Seuls les romans à chapitres disposent d’un statut de parution.');
  }
  if (liveStory.seriesStatus === seriesStatus) {
    return;
  }

  const repairPatch = buildLegacyStoryRepairPatch(liveStory, storyId);
  const updatePayload = {
    ...repairPatch,
    seriesStatus,
    updatedAt: serverTimestamp(),
  };
  await runOwnedStoryMutationWithRetry(
    storyId,
    currentUser,
    OperationType.UPDATE,
    () => updateDoc(doc(db, 'stories', storyId), updatePayload),
    { liveStory, updatePayload }
  );
}

export async function submitPlagiarismReport(params: {
  storyId: string;
  reporterId: string;
  reporterName: string;
  reason: PlagiarismReportReason;
  details: string;
  referenceUrl: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('signaler un plagiat');
  const effectiveReporterId = currentUser.uid;
  assertValidId(params.storyId, 'storyId');
  assertValidId(effectiveReporterId, 'reporterId');

  const details = clampString(params.details, FIELD_LIMITS.plagiarismDetails.max);
  if (codePointLength(details) < FIELD_LIMITS.plagiarismDetails.min) {
    throw new Error('Précisez votre signalement en au moins 10 caractères.');
  }

  const rawName = clampString(params.reporterName, FIELD_LIMITS.displayName.max);
  const reporterName = codePointLength(rawName) >= FIELD_LIMITS.displayName.min ? rawName : 'Lecteur';
  const referenceUrl = normalizePersistedHttpUrl(params.referenceUrl ?? '');
  if (referenceUrl.length > FIELD_LIMITS.plagiarismRefUrl.max) {
    throw new Error('Le lien de référence dépasse 300 caractères.');
  }
  if (!isAllowedPersistedHttpUrl(referenceUrl)) {
    throw new Error('Le lien de référence doit commencer par https:// ou http://.');
  }
  const path = `stories/${params.storyId}/plagiarismReports/${effectiveReporterId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, () =>
    setDoc(doc(db, 'stories', params.storyId, 'plagiarismReports', effectiveReporterId), {
      storyId: params.storyId,
      reporterId: effectiveReporterId,
      reporterName,
      reason: params.reason,
      details,
      referenceUrl,
      createdAt: serverTimestamp(),
    })
  );
}

// --- Resonances & Comments / Echoes ---

export function subscribeToUserResonance(
  storyId: string,
  userId: string,
  onData: (hasResonated: boolean) => void
): () => void {
  const path = `stories/${storyId}/resonances/${userId}`;
  return onSnapshot(
    doc(db, 'stories', storyId, 'resonances', userId),
    (snap) => {
      onData(snap.exists());
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function toggleStoryResonance(
  storyId: string,
  _userId: string,
  authorId: string
): Promise<boolean> {
  const currentUser = await ensureFreshVerifiedAuthUser('réagir à ce récit');
  const effectiveUserId = currentUser.uid;
  assertValidId(storyId, 'storyId');
  assertValidId(effectiveUserId, 'userId');
  assertValidId(authorId, 'authorId');
  const resonanceRef = doc(db, 'stories', storyId, 'resonances', effectiveUserId);
  const storyRef = doc(db, 'stories', storyId);
  const path = `stories/${storyId}/resonances/${effectiveUserId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const snap = await getDoc(resonanceRef);
    const batch = writeBatch(db);
    if (snap.exists()) {
      batch.delete(resonanceRef);
      batch.update(storyRef, {
        resonanceCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    }
    batch.set(resonanceRef, {
      userId: effectiveUserId,
      storyId,
      authorId,
      createdAt: serverTimestamp(),
    });
    batch.update(storyRef, {
      resonanceCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return true;
  });
}

export async function recordStoryView(
  storyId: string,
  authorId: string,
  viewerId: string
): Promise<void> {
  assertValidId(storyId, 'storyId');
  assertValidId(authorId, 'authorId');
  assertValidId(viewerId, 'viewerId');

  const viewId = generateSafeId('view');
  const dateKey = formatLocalDateKey();
  const viewRef = doc(db, 'stories', storyId, 'views', viewId);
  const storyRef = doc(db, 'stories', storyId);
  const path = `stories/${storyId}/views/${viewId}`;

  try {
    const batch = writeBatch(db);
    batch.set(viewRef, {
      viewId,
      storyId,
      authorId,
      viewerId,
      dateKey,
      createdAt: serverTimestamp(),
    });
    batch.update(storyRef, {
      viewCount: increment(1),
      lastViewId: viewId,
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const TIMELINE_CACHE_TTL_MS = 2 * 60 * 1000;
const authorTimelineCache = new Map<
  string,
  {
    expiresAt: number;
    signature: string;
    data: { views: StoryViewEvent[]; resonances: StoryResonanceEvent[] };
  }
>();

export async function fetchAuthorReadingTimeline(
  authorId: string,
  stories: Story[],
  daysRange = 30
): Promise<{ views: StoryViewEvent[]; resonances: StoryResonanceEvent[] }> {
  assertValidId(authorId, 'authorId');
  const publicStories = stories.filter((s) => s.visibility === 'public' && s.authorId === authorId);
  if (publicStories.length === 0) {
    return { views: [], resonances: [] };
  }

  const boundedDays = Math.max(1, Math.min(90, Math.round(daysRange)));
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - boundedDays);
  const cutoffDateKey = formatLocalDateKey(cutoffDate);
  const signature = `${cutoffDateKey}:${publicStories
    .map((s) => `${s.storyId}:${s.viewCount ?? 0}:${s.resonanceCount ?? 0}`)
    .sort()
    .join('|')}`;

  const cached = authorTimelineCache.get(authorId);
  if (cached && cached.expiresAt > Date.now() && cached.signature === signature) {
    return cached.data;
  }

  const perStoryResults = await Promise.all(
    publicStories.slice(0, 25).map(async (story) => {
      try {
        const fetchViews = async () => {
          try {
            return await getDocs(
              query(
                collection(db, 'stories', story.storyId, 'views'),
                where('authorId', '==', authorId),
                where('dateKey', '>=', cutoffDateKey),
                orderBy('dateKey', 'desc'),
                limit(250)
              )
            );
          } catch (err) {
            if (!isMissingIndexError(err)) throw err;
            return await getDocs(
              query(
                collection(db, 'stories', story.storyId, 'views'),
                where('authorId', '==', authorId),
                limit(250)
              )
            );
          }
        };

        const fetchResonances = async () => {
          try {
            return await getDocs(
              query(
                collection(db, 'stories', story.storyId, 'resonances'),
                where('authorId', '==', authorId),
                orderBy('createdAt', 'desc'),
                limit(250)
              )
            );
          } catch (err) {
            if (!isMissingIndexError(err)) throw err;
            return await getDocs(
              query(
                collection(db, 'stories', story.storyId, 'resonances'),
                where('authorId', '==', authorId),
                limit(250)
              )
            );
          }
        };

        const [viewsSnap, resonancesSnap] = await Promise.all([
          fetchViews(),
          fetchResonances(),
        ]);
        return {
          views: viewsSnap.docs
            .map((d) => d.data() as StoryViewEvent)
            .filter((v) => !v.dateKey || v.dateKey >= cutoffDateKey),
          resonances: resonancesSnap.docs.map((d) => d.data() as StoryResonanceEvent),
        };
      } catch (err) {
        console.warn(`Impossible de charger les statistiques pour ${story.storyId}:`, err);
        return { views: [] as StoryViewEvent[], resonances: [] as StoryResonanceEvent[] };
      }
    })
  );

  const data = {
    views: perStoryResults.flatMap((r) => r.views),
    resonances: perStoryResults.flatMap((r) => r.resonances),
  };

  authorTimelineCache.set(authorId, {
    expiresAt: Date.now() + TIMELINE_CACHE_TTL_MS,
    signature,
    data,
  });

  return data;
}

export function subscribeToStoryEchoes(
  storyId: string,
  onData: (echoes: Echo[], meta?: PaginationMeta) => void
): () => void {
  const path = `stories/${storyId}/echoes`;
  const pageSize = 50;
  return subscribeWithOrderedFallback<Echo>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'stories', storyId, 'echoes'),
        where('storyVisibility', '==', 'public'),
        orderBy('createdAt', 'asc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'stories', storyId, 'echoes'),
        where('storyVisibility', '==', 'public'),
        limit(pageSize)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData,
  });
}

export async function addStoryEcho(
  storyId: string,
  _authorId: string,
  authorName: string,
  replyType: EchoReplyType,
  rawContent: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('publier un commentaire');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(storyId, 'storyId');
  assertValidId(effectiveAuthorId, 'authorId');
  const cleanName = clampString(authorName, FIELD_LIMITS.displayName.max);
  const content = clampString(rawContent, FIELD_LIMITS.echoContent.max);
  if (codePointLength(content) < FIELD_LIMITS.echoContent.min) {
    throw new Error('Votre commentaire doit contenir au moins 2 caractères.');
  }

  const echoId = generateSafeId('echo');
  const echoRef = doc(db, 'stories', storyId, 'echoes', echoId);
  const storyRef = doc(db, 'stories', storyId);
  const path = `stories/${storyId}/echoes/${echoId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const batch = writeBatch(db);
    batch.set(echoRef, {
      echoId,
      storyId,
      storyVisibility: 'public',
      authorId: effectiveAuthorId,
      authorName: codePointLength(cleanName) >= 2 ? cleanName : 'Auteur',
      replyType,
      content,
      createdAt: serverTimestamp(),
    });
    batch.update(storyRef, {
      echoCount: increment(1),
      lastEchoId: echoId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function deleteStoryEcho(storyId: string, echoId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce commentaire');
  assertValidId(storyId, 'storyId');
  assertValidId(echoId, 'echoId');
  const storyRef = doc(db, 'stories', storyId);
  const echoRef = doc(db, 'stories', storyId, 'echoes', echoId);
  const path = `stories/${storyId}/echoes/${echoId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, async () => {
    const storySnap = await getDoc(storyRef);
    const currentCount = storySnap.exists()
      ? Number((storySnap.data() as Partial<Story>).echoCount ?? 0)
      : 0;
    if (storySnap.exists() && currentCount > 0) {
      const batch = writeBatch(db);
      batch.delete(echoRef);
      batch.update(storyRef, {
        echoCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await deleteDoc(echoRef);
    }
  });
}

// --- Paragraph-Level Passage Micro-Reactions & Margin Notes ---

const VALID_PASSAGE_EMOTIONS = new Set<PassageReactionEmotion>([
  'touche',
  'frisson',
  'sourire',
  'etonne',
  'profond',
]);

export function buildPassageReactionId(
  chapterNumber: number,
  paragraphIndex: number,
  authorId: string
): string {
  const safeChapter = Math.max(1, Math.min(500, Math.round(chapterNumber)));
  const safeParagraph = Math.max(0, Math.min(5000, Math.round(paragraphIndex)));
  return `ch${safeChapter}_p${safeParagraph}_${authorId}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
}

export function subscribeToStoryPassageReactions(
  storyId: string,
  onData: (reactions: PassageReaction[]) => void
): () => void {
  const path = `stories/${storyId}/passageReactions`;
  const pageSize = 120;
  return subscribeWithOrderedFallback<PassageReaction>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'stories', storyId, 'passageReactions'),
        where('storyVisibility', '==', 'public'),
        orderBy('createdAt', 'asc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'stories', storyId, 'passageReactions'),
        where('storyVisibility', '==', 'public'),
        limit(pageSize)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData: (list) => onData(list),
  });
}

export async function upsertPassageReaction(params: {
  storyId: string;
  chapterNumber: number;
  paragraphIndex: number;
  emotion: PassageReactionEmotion;
  note: string;
  authorId: string;
  authorName: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('annoter ce passage');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(params.storyId, 'storyId');
  assertValidId(effectiveAuthorId, 'authorId');

  const chapterNumber = Math.max(1, Math.min(500, Math.round(params.chapterNumber)));
  const paragraphIndex = Math.max(0, Math.min(5000, Math.round(params.paragraphIndex)));
  if (!VALID_PASSAGE_EMOTIONS.has(params.emotion)) {
    throw new Error('Émotion de passage invalide.');
  }
  const cleanNote = clampString(params.note ?? '', FIELD_LIMITS.passageNote.max);
  const rawName = clampString(params.authorName ?? '', FIELD_LIMITS.displayName.max);
  const cleanAuthorName = codePointLength(rawName) >= FIELD_LIMITS.displayName.min ? rawName : 'Lecteur';

  const reactionId = buildPassageReactionId(chapterNumber, paragraphIndex, effectiveAuthorId);
  assertValidId(reactionId, 'reactionId');
  const reactionRef = doc(db, 'stories', params.storyId, 'passageReactions', reactionId);
  const path = `stories/${params.storyId}/passageReactions/${reactionId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const existing = await getDoc(reactionRef);
    if (existing.exists()) {
      await updateDoc(reactionRef, {
        emotion: params.emotion,
        note: cleanNote,
        authorName: cleanAuthorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(reactionRef, {
        reactionId,
        storyId: params.storyId,
        storyVisibility: 'public',
        chapterNumber,
        paragraphIndex,
        emotion: params.emotion,
        note: cleanNote,
        authorId: effectiveAuthorId,
        authorName: cleanAuthorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return reactionId;
  });
}

export async function deletePassageReaction(
  storyId: string,
  reactionId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer cette note de passage');
  assertValidId(storyId, 'storyId');
  assertValidId(reactionId, 'reactionId');
  const path = `stories/${storyId}/passageReactions/${reactionId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'stories', storyId, 'passageReactions', reactionId))
  );
}

// --- Salon Public Text-Only Chat ---

const SALON_MESSAGES_PAGE_SIZE = 40;

export function subscribeToSalonMessages(
  salonId: StoryThemeId,
  onData: (messages: SalonMessage[], meta?: PaginationMeta) => void
): () => void {
  const path = `salons/${salonId}/messages`;
  return subscribeWithOrderedFallback<SalonMessage>({
    path,
    pageSize: SALON_MESSAGES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'salons', salonId, 'messages'),
        where('salonId', '==', salonId),
        orderBy('createdAt', 'desc'),
        limit(SALON_MESSAGES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'salons', salonId, 'messages'),
        where('salonId', '==', salonId),
        limit(SALON_MESSAGES_PAGE_SIZE)
      ),
    mapItems: (list) => [...list].reverse(),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData,
  });
}

export async function fetchOlderSalonMessages(
  salonId: StoryThemeId,
  cursor: PaginationCursor,
  pageSize = SALON_MESSAGES_PAGE_SIZE
): Promise<PaginatedResult<SalonMessage>> {
  if (!cursor) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<SalonMessage>({
    path: `salons/${salonId}/messages`,
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'salons', salonId, 'messages'),
        where('salonId', '==', salonId),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
    transform: (list) => [...list].reverse(),
  });
}

export async function sendSalonMessage(params: {
  salonId: StoryThemeId;
  senderId: string;
  senderName: string;
  rawContent: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('envoyer ce message dans le salon');
  const effectiveSenderId = currentUser.uid;
  assertValidId(params.salonId, 'salonId');
  assertValidId(effectiveSenderId, 'senderId');

  const content = clampString(params.rawContent, FIELD_LIMITS.salonChatContent.max);
  if (codePointLength(content) < FIELD_LIMITS.salonChatContent.min) {
    throw new Error('Écrivez un message avant d’envoyer.');
  }

  const cleanName = clampString(params.senderName, FIELD_LIMITS.displayName.max);
  const messageId = generateSafeId('smsg');
  const path = `salons/${params.salonId}/messages/${messageId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, () =>
    setDoc(doc(db, 'salons', params.salonId, 'messages', messageId), {
      messageId,
      salonId: params.salonId,
      senderId: effectiveSenderId,
      senderName: codePointLength(cleanName) >= 2 ? cleanName : 'Auteur',
      content,
      createdAt: serverTimestamp(),
    })
  );
}

export async function deleteSalonMessage(
  salonId: StoryThemeId,
  messageId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce message du salon');
  assertValidId(salonId, 'salonId');
  assertValidId(messageId, 'messageId');
  const path = `salons/${salonId}/messages/${messageId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'salons', salonId, 'messages', messageId))
  );
}

// --- 1-on-1 Private Exchanges (Story-Anchored OR Direct Member Chat) ---

const EXCHANGES_PAGE_SIZE = 30;
const EXCHANGE_MESSAGES_PAGE_SIZE = 50;

export function subscribeToUserExchanges(
  userId: string,
  onData: (exchanges: Exchange[], meta?: PaginationMeta) => void
): () => void {
  return subscribeWithOrderedFallback<Exchange>({
    path: 'exchanges',
    pageSize: EXCHANGES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'exchanges'),
        where('participantIds', 'array-contains', userId),
        orderBy('updatedAt', 'desc'),
        limit(EXCHANGES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'exchanges'),
        where('participantIds', 'array-contains', userId),
        limit(EXCHANGES_PAGE_SIZE)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt)),
    onData,
  });
}

export async function fetchMoreUserExchanges(
  userId: string,
  cursor: PaginationCursor,
  pageSize = EXCHANGES_PAGE_SIZE
): Promise<PaginatedResult<Exchange>> {
  if (!cursor || !ID_PATTERN.test(userId)) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<Exchange>({
    path: 'exchanges',
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'exchanges'),
        where('participantIds', 'array-contains', userId),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
  });
}

export function subscribeToExchangeMessages(
  exchangeId: string,
  userId: string,
  onData: (messages: ExchangeMessage[], meta?: PaginationMeta) => void
): () => void {
  const path = `exchanges/${exchangeId}/messages`;
  return subscribeWithOrderedFallback<ExchangeMessage>({
    path,
    pageSize: EXCHANGE_MESSAGES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'exchanges', exchangeId, 'messages'),
        where('participantIds', 'array-contains', userId),
        orderBy('createdAt', 'desc'),
        limit(EXCHANGE_MESSAGES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'exchanges', exchangeId, 'messages'),
        where('participantIds', 'array-contains', userId),
        limit(EXCHANGE_MESSAGES_PAGE_SIZE)
      ),
    mapItems: (list) => [...list].reverse(),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData,
  });
}

export async function fetchOlderExchangeMessages(
  exchangeId: string,
  userId: string,
  cursor: PaginationCursor,
  pageSize = EXCHANGE_MESSAGES_PAGE_SIZE
): Promise<PaginatedResult<ExchangeMessage>> {
  if (!cursor || !ID_PATTERN.test(exchangeId) || !ID_PATTERN.test(userId)) {
    return { items: [], lastDoc: null, hasMore: false };
  }
  return fetchMorePaginatedDocs<ExchangeMessage>({
    path: `exchanges/${exchangeId}/messages`,
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'exchanges', exchangeId, 'messages'),
        where('participantIds', 'array-contains', userId),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
    transform: (list) => [...list].reverse(),
  });
}

export async function createExchangeWithFirstMessage(params: {
  storyId: string;
  storyTitle: string;
  initiatorId: string;
  initiatorName: string;
  recipientId: string;
  recipientName: string;
  firstMessage: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('ouvrir cette passerelle');
  const effectiveInitiatorId = currentUser.uid;
  assertValidId(params.storyId, 'storyId');
  assertValidId(effectiveInitiatorId, 'initiatorId');
  assertValidId(params.recipientId, 'recipientId');
  if (effectiveInitiatorId === params.recipientId) {
    throw new Error('Vous ne pouvez pas ouvrir une passerelle avec vous-même.');
  }

  const content = clampString(params.firstMessage, FIELD_LIMITS.messageContent.max);
  if (codePointLength(content) < FIELD_LIMITS.messageContent.min) {
    throw new Error('Écrivez quelques mots pour ouvrir cet échange.');
  }

  const exchangeId = buildExchangeId(params.storyId, effectiveInitiatorId, params.recipientId);
  const messageId = generateSafeId('msg');
  const participantIds = [effectiveInitiatorId, params.recipientId];
  const initiatorName = clampString(params.initiatorName, FIELD_LIMITS.displayName.max) || 'Auteur';
  const recipientName = clampString(params.recipientName, FIELD_LIMITS.displayName.max) || 'Auteur';
  const storyTitle = clampString(params.storyTitle, FIELD_LIMITS.title.max) || 'Récit partagé';
  const lastMessagePreview = clampString(content, FIELD_LIMITS.lastMessagePreview.max);

  const exchangeRef = doc(db, 'exchanges', exchangeId);
  const messageRef = doc(db, 'exchanges', exchangeId, 'messages', messageId);

  return runVerifiedMutationWithRetry(
    currentUser,
    OperationType.WRITE,
    `exchanges/${exchangeId}`,
    async () => {
      const batch = writeBatch(db);
      batch.set(exchangeRef, {
        exchangeId,
        kind: 'story',
        storyId: params.storyId,
        storyTitle,
        initiatorId: effectiveInitiatorId,
        initiatorName: codePointLength(initiatorName) >= 2 ? initiatorName : 'Auteur',
        recipientId: params.recipientId,
        recipientName: codePointLength(recipientName) >= 2 ? recipientName : 'Auteur',
        participantIds,
        hiddenFor: [],
        status: 'active',
        lastMessagePreview,
        lastSenderId: effectiveInitiatorId,
        initiatorReadAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(messageRef, {
        messageId,
        exchangeId,
        senderId: effectiveInitiatorId,
        senderName: codePointLength(initiatorName) >= 2 ? initiatorName : 'Auteur',
        participantIds,
        hiddenFor: [],
        content,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return exchangeId;
    }
  );
}

export async function createDirectExchangeWithFirstMessage(params: {
  initiatorId: string;
  initiatorName: string;
  recipientId: string;
  recipientName: string;
  firstMessage: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('démarrer cette conversation privée');
  const effectiveInitiatorId = currentUser.uid;
  assertValidId(effectiveInitiatorId, 'initiatorId');
  assertValidId(params.recipientId, 'recipientId');
  if (effectiveInitiatorId === params.recipientId) {
    throw new Error('Vous ne pouvez pas ouvrir une conversation privée avec vous-même.');
  }

  const content = clampString(params.firstMessage, FIELD_LIMITS.messageContent.max);
  if (codePointLength(content) < FIELD_LIMITS.messageContent.min) {
    throw new Error('Écrivez un premier message pour commencer la discussion.');
  }

  const exchangeId = buildDirectExchangeId(effectiveInitiatorId, params.recipientId);
  const exchangeRef = doc(db, 'exchanges', exchangeId);

  return runVerifiedMutationWithRetry(
    currentUser,
    OperationType.WRITE,
    `exchanges/${exchangeId}`,
    async () => {
      const existingSnap = await getDoc(exchangeRef);
      if (existingSnap.exists()) {
        const existingExchange = existingSnap.data() as Exchange;
        const messageId = generateSafeId('msg');
        const senderName =
          clampString(params.initiatorName, FIELD_LIMITS.displayName.max) || 'Auteur';
        const lastMessagePreview = clampString(content, FIELD_LIMITS.lastMessagePreview.max);
        const messageRef = doc(db, 'exchanges', exchangeId, 'messages', messageId);

        const batch = writeBatch(db);
        batch.set(messageRef, {
          messageId,
          exchangeId,
          senderId: effectiveInitiatorId,
          senderName: codePointLength(senderName) >= 2 ? senderName : 'Auteur',
          participantIds: existingExchange.participantIds,
          hiddenFor: [],
          content,
          createdAt: serverTimestamp(),
        });
        batch.update(exchangeRef, {
          status: 'active',
          lastMessagePreview,
          lastSenderId: effectiveInitiatorId,
          hiddenFor: [],
          ...(effectiveInitiatorId === existingExchange.initiatorId
            ? { initiatorReadAt: serverTimestamp() }
            : { recipientReadAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        return exchangeId;
      }

      const messageId = generateSafeId('msg');
      const participantIds = [effectiveInitiatorId, params.recipientId];
      const initiatorName =
        clampString(params.initiatorName, FIELD_LIMITS.displayName.max) || 'Auteur';
      const recipientName =
        clampString(params.recipientName, FIELD_LIMITS.displayName.max) || 'Auteur';
      const lastMessagePreview = clampString(content, FIELD_LIMITS.lastMessagePreview.max);

      const messageRef = doc(db, 'exchanges', exchangeId, 'messages', messageId);
      const batch = writeBatch(db);
      batch.set(exchangeRef, {
        exchangeId,
        kind: 'direct',
        storyId: 'direct',
        storyTitle: 'Discussion privée',
        initiatorId: effectiveInitiatorId,
        initiatorName: codePointLength(initiatorName) >= 2 ? initiatorName : 'Auteur',
        recipientId: params.recipientId,
        recipientName: codePointLength(recipientName) >= 2 ? recipientName : 'Auteur',
        participantIds,
        hiddenFor: [],
        status: 'active',
        lastMessagePreview,
        lastSenderId: effectiveInitiatorId,
        initiatorReadAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(messageRef, {
        messageId,
        exchangeId,
        senderId: effectiveInitiatorId,
        senderName: codePointLength(initiatorName) >= 2 ? initiatorName : 'Auteur',
        participantIds,
        hiddenFor: [],
        content,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return exchangeId;
    }
  );
}

export async function sendExchangeMessage(params: {
  exchange: Exchange;
  senderId: string;
  senderName: string;
  rawContent: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('envoyer ce message privé');
  const effectiveSenderId = currentUser.uid;
  assertValidId(params.exchange.exchangeId, 'exchangeId');
  assertValidId(effectiveSenderId, 'senderId');
  const content = clampString(params.rawContent, FIELD_LIMITS.messageContent.max);
  if (codePointLength(content) < FIELD_LIMITS.messageContent.min) {
    throw new Error('Le message ne peut pas être vide.');
  }

  const messageId = generateSafeId('msg');
  const senderName = clampString(params.senderName, FIELD_LIMITS.displayName.max) || 'Auteur';
  const lastMessagePreview = clampString(content, FIELD_LIMITS.lastMessagePreview.max);

  const exchangeRef = doc(db, 'exchanges', params.exchange.exchangeId);
  const messageRef = doc(
    db,
    'exchanges',
    params.exchange.exchangeId,
    'messages',
    messageId
  );
  const path = `exchanges/${params.exchange.exchangeId}/messages/${messageId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const batch = writeBatch(db);
    batch.set(messageRef, {
      messageId,
      exchangeId: params.exchange.exchangeId,
      senderId: effectiveSenderId,
      senderName: codePointLength(senderName) >= 2 ? senderName : 'Auteur',
      participantIds: params.exchange.participantIds,
      hiddenFor: [],
      content,
      createdAt: serverTimestamp(),
    });
    batch.update(exchangeRef, {
      lastMessagePreview,
      lastSenderId: effectiveSenderId,
      hiddenFor: [],
      ...(effectiveSenderId === params.exchange.initiatorId
        ? { initiatorReadAt: serverTimestamp() }
        : { recipientReadAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  });
}

export async function markExchangeAsRead(params: {
  exchange: Exchange;
  userId: string;
}): Promise<void> {
  assertValidId(params.exchange.exchangeId, 'exchangeId');
  assertValidId(params.userId, 'userId');

  const isInitiator = params.exchange.initiatorId === params.userId;
  const isRecipient = params.exchange.recipientId === params.userId;
  if (!isInitiator && !isRecipient) return;

  const path = `exchanges/${params.exchange.exchangeId}`;
  try {
    await updateDoc(
      doc(db, 'exchanges', params.exchange.exchangeId),
      isInitiator
        ? { initiatorReadAt: serverTimestamp() }
        : { recipientReadAt: serverTimestamp() }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateExchangeStatus(
  exchangeId: string,
  status: ExchangeStatus
): Promise<void> {
  assertValidId(exchangeId, 'exchangeId');
  const path = `exchanges/${exchangeId}`;
  try {
    await updateDoc(doc(db, 'exchanges', exchangeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOwnExchangeMessage(params: {
  exchange: Exchange;
  message: ExchangeMessage;
  remainingMessages: ExchangeMessage[];
}): Promise<void> {
  assertValidId(params.exchange.exchangeId, 'exchangeId');
  assertValidId(params.message.messageId, 'messageId');

  const messageRef = doc(
    db,
    'exchanges',
    params.exchange.exchangeId,
    'messages',
    params.message.messageId
  );
  const exchangeRef = doc(db, 'exchanges', params.exchange.exchangeId);
  const path = `exchanges/${params.exchange.exchangeId}/messages/${params.message.messageId}`;

  try {
    const sortedRemaining = [...params.remainingMessages]
      .filter((m) => m.messageId !== params.message.messageId)
      .sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
    const latest = sortedRemaining[sortedRemaining.length - 1] ?? null;

    if (params.exchange.status === 'active') {
      const batch = writeBatch(db);
      batch.delete(messageRef);
      batch.update(exchangeRef, {
        lastMessagePreview: latest
          ? clampString(latest.content, FIELD_LIMITS.lastMessagePreview.max)
          : 'Message supprimé',
        lastSenderId: latest ? latest.senderId : params.exchange.initiatorId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await deleteDoc(messageRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function hideExchangeMessageForUser(params: {
  exchangeId: string;
  message: ExchangeMessage;
  userId: string;
}): Promise<void> {
  assertValidId(params.exchangeId, 'exchangeId');
  assertValidId(params.message.messageId, 'messageId');
  assertValidId(params.userId, 'userId');

  const nextHiddenFor = Array.from(
    new Set([...(params.message.hiddenFor ?? []), params.userId])
  ).filter((id) => params.message.participantIds.includes(id));

  const path = `exchanges/${params.exchangeId}/messages/${params.message.messageId}`;
  try {
    await updateDoc(
      doc(db, 'exchanges', params.exchangeId, 'messages', params.message.messageId),
      {
        hiddenFor: nextHiddenFor,
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function hideExchangeForUser(params: {
  exchange: Exchange;
  userId: string;
}): Promise<void> {
  assertValidId(params.exchange.exchangeId, 'exchangeId');
  assertValidId(params.userId, 'userId');

  const nextHiddenFor = Array.from(
    new Set([...(params.exchange.hiddenFor ?? []), params.userId])
  ).filter((id) => params.exchange.participantIds.includes(id));

  const path = `exchanges/${params.exchange.exchangeId}`;
  try {
    await updateDoc(doc(db, 'exchanges', params.exchange.exchangeId), {
      hiddenFor: nextHiddenFor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- User-Created Community Salons & Admission Rules ---

export interface CustomSalonInput {
  name: string;
  description: string;
  promptQuestion: string;
  admissionRules: string;
  visibility: CustomSalonVisibility;
  accentTone: WallAccentTone;
  avatarUrl?: string;
  minAge?: AgeRating;
}

const CUSTOM_SALONS_PAGE_SIZE = 25;

export function subscribeToCustomSalons(
  onData: (salons: CustomSalon[], meta?: PaginationMeta) => void,
  isSignedIn = true
): () => void {
  return subscribeWithOrderedFallback<CustomSalon>({
    path: 'customSalons',
    pageSize: CUSTOM_SALONS_PAGE_SIZE,
    buildOrderedQuery: () =>
      isSignedIn
        ? query(
            collection(db, 'customSalons'),
            where('visibility', 'in', ['public', 'private']),
            orderBy('updatedAt', 'desc'),
            limit(CUSTOM_SALONS_PAGE_SIZE)
          )
        : query(
            collection(db, 'customSalons'),
            where('visibility', '==', 'public'),
            orderBy('updatedAt', 'desc'),
            limit(CUSTOM_SALONS_PAGE_SIZE)
          ),
    buildFallbackQuery: () =>
      isSignedIn
        ? query(
            collection(db, 'customSalons'),
            where('visibility', 'in', ['public', 'private']),
            limit(CUSTOM_SALONS_PAGE_SIZE)
          )
        : query(
            collection(db, 'customSalons'),
            where('visibility', '==', 'public'),
            limit(CUSTOM_SALONS_PAGE_SIZE)
          ),
    sortFallback: (list) =>
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      ),
    onData,
  });
}

export async function fetchMoreCustomSalons(
  isSignedIn: boolean,
  cursor: PaginationCursor,
  pageSize = CUSTOM_SALONS_PAGE_SIZE
): Promise<PaginatedResult<CustomSalon>> {
  if (!cursor) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<CustomSalon>({
    path: 'customSalons',
    pageSize,
    buildQuery: () =>
      isSignedIn
        ? query(
            collection(db, 'customSalons'),
            where('visibility', 'in', ['public', 'private']),
            orderBy('updatedAt', 'desc'),
            startAfter(cursor),
            limit(pageSize)
          )
        : query(
            collection(db, 'customSalons'),
            where('visibility', '==', 'public'),
            orderBy('updatedAt', 'desc'),
            startAfter(cursor),
            limit(pageSize)
          ),
  });
}

export function subscribeToSalonMemberRecord(
  salonId: string,
  userId: string,
  onData: (member: SalonMember | null) => void
): () => void {
  assertValidId(salonId, 'salonId');
  assertValidId(userId, 'userId');
  const path = `customSalons/${salonId}/members/${userId}`;
  return onSnapshot(
    doc(db, 'customSalons', salonId, 'members', userId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as SalonMember) : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeToSalonMembersForOwner(
  salonId: string,
  ownerId: string,
  onData: (members: SalonMember[]) => void
): () => void {
  assertValidId(salonId, 'salonId');
  assertValidId(ownerId, 'ownerId');
  const path = `customSalons/${salonId}/members`;
  const pageSize = 60;
  return subscribeWithOrderedFallback<SalonMember>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'members'),
        where('salonOwnerId', '==', ownerId),
        orderBy('updatedAt', 'desc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'members'),
        where('salonOwnerId', '==', ownerId),
        limit(pageSize)
      ),
    sortFallback: (list) =>
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      ),
    onData: (list) => onData(list),
  });
}

export function subscribeToApprovedCustomSalonMembers(
  salonId: string,
  onData: (members: SalonMember[]) => void
): () => void {
  assertValidId(salonId, 'salonId');
  const path = `customSalons/${salonId}/members`;
  const pageSize = 60;
  const sortRole = (list: SalonMember[]) =>
    list.sort((a, b) => {
      const rank = (role: SalonMemberRole) => (role === 'owner' ? 0 : role === 'moderator' ? 1 : 2);
      const diff = rank(a.role) - rank(b.role);
      return diff !== 0 ? diff : a.userName.localeCompare(b.userName, 'fr');
    });

  return subscribeWithOrderedFallback<SalonMember>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'members'),
        where('status', '==', 'approved'),
        orderBy('userName', 'asc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'members'),
        where('status', '==', 'approved'),
        limit(pageSize)
      ),
    mapItems: (list) => sortRole([...list]),
    sortFallback: sortRole,
    onData: (list) => onData(list),
  });
}

export async function setCustomSalonMemberRole(params: {
  salonId: string;
  targetUserId: string;
  nextRole: Extract<SalonMemberRole, 'moderator' | 'member'>;
}): Promise<void> {
  assertValidId(params.salonId, 'salonId');
  assertValidId(params.targetUserId, 'targetUserId');
  const path = `customSalons/${params.salonId}/members/${params.targetUserId}`;
  try {
    await updateDoc(doc(db, 'customSalons', params.salonId, 'members', params.targetUserId), {
      role: params.nextRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToPredefinedSalonModerators(
  salonId: StoryThemeId,
  onData: (moderators: PredefinedSalonModerator[]) => void
): () => void {
  assertValidId(salonId, 'salonId');
  const path = `salons/${salonId}/moderators`;
  const q = query(
    collection(db, 'salons', salonId, 'moderators'),
    where('salonId', '==', salonId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as PredefinedSalonModerator);
      list.sort((a, b) => a.userName.localeCompare(b.userName, 'fr'));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToAllPredefinedSalonModerators(
  onData: (bySalon: Record<StoryThemeId, PredefinedSalonModerator[]>) => void
): () => void {
  const state: Record<StoryThemeId, PredefinedSalonModerator[]> = {
    creation: [],
    rencontres: [],
    solitudes: [],
    'premiers-elans': [],
    quotidien: [],
    faq: [],
  };

  const unsubs = STORY_THEMES.map((theme) =>
    subscribeToPredefinedSalonModerators(theme.id, (list) => {
      state[theme.id] = list;
      onData({ ...state });
    })
  );

  return () => {
    unsubs.forEach((unsub) => unsub());
  };
}

export async function assignPredefinedSalonModerator(params: {
  salonId: StoryThemeId;
  targetUserId: string;
  targetUserName: string;
  assignedById: string;
}): Promise<void> {
  assertValidId(params.salonId, 'salonId');
  assertValidId(params.targetUserId, 'targetUserId');
  assertValidId(params.assignedById, 'assignedById');

  const rawName = clampString(params.targetUserName, FIELD_LIMITS.displayName.max);
  const userName = rawName.length >= FIELD_LIMITS.displayName.min ? rawName : 'Membre';
  const path = `salons/${params.salonId}/moderators/${params.targetUserId}`;

  try {
    await setDoc(doc(db, 'salons', params.salonId, 'moderators', params.targetUserId), {
      userId: params.targetUserId,
      salonId: params.salonId,
      userName,
      assignedById: params.assignedById,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokePredefinedSalonModerator(
  salonId: StoryThemeId,
  targetUserId: string
): Promise<void> {
  assertValidId(salonId, 'salonId');
  assertValidId(targetUserId, 'targetUserId');
  const path = `salons/${salonId}/moderators/${targetUserId}`;

  try {
    await deleteDoc(doc(db, 'salons', salonId, 'moderators', targetUserId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function buildValidatedSalonFields(input: CustomSalonInput, ownerName: string) {
  const cleanOwnerName = clampString(ownerName, FIELD_LIMITS.displayName.max);
  const name = clampString(input.name, FIELD_LIMITS.salonName.max);
  if (codePointLength(name) < FIELD_LIMITS.salonName.min) {
    throw new Error('Le nom du salon doit contenir au moins 3 caractères.');
  }
  const nameHygiene = checkLocalContentHygiene(name, { label: 'Le nom du salon' });
  if (!nameHygiene.ok) {
    throw new Error(nameHygiene.reason);
  }

  const description = clampString(input.description, FIELD_LIMITS.salonDescription.max);
  if (codePointLength(description) < FIELD_LIMITS.salonDescription.min) {
    throw new Error('La présentation du salon doit contenir au moins 10 caractères.');
  }
  const descHygiene = checkLocalContentHygiene(description, {
    label: 'La présentation du salon',
    minWords: 2,
    strictSentenceQuality: true,
  });
  if (!descHygiene.ok) {
    throw new Error(descHygiene.reason);
  }

  const normalizedAvatarUrl = normalizePersistedImageUrl(input.avatarUrl ?? '');
  if (normalizedAvatarUrl.length > FIELD_LIMITS.avatarUrl.max) {
    throw new Error('L’image de ce salon dépasse la taille maximale autorisée.');
  }
  if (!isAllowedPersistedImageUrl(normalizedAvatarUrl)) {
    throw new Error(
      'L’adresse de l’image du salon est invalide. Importez une image ou collez un lien https://.'
    );
  }

  return {
    name,
    description,
    promptQuestion: clampString(input.promptQuestion, FIELD_LIMITS.salonPrompt.max),
    admissionRules: clampString(input.admissionRules, FIELD_LIMITS.salonAdmissionRules.max),
    visibility: input.visibility,
    ownerName: codePointLength(cleanOwnerName) >= 2 ? cleanOwnerName : 'Auteur',
    accentTone: input.accentTone,
    avatarUrl: normalizedAvatarUrl,
    minAge: sanitizeAgeRating(input.minAge),
  };
}

export async function createCustomSalon(
  _ownerId: string,
  ownerName: string,
  input: CustomSalonInput
): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('créer ce salon');
  const effectiveOwnerId = currentUser.uid;
  assertValidId(effectiveOwnerId, 'ownerId');
  const fields = buildValidatedSalonFields(input, ownerName);
  const salonId = generateSafeId('salon');
  const salonRef = doc(db, 'customSalons', salonId);
  const ownerMemberRef = doc(db, 'customSalons', salonId, 'members', effectiveOwnerId);
  const path = `customSalons/${salonId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    const batch = writeBatch(db);
    batch.set(salonRef, {
      salonId,
      ...fields,
      ownerId: effectiveOwnerId,
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(ownerMemberRef, {
      userId: effectiveOwnerId,
      salonId,
      salonOwnerId: effectiveOwnerId,
      userName: fields.ownerName,
      requestNote: '',
      status: 'approved',
      role: 'owner',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return salonId;
  });
}

export async function updateCustomSalon(
  salonId: string,
  ownerName: string,
  input: CustomSalonInput
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('modifier ce salon');
  assertValidId(salonId, 'salonId');
  const fields = buildValidatedSalonFields(input, ownerName);
  const path = `customSalons/${salonId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'customSalons', salonId), {
      ...fields,
      updatedAt: serverTimestamp(),
    })
  );
}

export async function deleteCustomSalon(salonId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce salon');
  assertValidId(salonId, 'salonId');
  const path = `customSalons/${salonId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'customSalons', salonId))
  );
}

export async function joinOrRequestCustomSalon(params: {
  salon: CustomSalon;
  userId: string;
  userName: string;
  requestNote?: string;
}): Promise<SalonMemberStatus> {
  const currentUser = await ensureFreshVerifiedAuthUser('rejoindre ce salon');
  const effectiveUserId = currentUser.uid;
  assertValidId(params.salon.salonId, 'salonId');
  assertValidId(effectiveUserId, 'userId');
  const cleanUserName = clampString(params.userName, FIELD_LIMITS.displayName.max);
  const safeUserName = cleanUserName.length >= 2 ? cleanUserName : 'Auteur';
  const cleanNote = clampString(params.requestNote ?? '', FIELD_LIMITS.salonRequestNote.max);

  const salonRef = doc(db, 'customSalons', params.salon.salonId);
  const memberRef = doc(db, 'customSalons', params.salon.salonId, 'members', effectiveUserId);
  const path = `customSalons/${params.salon.salonId}/members/${effectiveUserId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const existingSnap = await getDoc(memberRef);

    if (params.salon.visibility === 'public') {
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as SalonMember;
        if (existingData.status === 'approved') {
          return 'approved';
        }
        await deleteDoc(memberRef);
      }

      const batch = writeBatch(db);
      batch.set(memberRef, {
        userId: effectiveUserId,
        salonId: params.salon.salonId,
        salonOwnerId: params.salon.ownerId,
        userName: safeUserName,
        requestNote: cleanNote,
        status: 'approved',
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(salonRef, {
        memberCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return 'approved';
    }

    // Private salon admission request
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as SalonMember;
      if (existingData.status === 'approved') {
        return 'approved';
      }
      await updateDoc(memberRef, {
        status: 'pending',
        requestNote: cleanNote,
        userName: safeUserName,
        updatedAt: serverTimestamp(),
      });
      return 'pending';
    }

    await setDoc(memberRef, {
      userId: effectiveUserId,
      salonId: params.salon.salonId,
      salonOwnerId: params.salon.ownerId,
      userName: safeUserName,
      requestNote: cleanNote,
      status: 'pending',
      role: 'member',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return 'pending';
  });
}

export async function respondToSalonMemberRequest(params: {
  salonId: string;
  targetUserId: string;
  decision: 'approved' | 'rejected';
  previousStatus: SalonMemberStatus;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('gérer cette demande d’admission');
  assertValidId(params.salonId, 'salonId');
  assertValidId(params.targetUserId, 'targetUserId');
  const salonRef = doc(db, 'customSalons', params.salonId);
  const memberRef = doc(db, 'customSalons', params.salonId, 'members', params.targetUserId);
  const path = `customSalons/${params.salonId}/members/${params.targetUserId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, async () => {
    if (params.decision === 'approved' && params.previousStatus !== 'approved') {
      const batch = writeBatch(db);
      batch.update(memberRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(salonRef, {
        memberCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    if (params.decision === 'rejected' && params.previousStatus === 'approved') {
      const batch = writeBatch(db);
      batch.update(memberRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      batch.update(salonRef, {
        memberCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return;
    }

    await updateDoc(memberRef, {
      status: params.decision,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function leaveOrRemoveSalonMember(params: {
  salonId: string;
  targetUserId: string;
  wasApproved: boolean;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('quitter ou retirer ce membre du salon');
  assertValidId(params.salonId, 'salonId');
  assertValidId(params.targetUserId, 'targetUserId');
  const salonRef = doc(db, 'customSalons', params.salonId);
  const memberRef = doc(db, 'customSalons', params.salonId, 'members', params.targetUserId);
  const path = `customSalons/${params.salonId}/members/${params.targetUserId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, async () => {
    if (params.wasApproved) {
      const batch = writeBatch(db);
      batch.delete(memberRef);
      batch.update(salonRef, {
        memberCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await deleteDoc(memberRef);
    }
  });
}

const CUSTOM_SALON_STORIES_PAGE_SIZE = 30;
const CUSTOM_SALON_MESSAGES_PAGE_SIZE = 40;

export function subscribeToCustomSalonStories(
  salonId: string,
  salonVisibility: CustomSalonVisibility,
  onData: (stories: Story[], meta?: PaginationMeta) => void
): () => void {
  assertValidId(salonId, 'salonId');
  return subscribeWithOrderedFallback<Story>({
    path: 'stories',
    pageSize: CUSTOM_SALON_STORIES_PAGE_SIZE,
    buildOrderedQuery: () =>
      salonVisibility === 'private'
        ? query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('customSalonVisibility', '==', 'private'),
            orderBy('updatedAt', 'desc'),
            limit(CUSTOM_SALON_STORIES_PAGE_SIZE)
          )
        : query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('visibility', '==', 'public'),
            orderBy('updatedAt', 'desc'),
            limit(CUSTOM_SALON_STORIES_PAGE_SIZE)
          ),
    buildFallbackQuery: () =>
      salonVisibility === 'private'
        ? query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('customSalonVisibility', '==', 'private'),
            limit(CUSTOM_SALON_STORIES_PAGE_SIZE)
          )
        : query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('visibility', '==', 'public'),
            limit(CUSTOM_SALON_STORIES_PAGE_SIZE)
          ),
    sortFallback: (list) =>
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      ),
    onData,
  });
}

export async function fetchMoreCustomSalonStories(
  salonId: string,
  salonVisibility: CustomSalonVisibility,
  cursor: PaginationCursor,
  pageSize = CUSTOM_SALON_STORIES_PAGE_SIZE
): Promise<PaginatedResult<Story>> {
  if (!cursor || !ID_PATTERN.test(salonId)) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<Story>({
    path: 'stories',
    pageSize,
    buildQuery: () =>
      salonVisibility === 'private'
        ? query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('customSalonVisibility', '==', 'private'),
            orderBy('updatedAt', 'desc'),
            startAfter(cursor),
            limit(pageSize)
          )
        : query(
            collection(db, 'stories'),
            where('customSalonId', '==', salonId),
            where('visibility', '==', 'public'),
            orderBy('updatedAt', 'desc'),
            startAfter(cursor),
            limit(pageSize)
          ),
  });
}

export function subscribeToCustomSalonMessages(
  salonId: string,
  onData: (messages: CustomSalonMessage[], meta?: PaginationMeta) => void
): () => void {
  assertValidId(salonId, 'salonId');
  const path = `customSalons/${salonId}/messages`;
  return subscribeWithOrderedFallback<CustomSalonMessage>({
    path,
    pageSize: CUSTOM_SALON_MESSAGES_PAGE_SIZE,
    buildOrderedQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'messages'),
        where('salonId', '==', salonId),
        orderBy('createdAt', 'desc'),
        limit(CUSTOM_SALON_MESSAGES_PAGE_SIZE)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'messages'),
        where('salonId', '==', salonId),
        limit(CUSTOM_SALON_MESSAGES_PAGE_SIZE)
      ),
    mapItems: (list) => [...list].reverse(),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData,
  });
}

export async function fetchOlderCustomSalonMessages(
  salonId: string,
  cursor: PaginationCursor,
  pageSize = CUSTOM_SALON_MESSAGES_PAGE_SIZE
): Promise<PaginatedResult<CustomSalonMessage>> {
  if (!cursor || !ID_PATTERN.test(salonId)) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<CustomSalonMessage>({
    path: `customSalons/${salonId}/messages`,
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'customSalons', salonId, 'messages'),
        where('salonId', '==', salonId),
        orderBy('createdAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
    transform: (list) => [...list].reverse(),
  });
}

export async function sendCustomSalonMessage(params: {
  salonId: string;
  senderId: string;
  senderName: string;
  rawContent: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('envoyer ce message dans le salon');
  const effectiveSenderId = currentUser.uid;
  assertValidId(params.salonId, 'salonId');
  assertValidId(effectiveSenderId, 'senderId');

  const content = clampString(params.rawContent, FIELD_LIMITS.salonChatContent.max);
  if (codePointLength(content) < FIELD_LIMITS.salonChatContent.min) {
    throw new Error('Écrivez un message avant d’envoyer.');
  }

  const cleanName = clampString(params.senderName, FIELD_LIMITS.displayName.max);
  const messageId = generateSafeId('csmsg');
  const path = `customSalons/${params.salonId}/messages/${messageId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, () =>
    setDoc(doc(db, 'customSalons', params.salonId, 'messages', messageId), {
      messageId,
      salonId: params.salonId,
      senderId: effectiveSenderId,
      senderName: codePointLength(cleanName) >= 2 ? cleanName : 'Auteur',
      content,
      createdAt: serverTimestamp(),
    })
  );
}

export async function deleteCustomSalonMessage(
  salonId: string,
  messageId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce message du salon');
  assertValidId(salonId, 'salonId');
  assertValidId(messageId, 'messageId');
  const path = `customSalons/${salonId}/messages/${messageId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'customSalons', salonId, 'messages', messageId))
  );
}

// --- Salon Discussion Threads & Replies (Predefined & Custom Salons) ---

function getThreadsCollection(scope: SalonThreadScope, salonId: string) {
  return scope === 'predefined'
    ? collection(db, 'salons', salonId, 'threads')
    : collection(db, 'customSalons', salonId, 'threads');
}

function getThreadDocRef(scope: SalonThreadScope, salonId: string, threadId: string) {
  return scope === 'predefined'
    ? doc(db, 'salons', salonId, 'threads', threadId)
    : doc(db, 'customSalons', salonId, 'threads', threadId);
}

function getThreadRepliesCollection(scope: SalonThreadScope, salonId: string, threadId: string) {
  return scope === 'predefined'
    ? collection(db, 'salons', salonId, 'threads', threadId, 'replies')
    : collection(db, 'customSalons', salonId, 'threads', threadId, 'replies');
}

function getThreadReplyDocRef(
  scope: SalonThreadScope,
  salonId: string,
  threadId: string,
  replyId: string
) {
  return scope === 'predefined'
    ? doc(db, 'salons', salonId, 'threads', threadId, 'replies', replyId)
    : doc(db, 'customSalons', salonId, 'threads', threadId, 'replies', replyId);
}

export function subscribeToSalonThreads(
  scope: SalonThreadScope,
  salonId: string,
  onData: (threads: SalonThread[], meta?: PaginationMeta) => void
): () => void {
  assertValidId(salonId, 'salonId');
  const path = scope === 'predefined' ? `salons/${salonId}/threads` : `customSalons/${salonId}/threads`;
  const pageSize = 30;
  return subscribeWithOrderedFallback<SalonThread>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        getThreadsCollection(scope, salonId),
        where('salonScope', '==', scope),
        where('salonId', '==', salonId),
        orderBy('updatedAt', 'desc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        getThreadsCollection(scope, salonId),
        where('salonScope', '==', scope),
        where('salonId', '==', salonId),
        limit(pageSize)
      ),
    sortFallback: (list) =>
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      ),
    onData,
  });
}

export async function createSalonThread(params: {
  scope: SalonThreadScope;
  salonId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  minAge?: AgeRating;
  isMature?: boolean;
  matureReason?: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('créer ce fil de discussion');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(params.salonId, 'salonId');
  assertValidId(effectiveAuthorId, 'authorId');

  const title = clampString(params.title, FIELD_LIMITS.threadTitle.max);
  if (codePointLength(title) < FIELD_LIMITS.threadTitle.min) {
    throw new Error('Le titre du fil doit contenir au moins 4 caractères.');
  }
  const titleHygiene = checkLocalContentHygiene(title, {
    label: 'Le titre du fil',
    minWords: 1,
    strictSentenceQuality: false,
  });
  if (!titleHygiene.ok) {
    throw new Error(titleHygiene.reason);
  }

  const body = clampString(params.body, FIELD_LIMITS.threadBody.max);
  if (body.length > 0) {
    const bodyHygiene = checkLocalContentHygiene(body, {
      label: 'Le message d’ouverture',
      minWords: 2,
      strictSentenceQuality: true,
    });
    if (!bodyHygiene.ok) {
      throw new Error(bodyHygiene.reason);
    }
  }

  const cleanAuthor = clampString(params.authorName, FIELD_LIMITS.displayName.max);
  const authorName =
    codePointLength(cleanAuthor) >= FIELD_LIMITS.displayName.min ? cleanAuthor : 'Auteur';
  const threadId = generateSafeId('th');
  const minAge = sanitizeAgeRating(params.minAge);
  const isMature = Boolean(params.isMature || minAge >= 16);
  const matureReason = clampString(params.matureReason ?? '', FIELD_LIMITS.matureReason.max);
  const path =
    params.scope === 'predefined'
      ? `salons/${params.salonId}/threads/${threadId}`
      : `customSalons/${params.salonId}/threads/${threadId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(getThreadDocRef(params.scope, params.salonId, threadId), {
      threadId,
      salonScope: params.scope,
      salonId: params.salonId,
      authorId: effectiveAuthorId,
      authorName,
      title,
      body,
      minAge,
      isMature,
      matureReason,
      replyCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return threadId;
  });
}

export async function deleteSalonThread(
  scope: SalonThreadScope,
  salonId: string,
  threadId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce fil de discussion');
  assertValidId(salonId, 'salonId');
  assertValidId(threadId, 'threadId');
  const path =
    scope === 'predefined'
      ? `salons/${salonId}/threads/${threadId}`
      : `customSalons/${salonId}/threads/${threadId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(getThreadDocRef(scope, salonId, threadId))
  );
}

export function subscribeToSalonThreadReplies(
  scope: SalonThreadScope,
  salonId: string,
  threadId: string,
  onData: (replies: SalonThreadReply[], meta?: PaginationMeta) => void
): () => void {
  assertValidId(salonId, 'salonId');
  assertValidId(threadId, 'threadId');
  const path =
    scope === 'predefined'
      ? `salons/${salonId}/threads/${threadId}/replies`
      : `customSalons/${salonId}/threads/${threadId}/replies`;
  const pageSize = 60;
  return subscribeWithOrderedFallback<SalonThreadReply>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        getThreadRepliesCollection(scope, salonId, threadId),
        where('salonId', '==', salonId),
        where('threadId', '==', threadId),
        orderBy('createdAt', 'asc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        getThreadRepliesCollection(scope, salonId, threadId),
        where('salonId', '==', salonId),
        where('threadId', '==', threadId),
        limit(pageSize)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt)),
    onData,
  });
}

export async function addSalonThreadReply(params: {
  scope: SalonThreadScope;
  salonId: string;
  threadId: string;
  authorId: string;
  authorName: string;
  content: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('répondre à ce fil de discussion');
  const effectiveAuthorId = currentUser.uid;
  assertValidId(params.salonId, 'salonId');
  assertValidId(params.threadId, 'threadId');
  assertValidId(effectiveAuthorId, 'authorId');

  const content = clampString(params.content, FIELD_LIMITS.threadReply.max);
  if (codePointLength(content) < FIELD_LIMITS.threadReply.min) {
    throw new Error('Votre réponse doit contenir au moins 2 caractères.');
  }
  const hygiene = checkLocalContentHygiene(content, {
    label: 'Votre réponse',
    minWords: 1,
    strictSentenceQuality: true,
  });
  if (!hygiene.ok) {
    throw new Error(hygiene.reason);
  }

  const cleanAuthor = clampString(params.authorName, FIELD_LIMITS.displayName.max);
  const authorName =
    codePointLength(cleanAuthor) >= FIELD_LIMITS.displayName.min ? cleanAuthor : 'Auteur';
  const replyId = generateSafeId('rep');
  const threadRef = getThreadDocRef(params.scope, params.salonId, params.threadId);
  const replyRef = getThreadReplyDocRef(params.scope, params.salonId, params.threadId, replyId);
  const path =
    params.scope === 'predefined'
      ? `salons/${params.salonId}/threads/${params.threadId}/replies/${replyId}`
      : `customSalons/${params.salonId}/threads/${params.threadId}/replies/${replyId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const batch = writeBatch(db);
    batch.set(replyRef, {
      replyId,
      threadId: params.threadId,
      salonId: params.salonId,
      authorId: effectiveAuthorId,
      authorName,
      content,
      createdAt: serverTimestamp(),
    });
    batch.update(threadRef, {
      replyCount: increment(1),
      lastReplyId: replyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return replyId;
  });
}

export async function deleteSalonThreadReply(
  scope: SalonThreadScope,
  salonId: string,
  threadId: string,
  replyId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer cette réponse');
  assertValidId(salonId, 'salonId');
  assertValidId(threadId, 'threadId');
  assertValidId(replyId, 'replyId');
  const path =
    scope === 'predefined'
      ? `salons/${salonId}/threads/${threadId}/replies/${replyId}`
      : `customSalons/${salonId}/threads/${threadId}/replies/${replyId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(getThreadReplyDocRef(scope, salonId, threadId, replyId))
  );
}

// --- Bookmarks ("À lire plus tard") & Reposts ("Repartages") ---

function buildStorySnapshotFields(story: Story): {
  storyTitle: string;
  storyExcerpt: string;
  storyAuthorId: string;
  storyAuthorName: string;
  storyTheme: StoryThemeId;
  readingMinutes: number;
  customSalonId?: string;
  customSalonName?: string;
  storyScope?: StoryScope;
  storyFormat?: StoryFormat;
} {
  assertValidId(story.storyId, 'storyId');
  assertValidId(story.authorId, 'storyAuthorId');
  const cleanTitle = clampString(story.title, FIELD_LIMITS.title.max) || 'Récit';
  const cleanExcerpt = clampString(story.excerpt, FIELD_LIMITS.excerpt.max);
  const rawAuthor = story.isAnonymous
    ? 'Auteur anonyme'
    : clampString(story.authorName, FIELD_LIMITS.displayName.max);
  const cleanAuthor = rawAuthor.length >= FIELD_LIMITS.displayName.min ? rawAuthor : 'Auteur';
  const readingMinutes = Math.min(60, Math.max(1, Math.round(story.readingMinutes || 1)));

  const snapshot: {
    storyTitle: string;
    storyExcerpt: string;
    storyAuthorId: string;
    storyAuthorName: string;
    storyTheme: StoryThemeId;
    readingMinutes: number;
    customSalonId?: string;
    customSalonName?: string;
    storyScope?: StoryScope;
    storyFormat?: StoryFormat;
  } = {
    storyTitle: cleanTitle,
    storyExcerpt: cleanExcerpt,
    storyAuthorId: story.authorId,
    storyAuthorName: cleanAuthor,
    storyTheme: story.theme,
    readingMinutes,
  };

  if (story.customSalonId && ID_PATTERN.test(story.customSalonId)) {
    snapshot.customSalonId = story.customSalonId.slice(0, 128);
  }
  if (story.customSalonName && story.customSalonName.trim()) {
    snapshot.customSalonName = clampString(story.customSalonName, FIELD_LIMITS.salonName.max);
  }
  if (story.storyScope === 'salon' || story.storyScope === 'pelemele') {
    snapshot.storyScope = story.storyScope;
  }
  if (story.storyFormat === 'confession' || story.storyFormat === 'roman') {
    snapshot.storyFormat = story.storyFormat;
  }
  return snapshot;
}

export function subscribeToUserBookmarks(
  userId: string,
  onData: (bookmarks: StoryBookmark[]) => void
): () => void {
  assertValidId(userId, 'userId');
  const path = `users/${userId}/bookmarks`;
  const pageSize = 100;
  return subscribeWithOrderedFallback<StoryBookmark>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'users', userId, 'bookmarks'),
        where('userId', '==', userId),
        orderBy('createdAt', 'desc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'users', userId, 'bookmarks'),
        where('userId', '==', userId),
        limit(pageSize)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)),
    onData: (list) => onData(list),
  });
}

export async function toggleStoryBookmark(_userId: string, story: Story): Promise<boolean> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer ce récit');
  const effectiveUserId = currentUser.uid;
  assertValidId(effectiveUserId, 'userId');
  assertValidId(story.storyId, 'storyId');
  const path = `users/${effectiveUserId}/bookmarks/${story.storyId}`;
  const bookmarkRef = doc(db, 'users', effectiveUserId, 'bookmarks', story.storyId);

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const existing = await getDoc(bookmarkRef);
    if (existing.exists()) {
      await deleteDoc(bookmarkRef);
      return false;
    }
    const snapshotFields = buildStorySnapshotFields(story);
    await setDoc(bookmarkRef, {
      userId: effectiveUserId,
      storyId: story.storyId,
      ...snapshotFields,
      createdAt: serverTimestamp(),
    });
    return true;
  });
}

export async function removeStoryBookmark(userId: string, storyId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('retirer ce récit enregistré');
  assertValidId(userId, 'userId');
  assertValidId(storyId, 'storyId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez modifier que vos propres favoris.');
  }
  const path = `users/${userId}/bookmarks/${storyId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'users', userId, 'bookmarks', storyId))
  );
}

function sanitizeRepostAllowedViewerIds(
  rawIds: string[] | undefined,
  reposterId: string
): string[] {
  if (!Array.isArray(rawIds) || rawIds.length === 0) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of rawIds) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) continue;
    const trimmed = id.slice(0, 128);
    if (trimmed === reposterId || seen.has(trimmed)) continue;
    seen.add(trimmed);
    clean.push(trimmed);
    if (clean.length >= FIELD_LIMITS.repostAllowedViewersMax) break;
  }
  return clean;
}

export function subscribeToProfileReposts(
  memberId: string,
  viewerUserId: string | null,
  onData: (reposts: StoryRepost[]) => void
): () => void {
  assertValidId(memberId, 'memberId');
  const path = `publicProfiles/${memberId}/reposts`;
  const isOwner = Boolean(viewerUserId && viewerUserId === memberId);

  if (isOwner) {
    return subscribeWithOrderedFallback<StoryRepost>({
      path,
      pageSize: 40,
      buildOrderedQuery: () =>
        query(
          collection(db, 'publicProfiles', memberId, 'reposts'),
          where('reposterId', '==', memberId),
          orderBy('updatedAt', 'desc'),
          limit(40)
        ),
      buildFallbackQuery: () =>
        query(
          collection(db, 'publicProfiles', memberId, 'reposts'),
          where('reposterId', '==', memberId),
          limit(40)
        ),
      sortFallback: (list) =>
        list.sort(
          (a, b) =>
            toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
        ),
      onData: (list) => onData(list),
    });
  }

  const buckets = {
    public: [] as StoryRepost[],
    custom: [] as StoryRepost[],
    contactsExplicit: [] as StoryRepost[],
    contactsFollower: [] as StoryRepost[],
  };

  const emitMerged = () => {
    const byId = new Map<string, StoryRepost>();
    for (const item of [
      ...buckets.public,
      ...buckets.custom,
      ...buckets.contactsExplicit,
      ...buckets.contactsFollower,
    ]) {
      byId.set(item.repostId, item);
    }
    const merged = Array.from(byId.values());
    merged.sort(
      (a, b) =>
        toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
    );
    onData(merged);
  };

  const unsubs: Array<() => void> = [];

  unsubs.push(
    subscribeWithOrderedFallback<StoryRepost>({
      path,
      pageSize: 30,
      buildOrderedQuery: () =>
        query(
          collection(db, 'publicProfiles', memberId, 'reposts'),
          where('visibility', '==', 'public'),
          orderBy('updatedAt', 'desc'),
          limit(30)
        ),
      buildFallbackQuery: () =>
        query(
          collection(db, 'publicProfiles', memberId, 'reposts'),
          where('visibility', '==', 'public'),
          limit(30)
        ),
      onData: (list) => {
        buckets.public = list;
        emitMerged();
      },
    })
  );

  if (viewerUserId && ID_PATTERN.test(viewerUserId)) {
    unsubs.push(
      subscribeWithOrderedFallback<StoryRepost>({
        path,
        pageSize: 30,
        buildOrderedQuery: () =>
          query(
            collection(db, 'publicProfiles', memberId, 'reposts'),
            where('visibility', '==', 'custom'),
            where('allowedViewerIds', 'array-contains', viewerUserId),
            orderBy('updatedAt', 'desc'),
            limit(30)
          ),
        buildFallbackQuery: () =>
          query(
            collection(db, 'publicProfiles', memberId, 'reposts'),
            where('visibility', '==', 'custom'),
            where('allowedViewerIds', 'array-contains', viewerUserId),
            limit(30)
          ),
        onData: (list) => {
          buckets.custom = list;
          emitMerged();
        },
      })
    );

    unsubs.push(
      subscribeWithOrderedFallback<StoryRepost>({
        path,
        pageSize: 30,
        buildOrderedQuery: () =>
          query(
            collection(db, 'publicProfiles', memberId, 'reposts'),
            where('visibility', '==', 'contacts'),
            where('allowedViewerIds', 'array-contains', viewerUserId),
            orderBy('updatedAt', 'desc'),
            limit(30)
          ),
        buildFallbackQuery: () =>
          query(
            collection(db, 'publicProfiles', memberId, 'reposts'),
            where('visibility', '==', 'contacts'),
            where('allowedViewerIds', 'array-contains', viewerUserId),
            limit(30)
          ),
        onData: (list) => {
          buckets.contactsExplicit = list;
          emitMerged();
        },
      })
    );

    let unsubFollowerContacts: (() => void) | null = null;
    const followerLinkRef = doc(db, 'users', memberId, 'followerLinks', viewerUserId);
    const unsubFollowerLink = onSnapshot(
      followerLinkRef,
      (linkSnap) => {
        if (linkSnap.exists()) {
          if (!unsubFollowerContacts) {
            unsubFollowerContacts = onSnapshot(
              query(
                collection(db, 'publicProfiles', memberId, 'reposts'),
                where('visibility', '==', 'contacts'),
                limit(120)
              ),
              (snapshot) => {
                buckets.contactsFollower = snapshot.docs.map((d) => d.data() as StoryRepost);
                emitMerged();
              },
              (error) => {
                console.warn('Lecture repartages contacts différée:', error);
              }
            );
          }
        } else {
          if (unsubFollowerContacts) {
            unsubFollowerContacts();
            unsubFollowerContacts = null;
          }
          if (buckets.contactsFollower.length > 0) {
            buckets.contactsFollower = [];
            emitMerged();
          }
        }
      },
      () => {
        if (unsubFollowerContacts) {
          unsubFollowerContacts();
          unsubFollowerContacts = null;
        }
        buckets.contactsFollower = [];
      }
    );

    unsubs.push(() => {
      unsubFollowerLink();
      if (unsubFollowerContacts) {
        unsubFollowerContacts();
        unsubFollowerContacts = null;
      }
    });
  }

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function upsertStoryRepost(params: {
  userId: string;
  reposterName: string;
  story: Story;
  note: string;
  visibility: RepostVisibility;
  allowedViewerIds?: string[];
  favoriteContactIds?: string[];
}): Promise<RepostVisibility> {
  const currentUser = await ensureFreshVerifiedAuthUser('repartager ce récit');
  const effectiveUserId = currentUser.uid;
  assertValidId(effectiveUserId, 'userId');
  assertValidId(params.story.storyId, 'storyId');
  const path = `publicProfiles/${effectiveUserId}/reposts/${params.story.storyId}`;
  const repostRef = doc(db, 'publicProfiles', effectiveUserId, 'reposts', params.story.storyId);

  const isSourceRestricted =
    params.story.visibility !== 'public' || params.story.customSalonVisibility === 'private';
  const effectiveVisibility: RepostVisibility = isSourceRestricted ? 'private' : params.visibility;

  let effectiveAllowedViewerIds: string[] = [];
  if (effectiveVisibility === 'custom') {
    effectiveAllowedViewerIds = sanitizeRepostAllowedViewerIds(
      params.allowedViewerIds,
      effectiveUserId
    );
    if (effectiveAllowedViewerIds.length === 0) {
      throw new Error('Sélectionnez au moins un membre autorisé à voir ce repartage.');
    }
  } else if (effectiveVisibility === 'contacts') {
    effectiveAllowedViewerIds = sanitizeRepostAllowedViewerIds(
      params.allowedViewerIds ?? params.favoriteContactIds,
      effectiveUserId
    );
  }

  const rawReposter = clampString(params.reposterName, FIELD_LIMITS.displayName.max);
  const cleanReposter =
    codePointLength(rawReposter) >= FIELD_LIMITS.displayName.min ? rawReposter : 'Auteur';
  const cleanNote = clampString(params.note, FIELD_LIMITS.repostNote.max);

  await ensurePublicProfileReady(currentUser);
  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const existing = await getDoc(repostRef);
    if (existing.exists()) {
      await updateDoc(repostRef, {
        reposterName: cleanReposter,
        note: cleanNote,
        visibility: effectiveVisibility,
        allowedViewerIds: effectiveAllowedViewerIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      const snapshotFields = buildStorySnapshotFields(params.story);
      await setDoc(repostRef, {
        repostId: params.story.storyId,
        reposterId: effectiveUserId,
        reposterName: cleanReposter,
        storyId: params.story.storyId,
        ...snapshotFields,
        note: cleanNote,
        visibility: effectiveVisibility,
        allowedViewerIds: effectiveAllowedViewerIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return effectiveVisibility;
  });
}

export async function updateRepostVisibility(
  userId: string,
  storyId: string,
  nextVisibility: RepostVisibility,
  allowedViewerIds?: string[]
): Promise<RepostVisibility> {
  const currentUser = await ensureFreshVerifiedAuthUser('modifier la visibilité de ce repartage');
  const effectiveUserId = currentUser.uid;
  assertValidId(effectiveUserId, 'userId');
  assertValidId(storyId, 'storyId');
  if (userId && userId !== effectiveUserId) {
    throw new Error('Vous ne pouvez modifier que vos propres repartages.');
  }
  const path = `publicProfiles/${effectiveUserId}/reposts/${storyId}`;

  const cleanAllowedViewerIds =
    nextVisibility === 'custom' || nextVisibility === 'contacts'
      ? sanitizeRepostAllowedViewerIds(allowedViewerIds, effectiveUserId)
      : [];

  if (nextVisibility === 'custom' && cleanAllowedViewerIds.length === 0) {
    throw new Error('Sélectionnez au moins un membre autorisé à voir ce repartage.');
  }

  if (nextVisibility !== 'private') {
    let storySnap;
    try {
      storySnap = await getDoc(doc(db, 'stories', storyId));
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `stories/${storyId}`);
    }
    if (!storySnap.exists()) {
      throw new Error('Ce récit d’origine n’existe plus.');
    }
    const storyData = storySnap.data() as Partial<Story>;
    if (storyData.visibility !== 'public' || storyData.customSalonVisibility === 'private') {
      throw new Error(
        'Ce récit est privé ou provient d’un salon privé : son repartage reste uniquement privé.'
      );
    }
  }

  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'publicProfiles', effectiveUserId, 'reposts', storyId), {
      visibility: nextVisibility,
      allowedViewerIds: cleanAllowedViewerIds,
      updatedAt: serverTimestamp(),
    })
  );
  return nextVisibility;
}

export async function syncUserRepostsVisibility(
  userId: string,
  nextVisibility: StoryVisibility
): Promise<{ updated: number; keptPrivate: number }> {
  const currentUser = await ensureFreshVerifiedAuthUser('mettre à jour vos repartages');
  const effectiveUserId = currentUser.uid;
  assertValidId(effectiveUserId, 'userId');
  if (userId && userId !== effectiveUserId) {
    throw new Error('Vous ne pouvez modifier que vos propres repartages.');
  }
  const path = `publicProfiles/${effectiveUserId}/reposts`;
  return runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, async () => {
    const snap = await getDocs(
      query(
        collection(db, 'publicProfiles', effectiveUserId, 'reposts'),
        where('reposterId', '==', effectiveUserId),
        limit(120)
      )
    );
    // Preserve deliberate 'contacts' and 'custom' audience reposts when toggling general profile privacy
    const docsToProcess = snap.docs.filter((d) => {
      const data = d.data() as StoryRepost;
      return (data.visibility === 'public' || data.visibility === 'private') && data.visibility !== nextVisibility;
    });

    if (docsToProcess.length === 0) {
      return { updated: 0, keptPrivate: 0 };
    }

    let keptPrivate = 0;
    const updatableIds: string[] = [];

    if (nextVisibility === 'private') {
      for (const d of docsToProcess) {
        updatableIds.push(d.id);
      }
    } else {
      const checks = await Promise.all(
        docsToProcess.map(async (d) => {
          const data = d.data() as StoryRepost;
          try {
            const storySnap = await getDoc(doc(db, 'stories', data.storyId));
            if (!storySnap.exists()) return { id: d.id, allowed: false };
            const s = storySnap.data() as Partial<Story>;
            const allowed = s.visibility === 'public' && s.customSalonVisibility !== 'private';
            return { id: d.id, allowed };
          } catch {
            return { id: d.id, allowed: false };
          }
        })
      );
      for (const item of checks) {
        if (item.allowed) updatableIds.push(item.id);
        else keptPrivate += 1;
      }
    }

    if (updatableIds.length > 0) {
      const batch = writeBatch(db);
      for (const id of updatableIds) {
        batch.update(doc(db, 'publicProfiles', effectiveUserId, 'reposts', id), {
          visibility: nextVisibility,
          allowedViewerIds: [],
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    return { updated: updatableIds.length, keptPrivate };
  });
}

export async function deleteStoryRepost(userId: string, storyId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce repartage');
  assertValidId(userId, 'userId');
  assertValidId(storyId, 'storyId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez supprimer que vos propres repartages.');
  }
  const path = `publicProfiles/${userId}/reposts/${storyId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'publicProfiles', userId, 'reposts', storyId))
  );
}

// --- Favorite Quotes / Story Highlights ("Citations favorites") ---

export function subscribeToUserQuotes(
  userId: string,
  onData: (quotes: StoryQuote[]) => void
): () => void {
  assertValidId(userId, 'userId');
  const path = `users/${userId}/quotes`;
  const pageSize = 100;
  return subscribeWithOrderedFallback<StoryQuote>({
    path,
    pageSize,
    buildOrderedQuery: () =>
      query(
        collection(db, 'users', userId, 'quotes'),
        where('userId', '==', userId),
        orderBy('createdAt', 'desc'),
        limit(pageSize)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'users', userId, 'quotes'),
        where('userId', '==', userId),
        limit(pageSize)
      ),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)),
    onData: (list) => onData(list),
  });
}

export async function createStoryQuote(params: {
  userId: string;
  story: Story;
  chapterNumber: number;
  chapterTitle?: string;
  paragraphIndex: number;
  quoteText: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer cette citation');
  const effectiveUserId = currentUser.uid;
  assertValidId(effectiveUserId, 'userId');
  assertValidId(params.story.storyId, 'storyId');

  const normalizedQuote = clampString(
    params.quoteText.replace(/\s+/g, ' '),
    FIELD_LIMITS.quoteText.max
  );
  if (codePointLength(normalizedQuote) < FIELD_LIMITS.quoteText.min) {
    throw new Error('Sélectionnez au moins quelques mots pour enregistrer une citation.');
  }

  const chapterNumber = Math.min(500, Math.max(1, Math.round(params.chapterNumber || 1)));
  const paragraphIndex = Math.min(5000, Math.max(0, Math.round(params.paragraphIndex || 0)));

  const quoteRef = doc(collection(db, 'users', effectiveUserId, 'quotes'));
  const quoteId = quoteRef.id;
  const path = `users/${effectiveUserId}/quotes/${quoteId}`;

  const snapshotFields = buildStorySnapshotFields(params.story);
  const payload: Record<string, unknown> = {
    quoteId,
    userId: effectiveUserId,
    storyId: params.story.storyId,
    chapterNumber,
    paragraphIndex,
    quoteText: normalizedQuote,
    storyTitle: snapshotFields.storyTitle,
    storyAuthorId: snapshotFields.storyAuthorId,
    storyAuthorName: snapshotFields.storyAuthorName,
    storyTheme: snapshotFields.storyTheme,
    createdAt: serverTimestamp(),
  };

  if (snapshotFields.customSalonId) {
    payload.customSalonId = snapshotFields.customSalonId;
  }
  if (snapshotFields.customSalonName) {
    payload.customSalonName = snapshotFields.customSalonName;
  }
  if (snapshotFields.storyScope) {
    payload.storyScope = snapshotFields.storyScope;
  }
  if (snapshotFields.storyFormat) {
    payload.storyFormat = snapshotFields.storyFormat;
  }
  const cleanChapterTitle = params.chapterTitle
    ? clampString(params.chapterTitle, FIELD_LIMITS.chapterTitle.max)
    : '';
  if (cleanChapterTitle) {
    payload.chapterTitle = cleanChapterTitle;
  }

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(quoteRef, payload);
    return quoteId;
  });
}

export async function deleteStoryQuote(userId: string, quoteId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer cette citation');
  assertValidId(userId, 'userId');
  assertValidId(quoteId, 'quoteId');
  if (currentUser.uid !== userId) {
    throw new Error('Vous ne pouvez supprimer que vos propres citations.');
  }
  const path = `users/${userId}/quotes/${quoteId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'users', userId, 'quotes', quoteId))
  );
}

// --- User Relationships ("Bloquer" & "Pas intéressé") ---

export function subscribeToUserRelationships(
  userId: string,
  onData: (relationships: UserRelationship[]) => void
): () => void {
  assertValidId(userId, 'userId');
  const path = `users/${userId}/relationships`;
  const q = query(
    collection(db, 'users', userId, 'relationships'),
    where('ownerId', '==', userId),
    limit(250)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as UserRelationship);
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function upsertUserRelationship(params: {
  ownerId: string;
  targetUserId: string;
  targetName: string;
  relation: UserRelationshipKind;
  reason?: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer cette préférence');
  const effectiveOwnerId = currentUser.uid;
  assertValidId(effectiveOwnerId, 'ownerId');
  assertValidId(params.targetUserId, 'targetUserId');
  if (effectiveOwnerId === params.targetUserId) {
    throw new Error('Vous ne pouvez pas appliquer cette préférence à vous-même.');
  }

  const rawName = clampString(params.targetName, FIELD_LIMITS.displayName.max);
  const targetName = rawName.length >= FIELD_LIMITS.displayName.min ? rawName : 'Membre';
  const reason = clampString(params.reason ?? '', FIELD_LIMITS.relationshipReason.max);
  const relRef = doc(db, 'users', effectiveOwnerId, 'relationships', params.targetUserId);
  const path = `users/${effectiveOwnerId}/relationships/${params.targetUserId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const existing = await getDoc(relRef);
    if (existing.exists()) {
      await updateDoc(relRef, {
        targetName,
        relation: params.relation,
        reason,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(relRef, {
        ownerId: effectiveOwnerId,
        targetUserId: params.targetUserId,
        targetName,
        relation: params.relation,
        reason,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function removeUserRelationship(
  ownerId: string,
  targetUserId: string
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('retirer cette préférence');
  assertValidId(ownerId, 'ownerId');
  assertValidId(targetUserId, 'targetUserId');
  if (currentUser.uid !== ownerId) {
    throw new Error('Vous ne pouvez modifier que vos propres préférences.');
  }
  const path = `users/${ownerId}/relationships/${targetUserId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'users', ownerId, 'relationships', targetUserId))
  );
}

// --- Favorite Authors ("Auteurs favoris" for the personalized "Pour vous" feed) ---

export function subscribeToFavoriteAuthors(
  userId: string,
  onData: (authors: FavoriteAuthor[]) => void
): () => void {
  assertValidId(userId, 'userId');
  const path = `users/${userId}/favoriteAuthors`;
  const q = query(
    collection(db, 'users', userId, 'favoriteAuthors'),
    where('ownerId', '==', userId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as FavoriteAuthor);
      list.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function toggleFavoriteAuthor(
  ownerId: string,
  authorId: string,
  authorName: string
): Promise<boolean> {
  const currentUser = await ensureFreshVerifiedAuthUser('suivre ou ne plus suivre cet auteur');
  const effectiveOwnerId = currentUser.uid;
  assertValidId(effectiveOwnerId, 'ownerId');
  assertValidId(authorId, 'authorId');
  if (ownerId && ownerId !== effectiveOwnerId) {
    throw new Error('Vous ne pouvez modifier que votre propre liste d’auteurs favoris.');
  }
  if (effectiveOwnerId === authorId) {
    throw new Error('Vous ne pouvez pas vous ajouter vous-même en auteur favori.');
  }
  const path = `users/${effectiveOwnerId}/favoriteAuthors/${authorId}`;
  const favRef = doc(db, 'users', effectiveOwnerId, 'favoriteAuthors', authorId);
  const followerLinkRef = doc(db, 'users', authorId, 'followerLinks', effectiveOwnerId);

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const [existing, existingLink] = await Promise.all([
      getDoc(favRef),
      getDoc(followerLinkRef).catch(() => null),
    ]);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(favRef);
      if (existingLink?.exists()) {
        batch.delete(followerLinkRef);
      }
      await batch.commit();
      return false;
    }
    const rawName = clampString(authorName, FIELD_LIMITS.displayName.max);
    const cleanName = rawName.length >= FIELD_LIMITS.displayName.min ? rawName : 'Auteur';
    batch.set(favRef, {
      ownerId: effectiveOwnerId,
      authorId,
      authorName: cleanName,
      createdAt: serverTimestamp(),
    });
    if (!existingLink?.exists()) {
      batch.set(followerLinkRef, {
        followerId: effectiveOwnerId,
        targetUserId: authorId,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return true;
  });
}

export async function removeFavoriteAuthor(
  ownerId: string,
  authorId: string
): Promise<void> {
  assertValidId(ownerId, 'ownerId');
  assertValidId(authorId, 'authorId');
  const path = `users/${ownerId}/favoriteAuthors/${authorId}`;
  const favRef = doc(db, 'users', ownerId, 'favoriteAuthors', authorId);
  const followerLinkRef = doc(db, 'users', authorId, 'followerLinks', ownerId);
  try {
    const existingLink = await getDoc(followerLinkRef).catch(() => null);
    const batch = writeBatch(db);
    batch.delete(favRef);
    if (existingLink?.exists()) {
      batch.delete(followerLinkRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncUserFollowerLinks(
  userId: string,
  favoriteAuthors: FavoriteAuthor[]
): Promise<void> {
  assertValidId(userId, 'userId');
  if (!favoriteAuthors.length) return;
  const targets = favoriteAuthors
    .map((a) => a.authorId)
    .filter((id) => ID_PATTERN.test(id) && id !== userId);
  if (targets.length === 0) return;

  try {
    const checks = await Promise.all(
      targets.map(async (targetId) => {
        try {
          const linkSnap = await getDoc(doc(db, 'users', targetId, 'followerLinks', userId));
          return linkSnap.exists() ? null : targetId;
        } catch {
          return null;
        }
      })
    );
    const missing = checks.filter((id): id is string => Boolean(id));
    if (missing.length === 0) return;

    const batch = writeBatch(db);
    for (const targetId of missing) {
      batch.set(doc(db, 'users', targetId, 'followerLinks', userId), {
        followerId: userId,
        targetUserId: targetId,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch {
    // Non-fatal background sync for legacy follows
  }
}

// --- Moderation Reporting & Case Study Workflow ---

const MODERATION_CASES_PAGE_SIZE = 40;

export function subscribeToMyModerationCases(
  reporterId: string,
  onData: (cases: ModerationCase[], meta?: PaginationMeta) => void
): () => void {
  assertValidId(reporterId, 'reporterId');
  return subscribeWithOrderedFallback<ModerationCase>({
    path: 'moderationCases',
    pageSize: 30,
    buildOrderedQuery: () =>
      query(
        collection(db, 'moderationCases'),
        where('reporterId', '==', reporterId),
        orderBy('updatedAt', 'desc'),
        limit(30)
      ),
    buildFallbackQuery: () =>
      query(
        collection(db, 'moderationCases'),
        where('reporterId', '==', reporterId),
        limit(30)
      ),
    sortFallback: (list) =>
      list.sort(
        (a, b) =>
          toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
      ),
    onData,
  });
}

export function subscribeToAllModerationCases(
  onData: (cases: ModerationCase[], meta?: PaginationMeta) => void
): () => void {
  const path = 'moderationCases';
  const q = query(
    collection(db, 'moderationCases'),
    orderBy('updatedAt', 'desc'),
    limit(MODERATION_CASES_PAGE_SIZE)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as ModerationCase);
      const lastDoc =
        snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
      onData(list, {
        lastDoc,
        hasMore: snapshot.docs.length >= MODERATION_CASES_PAGE_SIZE,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function fetchMoreAllModerationCases(
  cursor: PaginationCursor,
  pageSize = MODERATION_CASES_PAGE_SIZE
): Promise<PaginatedResult<ModerationCase>> {
  if (!cursor) return { items: [], lastDoc: null, hasMore: false };
  return fetchMorePaginatedDocs<ModerationCase>({
    path: 'moderationCases',
    pageSize,
    buildQuery: () =>
      query(
        collection(db, 'moderationCases'),
        orderBy('updatedAt', 'desc'),
        startAfter(cursor),
        limit(pageSize)
      ),
  });
}

export function subscribeToPendingModerationCasesCount(
  onCount: (count: number) => void
): () => void {
  const path = 'moderationCases';
  let activeUnsub = () => {};
  let disposed = false;

  const start = (ordered: boolean) => {
    const q = ordered
      ? query(
          collection(db, path),
          where('status', 'in', ['open', 'under_review']),
          orderBy('updatedAt', 'desc'),
          limit(30)
        )
      : query(
          collection(db, path),
          where('status', 'in', ['open', 'under_review']),
          limit(30)
        );
    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        onCount(snapshot.size);
      },
      (error) => {
        if (ordered && isMissingIndexError(error) && !disposed) {
          start(false);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  };

  start(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

function sanitizeModerationAiAnalysis(raw: ModerationAiAnalysis): ModerationAiAnalysis {
  const verdict =
    raw.verdict === 'outrage_confirme' ||
    raw.verdict === 'incertain_a_verifier' ||
    raw.verdict === 'aucun_outrage'
      ? raw.verdict
      : 'incertain_a_verifier';
  const recommendedAction =
    raw.recommendedAction === 'avertir' ||
    raw.recommendedAction === 'examen_manuel' ||
    raw.recommendedAction === 'classer'
      ? raw.recommendedAction
      : 'examen_manuel';
  const suggestedGravity =
    raw.suggestedGravity === 'aucune' ||
    raw.suggestedGravity === 'moderee' ||
    raw.suggestedGravity === 'grave' ||
    raw.suggestedGravity === 'critique'
      ? raw.suggestedGravity
      : 'aucune';
  const confidenceNum = Number(raw.confidencePercent);
  const confidencePercent = Number.isFinite(confidenceNum)
    ? Math.max(0, Math.min(100, Math.round(confidenceNum)))
    : 50;

  return {
    analyzedAtIso: clampString(raw.analyzedAtIso || new Date().toISOString(), 40),
    model: clampString(raw.model || 'gemini-4-hydrogen', 60),
    verdict,
    confidencePercent,
    recommendedAction,
    suggestedGravity,
    suggestedCriteria: Array.isArray(raw.suggestedCriteria)
      ? raw.suggestedCriteria
          .map((c) => clampString(String(c), 80))
          .filter(Boolean)
          .slice(0, 6)
      : [],
    summary: clampString(raw.summary || '', 1000),
    suggestedDecisionReason: clampString(raw.suggestedDecisionReason || '', 800),
    needsAdminIntervention: Boolean(raw.needsAdminIntervention),
    interventionReason: clampString(raw.interventionReason || '', 400),
  };
}

export async function requestModerationAiAnalysis(params: {
  targetType: ModerationTargetType;
  category: ModerationReportCategory;
  targetUserName: string;
  targetExcerpt: string;
  description: string;
}): Promise<ModerationAiAnalysis> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Connexion requise pour analyser ce signalement par IA.');
  }

  const idToken = await currentUser.getIdToken();
  const resp = await fetch('/api/moderation/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      targetType: params.targetType,
      category: params.category,
      targetUserName: params.targetUserName,
      targetExcerpt: params.targetExcerpt,
      description: params.description,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const contentType = resp.headers.get('content-type') || '';
  const rawText = await resp.text();
  if (!contentType.includes('application/json') && rawText.trimStart().startsWith('<')) {
    throw new Error(
      'Le service IA du serveur (/api/moderation/analyze) n’est pas actif sur cet hébergement statique.'
    );
  }

  let parsed: { analysis?: ModerationAiAnalysis; error?: string } = {};
  try {
    parsed = JSON.parse(rawText) as { analysis?: ModerationAiAnalysis; error?: string };
  } catch {
    throw new Error('Réponse invalide reçue du service de modération IA.');
  }

  if (!resp.ok || !parsed.analysis) {
    throw new Error(parsed.error || 'Analyse IA indisponible pour le moment.');
  }

  return sanitizeModerationAiAnalysis(parsed.analysis);
}

export async function runAutomatedContentBotGuard(params: {
  kind: ContentGuardKind;
  title?: string;
  text: string;
  declaredMinAge?: AgeRating;
  isMature?: boolean;
  allowAdultBypass?: boolean;
}): Promise<ContentGuardVerdict> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Connexion requise pour publier.');
  }

  const isInteractiveShort =
    params.kind === 'echo' || params.kind === 'chat' || params.kind === 'reply';
  const allowAdultBypass = Boolean(params.allowAdultBypass);
  const recommendedMinAgeFallback: AgeRating = allowAdultBypass
    ? 18
    : sanitizeAgeRating(params.declaredMinAge);
  const buildFallbackVerdict = (): ContentGuardVerdict => ({
    allowed: true,
    blockedReason: '',
    botNotice: '',
    isMature: Boolean(allowAdultBypass || params.isMature || recommendedMinAgeFallback >= 16),
    recommendedMinAge: recommendedMinAgeFallback,
    matureReason: '',
    qualityIssue: false,
    model: 'local-hygiene',
  });

  let idToken = '';
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    return buildFallbackVerdict();
  }
  if (!idToken) {
    return buildFallbackVerdict();
  }

  let resp: Response;
  try {
    resp = await fetch('/api/moderation/guard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        kind: params.kind,
        title: params.title ?? '',
        text: params.text,
        declaredMinAge: allowAdultBypass ? 18 : (params.declaredMinAge ?? 0),
        declaredMature: Boolean(allowAdultBypass || params.isMature),
        allowAdultBypass,
      }),
      signal: AbortSignal.timeout(isInteractiveShort ? 6000 : 12000),
    });
  } catch {
    // Le bot ou le réseau est indisponible : on ne bloque pas la publication,
    // la charte locale (checkLocalContentHygiene) a déjà filtré le texte.
    return buildFallbackVerdict();
  }

  const contentType = resp.headers.get('content-type') || '';
  const rawText = await resp.text().catch(() => '');
  if (!contentType.includes('application/json') && rawText.trimStart().startsWith('<')) {
    return buildFallbackVerdict();
  }

  let parsed: { verdict?: ContentGuardVerdict; error?: string } = {};
  try {
    parsed = JSON.parse(rawText) as { verdict?: ContentGuardVerdict; error?: string };
  } catch {
    return buildFallbackVerdict();
  }

  if (!resp.ok || !parsed.verdict) {
    if (resp.status === 403 && !currentUser.emailVerified) {
      throw new Error(
        parsed.error || 'Veuillez vérifier votre adresse e-mail avant de publier.'
      );
    }
    if (resp.status === 400 && parsed.error) {
      throw new Error(parsed.error);
    }
    // Bot indisponible (404/405/429/5xx/verdict absent) : bascule transparente sans bloquer.
    return buildFallbackVerdict();
  }

  const raw = parsed.verdict;
  const recommendedMinAge = sanitizeAgeRating(raw.recommendedMinAge);
  return {
    allowed: Boolean(raw.allowed),
    blockedReason: clampString(raw.blockedReason || '', 400),
    botNotice: clampString(raw.botNotice || '', 300),
    isMature: Boolean(raw.isMature || recommendedMinAge >= 16),
    recommendedMinAge,
    matureReason: clampString(raw.matureReason || '', FIELD_LIMITS.matureReason.max),
    qualityIssue: Boolean(raw.qualityIssue),
    model: clampString(raw.model || 'gemini-3.1-flash-lite', 60),
  };
}

export async function submitModerationCase(params: {
  reporterId: string;
  reporterName: string;
  targetUserId: string;
  targetUserName: string;
  targetType: ModerationTargetType;
  targetId: string;
  targetContextId?: string;
  targetExcerpt: string;
  category: ModerationReportCategory;
  description: string;
  aiAnalysis?: ModerationAiAnalysis;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('envoyer ce signalement');
  const effectiveReporterId = currentUser.uid;
  assertValidId(effectiveReporterId, 'reporterId');
  assertValidId(params.targetUserId, 'targetUserId');
  assertValidId(params.targetId, 'targetId');

  if (effectiveReporterId === params.targetUserId) {
    throw new Error('Vous ne pouvez pas signaler votre propre compte.');
  }

  const description = clampString(params.description, FIELD_LIMITS.moderationDescription.max);
  if (description.length < FIELD_LIMITS.moderationDescription.min) {
    throw new Error('Décrivez les faits ou propos en au moins 10 caractères.');
  }

  const rawReporter = clampString(params.reporterName, FIELD_LIMITS.displayName.max);
  const reporterName = rawReporter.length >= FIELD_LIMITS.displayName.min ? rawReporter : 'Membre';
  const rawTarget = clampString(params.targetUserName, FIELD_LIMITS.displayName.max);
  const targetUserName = rawTarget.length >= FIELD_LIMITS.displayName.min ? rawTarget : 'Membre';
  const targetExcerpt = clampString(params.targetExcerpt, FIELD_LIMITS.moderationExcerpt.max);
  const rawContext = (params.targetContextId || params.targetId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const targetContextId = (rawContext || 'global').slice(0, 128);

  const caseId = generateSafeId('case');
  const path = `moderationCases/${caseId}`;

  const payload: Record<string, unknown> = {
    caseId,
    reporterId: effectiveReporterId,
    reporterName,
    targetUserId: params.targetUserId,
    targetUserName,
    targetType: params.targetType,
    targetId: params.targetId,
    targetContextId,
    targetExcerpt,
    category: params.category,
    description,
    status: 'open',
    reviewStep: 'recu',
    evaluationCriteria: [],
    gravityLevel: 'aucune',
    caseNotes: '',
    decisionReason: '',
    warningIssued: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.aiAnalysis) {
    payload.aiAnalysis = sanitizeModerationAiAnalysis(params.aiAnalysis);
  }

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(doc(db, 'moderationCases', caseId), payload);
    return caseId;
  });
}

export async function saveModerationCaseAiAnalysis(
  caseId: string,
  aiAnalysis: ModerationAiAnalysis
): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer cette analyse IA');
  assertValidId(caseId, 'caseId');
  const path = `moderationCases/${caseId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'moderationCases', caseId), {
      aiAnalysis: sanitizeModerationAiAnalysis(aiAnalysis),
      updatedAt: serverTimestamp(),
    })
  );
}

export async function updateModerationCaseStudy(params: {
  caseId: string;
  reviewStep: ModerationReviewStep;
  evaluationCriteria: string[];
  gravityLevel: ModerationGravityLevel;
  caseNotes: string;
  reviewerId: string;
  reviewerName: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('mettre à jour ce dossier de modération');
  const effectiveReviewerId = currentUser.uid;
  assertValidId(params.caseId, 'caseId');
  assertValidId(effectiveReviewerId, 'reviewerId');

  const rawReviewer = clampString(params.reviewerName, FIELD_LIMITS.displayName.max);
  const reviewerName = rawReviewer.length >= FIELD_LIMITS.displayName.min ? rawReviewer : 'Modérateur';
  const safeCriteria = params.evaluationCriteria
    .map((c) => clampString(c, 80))
    .filter(Boolean)
    .slice(0, 6);
  const caseNotes = clampString(params.caseNotes, FIELD_LIMITS.moderationNotes.max);

  const path = `moderationCases/${params.caseId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'moderationCases', params.caseId), {
      status: 'under_review',
      reviewStep: params.reviewStep === 'decision_prise' ? 'evaluation_gravite' : params.reviewStep,
      evaluationCriteria: safeCriteria,
      gravityLevel: params.gravityLevel,
      caseNotes,
      reviewerId: effectiveReviewerId,
      reviewerName,
      updatedAt: serverTimestamp(),
    })
  );
}

export async function resolveModerationCaseWithWarning(params: {
  moderationCase: ModerationCase;
  severity: WarningSeverity;
  evaluationCriteria: string[];
  caseNotes: string;
  decisionReason: string;
  reviewerId: string;
  reviewerName: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('émettre cet avertissement');
  const effectiveReviewerId = currentUser.uid;
  assertValidId(params.moderationCase.caseId, 'caseId');
  assertValidId(effectiveReviewerId, 'reviewerId');

  const decisionReason = clampString(
    params.decisionReason,
    FIELD_LIMITS.moderationDecisionReason.max
  );
  if (decisionReason.length < FIELD_LIMITS.moderationDecisionReason.min) {
    throw new Error(
      'Rédigez une justification claire de l’acte outrageant (au moins 10 caractères).'
    );
  }

  const rawReviewer = clampString(params.reviewerName, FIELD_LIMITS.displayName.max);
  const reviewerName = rawReviewer.length >= FIELD_LIMITS.displayName.min ? rawReviewer : 'Modérateur';
  const safeCriteria = params.evaluationCriteria
    .map((c) => clampString(c, 80))
    .filter(Boolean)
    .slice(0, 6);
  const caseNotes = clampString(params.caseNotes, FIELD_LIMITS.moderationNotes.max);

  const warningId = generateSafeId('warn');
  const caseRef = doc(db, 'moderationCases', params.moderationCase.caseId);
  const warningRef = doc(db, 'warnings', warningId);
  const path = `warnings/${warningId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    const batch = writeBatch(db);
    batch.set(warningRef, {
      warningId,
      caseId: params.moderationCase.caseId,
      targetUserId: params.moderationCase.targetUserId,
      targetUserName: params.moderationCase.targetUserName,
      category: params.moderationCase.category,
      severity: params.severity,
      justification: decisionReason,
      excerptSnapshot: clampString(
        params.moderationCase.targetExcerpt,
        FIELD_LIMITS.moderationExcerpt.max
      ),
      issuedById: effectiveReviewerId,
      issuedByName: reviewerName,
      acknowledged: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(caseRef, {
      status: 'resolved_warned',
      reviewStep: 'decision_prise',
      evaluationCriteria: safeCriteria,
      gravityLevel: params.severity,
      caseNotes,
      decisionReason,
      warningIssued: true,
      warningId,
      reviewerId: effectiveReviewerId,
      reviewerName,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return warningId;
  });
}

export async function dismissModerationCase(params: {
  moderationCase: ModerationCase;
  evaluationCriteria: string[];
  caseNotes: string;
  decisionReason: string;
  reviewerId: string;
  reviewerName: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('classer ce signalement');
  const effectiveReviewerId = currentUser.uid;
  assertValidId(params.moderationCase.caseId, 'caseId');
  assertValidId(effectiveReviewerId, 'reviewerId');

  const decisionReason = clampString(
    params.decisionReason,
    FIELD_LIMITS.moderationDecisionReason.max
  );
  if (decisionReason.length < FIELD_LIMITS.moderationDecisionReason.min) {
    throw new Error('Précisez le motif du classement en au moins 10 caractères.');
  }

  const rawReviewer = clampString(params.reviewerName, FIELD_LIMITS.displayName.max);
  const reviewerName = rawReviewer.length >= FIELD_LIMITS.displayName.min ? rawReviewer : 'Modérateur';
  const safeCriteria = params.evaluationCriteria
    .map((c) => clampString(c, 80))
    .filter(Boolean)
    .slice(0, 6);
  const caseNotes = clampString(params.caseNotes, FIELD_LIMITS.moderationNotes.max);

  const path = `moderationCases/${params.moderationCase.caseId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'moderationCases', params.moderationCase.caseId), {
      status: 'resolved_dismissed',
      reviewStep: 'decision_prise',
      evaluationCriteria: safeCriteria,
      gravityLevel: 'aucune',
      caseNotes,
      decisionReason,
      reviewerId: effectiveReviewerId,
      reviewerName,
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
}

export function subscribeToUserWarnings(
  userId: string,
  onData: (warnings: MemberWarning[]) => void
): () => void {
  assertValidId(userId, 'userId');
  return subscribeWithOrderedFallback<MemberWarning>({
    path: 'warnings',
    pageSize: 30,
    buildOrderedQuery: () =>
      query(
        collection(db, 'warnings'),
        where('targetUserId', '==', userId),
        orderBy('createdAt', 'desc'),
        limit(30)
      ),
    buildFallbackQuery: () =>
      query(collection(db, 'warnings'), where('targetUserId', '==', userId), limit(30)),
    sortFallback: (list) => list.sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt)),
    onData: (list) => onData(list),
  });
}

export function subscribeToAllWarnings(onData: (warnings: MemberWarning[]) => void): () => void {
  const path = 'warnings';
  const q = query(collection(db, 'warnings'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => d.data() as MemberWarning));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function acknowledgeUserWarning(warningId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('confirmer la lecture de cet avertissement');
  assertValidId(warningId, 'warningId');
  const path = `warnings/${warningId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'warnings', warningId), {
      acknowledged: true,
      acknowledgedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
}

// --- Mobile App Distribution (GitHub Releases & Actions APK Links) ---

const GITHUB_REPO_URL_PATTERN = /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

export function normalizeGitHubRepoUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const match = trimmed.match(/^https:\/\/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+?)(?:\.git)?(?:\/.*)?$/i);
  if (!match) {
    return trimmed;
  }
  const normalized = `https://github.com/${match[1]}/${match[2]}`;
  return normalized.slice(0, FIELD_LIMITS.githubRepoUrl.max);
}

export function isValidGitHubRepoUrl(url: string): boolean {
  return (
    url.length >= FIELD_LIMITS.githubRepoUrl.min &&
    url.length <= FIELD_LIMITS.githubRepoUrl.max &&
    GITHUB_REPO_URL_PATTERN.test(url)
  );
}

export function subscribeToMobileDistributionConfig(
  onData: (config: MobileDistributionConfig | null) => void
): () => void {
  const path = 'appConfig/mobileDistribution';
  return onSnapshot(
    doc(db, 'appConfig', 'mobileDistribution'),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as MobileDistributionConfig);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveMobileDistributionConfig(params: {
  githubRepoUrl: string;
  updatedBy: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('enregistrer le lien de distribution mobile');
  const effectiveUpdatedBy = currentUser.uid;
  assertValidId(effectiveUpdatedBy, 'updatedBy');
  const normalized = normalizeGitHubRepoUrl(params.githubRepoUrl);
  if (!isValidGitHubRepoUrl(normalized)) {
    throw new Error(
      'Entrez une URL GitHub valide au format https://github.com/utilisateur/depot'
    );
  }

  const path = 'appConfig/mobileDistribution';
  return runVerifiedMutationWithRetry(currentUser, OperationType.WRITE, path, async () => {
    await setDoc(doc(db, 'appConfig', 'mobileDistribution'), {
      githubRepoUrl: normalized,
      updatedBy: effectiveUpdatedBy,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  });
}

export async function clearMobileDistributionConfig(): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('effacer la configuration mobile');
  const path = 'appConfig/mobileDistribution';
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'appConfig', 'mobileDistribution'))
  );
}

