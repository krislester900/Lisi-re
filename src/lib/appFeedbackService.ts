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
  AppFeedbackCategory,
  AppFeedbackReport,
  AppFeedbackStatus,
  FIELD_LIMITS,
  ID_PATTERN,
} from '../types/story';

const APP_FEEDBACK_CATEGORIES: AppFeedbackCategory[] = [
  'bug',
  'amelioration',
  'audio_lecture',
  'interface',
  'autre',
];

const APP_FEEDBACK_STATUSES: AppFeedbackStatus[] = [
  'nouveau',
  'en_etude',
  'planifie',
  'resolu',
  'ferme',
];

export const APP_FEEDBACK_AREA_OPTIONS = [
  'Général',
  'Salons & lecture',
  'Audio & musiques',
  'Confessions & repartages',
  'Profil & messagerie',
  'Paramètres & notifications',
  'Mobile / PWA',
] as const;

export const APP_FEEDBACK_CATEGORY_META: Record<
  AppFeedbackCategory,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  bug: {
    label: 'Signaler un bug',
    shortLabel: 'Bug',
    badgeClass:
      'border-red-200 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200',
  },
  amelioration: {
    label: 'Suggérer une amélioration',
    shortLabel: 'Idée',
    badgeClass:
      'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200',
  },
  audio_lecture: {
    label: 'Lecture audio & musique',
    shortLabel: 'Audio',
    badgeClass:
      'border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/40 text-[#1B365D] dark:text-sky-200',
  },
  interface: {
    label: 'Design & navigation',
    shortLabel: 'Interface',
    badgeClass:
      'border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200',
  },
  autre: {
    label: 'Autre retour',
    shortLabel: 'Autre',
    badgeClass:
      'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200',
  },
};

export const APP_FEEDBACK_STATUS_META: Record<
  AppFeedbackStatus,
  {
    label: string;
    badgeClass: string;
  }
> = {
  nouveau: {
    label: 'Nouveau',
    badgeClass:
      'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200',
  },
  en_etude: {
    label: 'À l’étude',
    badgeClass:
      'border-[#CBD6E6] dark:border-sky-800 bg-[#F3F6FA] dark:bg-sky-950/40 text-[#1B365D] dark:text-sky-200',
  },
  planifie: {
    label: 'Planifié',
    badgeClass:
      'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200',
  },
  resolu: {
    label: 'Résolu',
    badgeClass:
      'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200',
  },
  ferme: {
    label: 'Clôturé',
    badgeClass:
      'border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300',
  },
};

function clampStr(value: string, max: number): string {
  return value.trim().slice(0, max);
}

function toMs(ts: Timestamp | null | undefined): number {
  if (!ts) return 0;
  return typeof ts.toMillis === 'function' ? ts.toMillis() : 0;
}

function generateReportId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `rep_${Date.now().toString(36)}_${rand}`;
}

export function buildSafeAppContext(): string {
  if (typeof window === 'undefined') return 'Web';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;
  const mode = isStandalone ? 'App installée (PWA)' : 'Navigateur web';
  const width = window.innerWidth;
  const formFactor = width < 640 ? 'Mobile' : width < 1024 ? 'Tablette' : 'Ordinateur';
  return `${mode} · ${formFactor} (${width}px)`.slice(0, FIELD_LIMITS.feedbackContext.max);
}

function sortReports(list: AppFeedbackReport[], prioritizeNew: boolean): AppFeedbackReport[] {
  return [...list].sort((a, b) => {
    if (prioritizeNew) {
      const aNew = a.status === 'nouveau' ? 1 : 0;
      const bNew = b.status === 'nouveau' ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;
    }
    return toMs(b.createdAt || b.updatedAt) - toMs(a.createdAt || a.updatedAt);
  });
}

function isMissingIndexError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  if (code === 'failed-precondition') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('requires an index');
}

export function subscribeToMyAppFeedbackReports(
  userId: string,
  onData: (reports: AppFeedbackReport[]) => void
): () => void {
  if (!ID_PATTERN.test(userId)) {
    onData([]);
    return () => {};
  }
  const path = 'appReports';
  let activeUnsub = () => {};
  let disposed = false;

  const subscribe = (useOrderBy: boolean) => {
    const q = useOrderBy
      ? query(
          collection(db, path),
          where('reporterId', '==', userId),
          orderBy('createdAt', 'desc'),
          limit(30)
        )
      : query(collection(db, path), where('reporterId', '==', userId), limit(30));

    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as AppFeedbackReport);
        onData(sortReports(list, false));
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

export function subscribeToAllAppFeedbackReports(
  onData: (reports: AppFeedbackReport[]) => void
): () => void {
  const path = 'appReports';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as AppFeedbackReport);
      onData(sortReports(list, true));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToNewAppFeedbackBadgeCount(
  onCount: (count: number) => void
): () => void {
  const path = 'appReports';
  let activeUnsub = () => {};
  let disposed = false;

  const subscribe = (useOrderBy: boolean) => {
    const q = useOrderBy
      ? query(
          collection(db, path),
          where('status', '==', 'nouveau'),
          orderBy('createdAt', 'desc'),
          limit(25)
        )
      : query(collection(db, path), where('status', '==', 'nouveau'), limit(25));
    activeUnsub = onSnapshot(
      q,
      (snapshot) => {
        onCount(snapshot.size);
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

export async function submitAppFeedbackReport(params: {
  reporterId: string;
  reporterName: string;
  category: AppFeedbackCategory;
  area: string;
  title: string;
  description: string;
  appContext?: string;
}): Promise<string> {
  const currentUser = await ensureFreshVerifiedAuthUser('envoyer ce retour sur l’application');
  const effectiveReporterId = currentUser.uid;
  if (!ID_PATTERN.test(effectiveReporterId)) {
    throw new Error('Identifiant utilisateur invalide.');
  }
  const category = APP_FEEDBACK_CATEGORIES.includes(params.category)
    ? params.category
    : 'amelioration';
  const cleanName = clampStr(params.reporterName, FIELD_LIMITS.displayName.max);
  const reporterName = cleanName.length >= 2 ? cleanName : 'Membre';
  const area = clampStr(params.area || 'Général', FIELD_LIMITS.feedbackArea.max);
  const title = clampStr(params.title, FIELD_LIMITS.feedbackTitle.max);
  if (title.length < FIELD_LIMITS.feedbackTitle.min) {
    throw new Error('Le titre du retour doit contenir au moins 3 caractères.');
  }
  const description = clampStr(params.description, FIELD_LIMITS.feedbackDescription.max);
  if (description.length < FIELD_LIMITS.feedbackDescription.min) {
    throw new Error('Décrivez votre retour en au moins 10 caractères pour nous aider à agir.');
  }
  const appContext = clampStr(
    params.appContext ?? buildSafeAppContext(),
    FIELD_LIMITS.feedbackContext.max
  );

  const reportId = generateReportId();
  const path = `appReports/${reportId}`;

  return runVerifiedMutationWithRetry(currentUser, OperationType.CREATE, path, async () => {
    await setDoc(doc(db, 'appReports', reportId), {
      reportId,
      reporterId: effectiveReporterId,
      reporterName,
      category,
      area,
      title,
      description,
      appContext,
      status: 'nouveau',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reportId;
  });
}

export async function updateAppFeedbackReport(params: {
  reportId: string;
  status: AppFeedbackStatus;
  adminNote: string;
  reviewedByName: string;
}): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('mettre à jour ce retour');
  if (!ID_PATTERN.test(params.reportId)) {
    throw new Error('Identifiant de retour invalide.');
  }
  const status = APP_FEEDBACK_STATUSES.includes(params.status) ? params.status : 'en_etude';
  const adminNote = clampStr(params.adminNote, FIELD_LIMITS.feedbackAdminNote.max);
  const cleanReviewer = clampStr(params.reviewedByName, FIELD_LIMITS.displayName.max);
  const reviewedByName = cleanReviewer.length >= 2 ? cleanReviewer : 'Équipe Lisière';
  const path = `appReports/${params.reportId}`;

  await runVerifiedMutationWithRetry(currentUser, OperationType.UPDATE, path, () =>
    updateDoc(doc(db, 'appReports', params.reportId), {
      status,
      adminNote,
      reviewedByName,
      updatedAt: serverTimestamp(),
    })
  );
}

export async function deleteAppFeedbackReport(reportId: string): Promise<void> {
  const currentUser = await ensureFreshVerifiedAuthUser('supprimer ce retour');
  if (!ID_PATTERN.test(reportId)) {
    throw new Error('Identifiant de retour invalide.');
  }
  const path = `appReports/${reportId}`;
  await runVerifiedMutationWithRetry(currentUser, OperationType.DELETE, path, () =>
    deleteDoc(doc(db, 'appReports', reportId))
  );
}
