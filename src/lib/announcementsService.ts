import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreErrors';
import { ensureFreshVerifiedAuthUser, runVerifiedMutationWithRetry } from './storyService';
import {
  AnnouncementCategory,
  AppAnnouncement,
  FIELD_LIMITS,
  ID_PATTERN,
  MemberWelcome,
} from '../types/story';

const ANNOUNCEMENT_CATEGORIES: AnnouncementCategory[] = [
  'nouveaute',
  'amelioration',
  'correctif',
  'annonce',
];

export const ANNOUNCEMENT_CATEGORY_META: Record<
  AnnouncementCategory,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  nouveaute: {
    label: 'Nouveauté',
    shortLabel: 'Nouveautés',
    badgeClass:
      'border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/40 text-[#1B365D] dark:text-sky-200',
  },
  amelioration: {
    label: 'Amélioration',
    shortLabel: 'Améliorations',
    badgeClass:
      'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200',
  },
  correctif: {
    label: 'Correctif',
    shortLabel: 'Correctifs',
    badgeClass:
      'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200',
  },
  annonce: {
    label: 'Annonce',
    shortLabel: 'Annonces',
    badgeClass:
      'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200',
  },
};

function clampStr(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function toMs(ts: Timestamp | null | undefined): number {
  if (!ts) return 0;
  return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
}

function generateAnnouncementId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `ann_${Date.now().toString(36)}_${rand}`;
}

export function sanitizeAnnouncementHighlights(rawHighlights: string[]): string[] {
  return rawHighlights
    .map((line) => line.replace(/^[-•*]\s*/, '').trim().slice(0, FIELD_LIMITS.announcementHighlightMaxLen))
    .filter((line) => line.length >= 1)
    .slice(0, FIELD_LIMITS.announcementHighlightsMax);
}

function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'failed-precondition') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('requires an index');
}

export function subscribeToAppAnnouncements(
  onData: (announcements: AppAnnouncement[]) => void
): () => void {
  const path = 'appAnnouncements';
  let activeUnsub = () => {};
  let disposed = false;

  const subscribe = (useOrderBy: boolean) => {
    const q = useOrderBy
      ? query(
          collection(db, path),
          where('category', 'in', ANNOUNCEMENT_CATEGORIES),
          orderBy('createdAt', 'desc'),
          limit(30)
        )
      : query(
          collection(db, path),
          where('category', 'in', ANNOUNCEMENT_CATEGORIES),
          limit(30)
        );
    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as AppAnnouncement);
        list.sort((a, b) => {
          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
            return a.isPinned ? -1 : 1;
          }
          return toMs(b.createdAt || b.updatedAt) - toMs(a.createdAt || a.updatedAt);
        });
        onData(list);
      },
      (error) => {
        if (useOrderBy && isMissingIndexError(error) && !disposed) {
          subscribe(false);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  };

  subscribe(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

export interface AppAnnouncementInput {
  versionLabel: string;
  category: AnnouncementCategory;
  title: string;
  summary: string;
  highlights: string[];
  isPinned: boolean;
}

function validateAnnouncementInput(input: AppAnnouncementInput) {
  const category = ANNOUNCEMENT_CATEGORIES.includes(input.category)
    ? input.category
    : 'nouveaute';
  const versionLabel = clampStr(
    input.versionLabel,
    FIELD_LIMITS.announcementVersionLabel.max
  );
  const title = clampStr(input.title, FIELD_LIMITS.announcementTitle.max);
  if (title.length < FIELD_LIMITS.announcementTitle.min) {
    throw new Error('Le titre de l’annonce doit contenir au moins 3 caractères.');
  }
  const summary = clampStr(input.summary, FIELD_LIMITS.announcementSummary.max);
  if (summary.length < FIELD_LIMITS.announcementSummary.min) {
    throw new Error('Le message de mise à jour doit contenir au moins 10 caractères.');
  }
  const highlights = sanitizeAnnouncementHighlights(input.highlights);
  return {
    versionLabel,
    category,
    title,
    summary,
    highlights,
    isPinned: Boolean(input.isPinned),
  };
}

export async function createAppAnnouncement(params: {
  authorId: string;
  authorName: string;
  input: AppAnnouncementInput;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('publier cette annonce officielle');
  const effectiveAuthorId = currentUser.uid;
  if (!ID_PATTERN.test(effectiveAuthorId)) {
    throw new Error('Identifiant administrateur invalide.');
  }
  const fields = validateAnnouncementInput(params.input);
  const cleanAuthor = clampStr(params.authorName, FIELD_LIMITS.displayName.max);
  const authorName = cleanAuthor.length >= 2 ? cleanAuthor : 'Administrateur';
  const announcementId = generateAnnouncementId();
  const path = `appAnnouncements/${announcementId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(doc(db, 'appAnnouncements', announcementId), {
      announcementId,
      ...fields,
      authorId: effectiveAuthorId,
      authorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return announcementId;
  });
}

export async function updateAppAnnouncement(params: {
  announcementId: string;
  input: AppAnnouncementInput;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('modifier cette annonce officielle');
  if (!ID_PATTERN.test(params.announcementId)) {
    throw new Error('Identifiant d’annonce invalide.');
  }
  const fields = validateAnnouncementInput(params.input);
  const path = `appAnnouncements/${params.announcementId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'appAnnouncements', params.announcementId), {
      ...fields,
      updatedAt: serverTimestamp(),
    })
  );
}

export async function deleteAppAnnouncement(announcementId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer cette annonce officielle');
  if (!ID_PATTERN.test(announcementId)) {
    throw new Error('Identifiant d’annonce invalide.');
  }
  const path = `appAnnouncements/${announcementId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'appAnnouncements', announcementId))
  );
}

const SEEN_STORAGE_PREFIX = 'lisiere_announcements_seen_';

export function readLastSeenAnnouncementMs(userId?: string | null): number {
  if (!userId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(`${SEEN_STORAGE_PREFIX}${userId}`);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function markAnnouncementsSeenNow(
  userId: string | null | undefined,
  latestAnnouncementMs?: number
): number {
  const markMs = Math.max(Date.now(), latestAnnouncementMs ?? 0);
  if (!userId || typeof window === 'undefined') return markMs;
  try {
    window.localStorage.setItem(`${SEEN_STORAGE_PREFIX}${userId}`, String(markMs));
  } catch {
    // Ignore storage errors
  }
  return markMs;
}

export function getAnnouncementTimestampMs(item: AppAnnouncement): number {
  return Math.max(toMs(item.createdAt), toMs(item.updatedAt));
}

export function getUnreadAnnouncementsCount(
  announcements: AppAnnouncement[],
  lastSeenMs: number,
  welcomes: MemberWelcome[] = []
): number {
  const unreadAnn = announcements.filter(
    (a) => getAnnouncementTimestampMs(a) > lastSeenMs
  ).length;
  const unreadWelcomes = welcomes.filter(
    (w) => getWelcomeTimestampMs(w) > lastSeenMs
  ).length;
  return unreadAnn + unreadWelcomes;
}

export function getWelcomeTimestampMs(item: MemberWelcome): number {
  return Math.max(toMs(item.createdAt), toMs(item.updatedAt));
}

export function subscribeToMemberWelcomes(
  onData: (welcomes: MemberWelcome[]) => void
): () => void {
  const path = 'memberWelcomes';
  let activeUnsub = () => {};
  let disposed = false;

  const subscribe = (useOrderBy: boolean) => {
    const q = useOrderBy
      ? query(
          collection(db, path),
          where('isPublic', '==', true),
          orderBy('createdAt', 'desc'),
          limit(20)
        )
      : query(
          collection(db, path),
          where('isPublic', '==', true),
          limit(20)
        );
    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as MemberWelcome);
        list.sort((a, b) => toMs(b.createdAt || b.updatedAt) - toMs(a.createdAt || a.updatedAt));
        onData(list);
      },
      (error) => {
        if (useOrderBy && isMissingIndexError(error) && !disposed) {
          subscribe(false);
          return;
        }
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  };

  subscribe(true);
  return () => {
    disposed = true;
    activeUnsub();
  };
}

const DISMISSED_WELCOME_PREFIX = 'lisiere_dismissed_welcome_';

export function readDismissedWelcomeKey(viewerId?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(`${DISMISSED_WELCOME_PREFIX}${viewerId || 'guest'}`) || '';
  } catch {
    return '';
  }
}

export function writeDismissedWelcomeKey(
  viewerId: string | null | undefined,
  welcomeKey: string
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${DISMISSED_WELCOME_PREFIX}${viewerId || 'guest'}`, welcomeKey);
  } catch {
    // Ignore storage errors
  }
}
