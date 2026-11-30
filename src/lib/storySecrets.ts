import { PassageReactionEmotion, Story } from '../types/story';

const UNLOCKED_RIDDLES_STORAGE_KEY = 'lisiere_unlocked_riddle_stories_v1';

export function normalizeRiddleAnswer(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`\-_/.,;:!?()[\]{}«»"“”\s]+/g, ' ')
    .trim();
}

export async function hashRiddleAnswer(raw: string): Promise<string> {
  const normalized = normalizeRiddleAnswer(raw);
  if (!normalized) return '';
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Le chiffrement local du navigateur est indisponible.');
  }
  const bytes = new TextEncoder().encode(`lisiere_riddle_v1:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyRiddleAnswer(
  rawAttempt: string,
  expectedHash?: string | null
): Promise<boolean> {
  if (!expectedHash) return true;
  const attemptHash = await hashRiddleAnswer(rawAttempt);
  if (!attemptHash) return false;
  return attemptHash === expectedHash.toLowerCase();
}

export function getUnlockedRiddleStoryIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(UNLOCKED_RIDDLES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string' && id.length > 0));
  } catch {
    return new Set();
  }
}

export function markRiddleStoryUnlocked(storyId: string): Set<string> {
  const current = getUnlockedRiddleStoryIds();
  if (!storyId) return current;
  current.add(storyId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        UNLOCKED_RIDDLES_STORAGE_KEY,
        JSON.stringify(Array.from(current).slice(-250))
      );
    } catch {
      // Ignore storage quota errors
    }
  }
  return current;
}

export function formatCapsuleCountdown(unlockDate: Date, nowMs = Date.now()): string {
  const diffMs = unlockDate.getTime() - nowMs;
  if (diffMs <= 0) return 'Ouverture imminente';

  const totalMinutes = Math.ceil(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) {
    return hours > 0 ? `Dans ${days} j ${hours} h` : `Dans ${days} j`;
  }
  if (hours >= 1) {
    return minutes > 0 ? `Dans ${hours} h ${minutes} min` : `Dans ${hours} h`;
  }
  return `Dans ${Math.max(1, minutes)} min`;
}

export function formatCapsuleUnlockDate(unlockDate: Date): string {
  return unlockDate.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface StoryCapsuleState {
  hasCapsule: boolean;
  hasRiddle: boolean;
  isTimeLocked: boolean;
  isRiddleLocked: boolean;
  isLockedForViewer: boolean;
  isAuthorBypass: boolean;
  unlockDate: Date | null;
  countdownLabel: string;
  unlockDateLabel: string;
  teaserLabel: string;
}

export function getStoryCapsuleState(
  story: Pick<
    Story,
    'storyId' | 'authorId' | 'capsuleUnlockAt' | 'riddleQuestion' | 'riddleAnswerHash'
  >,
  currentUserId?: string | null,
  unlockedRiddleIds?: Set<string>,
  nowMs = Date.now()
): StoryCapsuleState {
  const unlockMs = story.capsuleUnlockAt ? story.capsuleUnlockAt.toMillis() : null;
  const unlockDate = unlockMs !== null ? new Date(unlockMs) : null;
  const hasCapsule = unlockMs !== null;
  const isTimeLocked = unlockMs !== null && unlockMs > nowMs;

  const hasRiddle = Boolean(
    story.riddleAnswerHash && story.riddleAnswerHash.trim().length === 64 && story.riddleQuestion?.trim()
  );
  const unlockedSet = unlockedRiddleIds ?? getUnlockedRiddleStoryIds();
  const isRiddleSolvedLocally = unlockedSet.has(story.storyId);
  const isRiddleLocked = hasRiddle && !isRiddleSolvedLocally;

  const isAuthor = Boolean(currentUserId && story.authorId === currentUserId);
  const isLockedForViewer = !isAuthor && (isTimeLocked || isRiddleLocked);

  const countdownLabel = unlockDate && isTimeLocked ? formatCapsuleCountdown(unlockDate, nowMs) : '';
  const unlockDateLabel = unlockDate ? formatCapsuleUnlockDate(unlockDate) : '';

  let teaserLabel = '';
  if (isTimeLocked && isRiddleLocked) {
    teaserLabel = `Capsule scellée (${countdownLabel}) & énigme secrète — l’aperçu est masqué jusqu’à l’ouverture.`;
  } else if (isTimeLocked) {
    teaserLabel = `Capsule temporelle scellée · Ouverture le ${unlockDateLabel}.`;
  } else if (isRiddleLocked) {
    teaserLabel = `Message secret protégé par énigme : « ${story.riddleQuestion?.trim()} »`;
  }

  return {
    hasCapsule,
    hasRiddle,
    isTimeLocked,
    isRiddleLocked,
    isLockedForViewer,
    isAuthorBypass: isAuthor && (isTimeLocked || isRiddleLocked),
    unlockDate,
    countdownLabel,
    unlockDateLabel,
    teaserLabel,
  };
}

export interface PassageEmotionMeta {
  id: PassageReactionEmotion;
  label: string;
  shortLabel: string;
  glyph: string;
  chipClass: string;
}

export const PASSAGE_EMOTIONS: PassageEmotionMeta[] = [
  {
    id: 'touche',
    label: 'Touché(e)',
    shortLabel: 'Touché',
    glyph: '♥',
    chipClass:
      'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200',
  },
  {
    id: 'frisson',
    label: 'Frisson',
    shortLabel: 'Frisson',
    glyph: '✦',
    chipClass:
      'border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200',
  },
  {
    id: 'sourire',
    label: 'Sourire',
    shortLabel: 'Sourire',
    glyph: '☺',
    chipClass:
      'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200',
  },
  {
    id: 'etonne',
    label: 'Étonné(e)',
    shortLabel: 'Étonné',
    glyph: '◈',
    chipClass:
      'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200',
  },
  {
    id: 'profond',
    label: 'Profond',
    shortLabel: 'Profond',
    glyph: '❧',
    chipClass:
      'border-stone-300 dark:border-slate-700 bg-stone-100 dark:bg-slate-800 text-stone-800 dark:text-slate-200',
  },
];

export const PASSAGE_EMOTION_MAP: Record<PassageReactionEmotion, PassageEmotionMeta> =
  PASSAGE_EMOTIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<PassageReactionEmotion, PassageEmotionMeta>
  );
