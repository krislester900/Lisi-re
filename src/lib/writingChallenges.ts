import { Story } from '../types/story';

const STREAK_PAUSE_STORAGE_KEY = 'lisiere_writing_streak_paused_v1';

export interface ExpressWritingChallenge {
  id: string;
  place: string;
  object: string;
  constraint: string;
  openingLine: string;
}

const PLACES = [
  'Une gare presque vide sous la pluie',
  'Un café qui ferme ses volets avant minuit',
  'Le palier d’un immeuble silencieux',
  'Une bibliothèque municipale un mardi matin',
  'Un banc face au port au petit jour',
  'L’arrière-cuisine d’une boulangerie',
  'Un train de nuit entre deux villes',
  'Un grenier oublié depuis dix ans',
  'La salle d’attente d’un cabinet calme',
  'Une passerelle au-dessus du fleuve',
];

const OBJECTS = [
  'une clé sans étiquette',
  'un ticket de caisse plié en quatre',
  'une enveloppe jamais postée',
  'une tasse ébréchée',
  'un carnet à couverture grise',
  'une montre arrêtée à 18 h 12',
  'une photographie cornée',
  'un parapluie oublié',
  'une lettre rédigée au crayon à papier',
  'un vieux billet de train',
];

const CONSTRAINTS = [
  'Glisser une couleur précise sans jamais écrire son nom.',
  'Faire commencer deux paragraphes par un bruit ou un silence.',
  'Évoquer un souvenir d’enfance en moins de trois phrases.',
  'Ne poser qu’une seule question dans tout le texte.',
  'Laisser un non-dit entre deux personnages.',
  'Décrire une main ou un geste pour révéler une émotion.',
  'Terminer le passage sur une décision prise en silence.',
  'Relier le décor extérieur à un sentiment intérieur.',
];

const OPENING_LINES = [
  'Je n’avais pas prévu de revenir ici, mais l’objet était encore sur la table.',
  'Personne n’a remarqué l’heure exacte à laquelle tout a changé.',
  'Il aura fallu trois hivers avant que j’ose rouvrir cette page.',
  'À cette heure-là, même les bruits de la ville semblent hésiter.',
  'Ce que je m’apprête à écrire n’a jamais tenu dans une conversation.',
  'Pendant longtemps, j’ai cru que le silence suffirait à tout effacer.',
];

export function drawExpressWritingChallenge(previousId?: string): ExpressWritingChallenge {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const place = pick(PLACES);
    const object = pick(OBJECTS);
    const constraint = pick(CONSTRAINTS);
    const openingLine = pick(OPENING_LINES);
    const id = `${place.slice(0, 8)}-${object.slice(0, 8)}-${constraint.slice(0, 8)}`;
    if (id !== previousId) {
      return { id, place, object, constraint, openingLine };
    }
  }
  return {
    id: `challenge_${Date.now()}`,
    place: PLACES[0],
    object: OBJECTS[0],
    constraint: CONSTRAINTS[0],
    openingLine: OPENING_LINES[0],
  };
}

export function getWritingStreakPausePreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STREAK_PAUSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWritingStreakPausePreference(paused: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STREAK_PAUSE_STORAGE_KEY, paused ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export interface SoloWritingStreakSummary {
  currentStreakDays: number;
  bestStreakDays: number;
  activeDaysCount: number;
  wroteToday: boolean;
  isPaused: boolean;
}

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayKeyToEpochDay(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function computeSoloWritingStreak(
  stories: Story[],
  isPaused: boolean,
  now = new Date()
): SoloWritingStreakSummary {
  const dayKeys = new Set<string>();
  stories.forEach((story) => {
    const ts = story.createdAt || story.updatedAt;
    if (!ts) return;
    dayKeys.add(toLocalDayKey(ts.toDate()));
  });

  if (dayKeys.size === 0) {
    return {
      currentStreakDays: 0,
      bestStreakDays: 0,
      activeDaysCount: 0,
      wroteToday: false,
      isPaused,
    };
  }

  const sortedEpochDays = Array.from(dayKeys)
    .map(dayKeyToEpochDay)
    .sort((a, b) => a - b);

  let bestStreak = 1;
  let running = 1;
  for (let i = 1; i < sortedEpochDays.length; i += 1) {
    if (sortedEpochDays[i] === sortedEpochDays[i - 1] + 1) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 1;
    }
  }

  const todayKey = toLocalDayKey(now);
  const todayEpoch = dayKeyToEpochDay(todayKey);
  const wroteToday = dayKeys.has(todayKey);
  const latestEpoch = sortedEpochDays[sortedEpochDays.length - 1];

  // Count consecutive days ending at latestEpoch
  let tailStreak = 1;
  for (let i = sortedEpochDays.length - 2; i >= 0; i -= 1) {
    if (sortedEpochDays[i + 1] - sortedEpochDays[i] === 1) {
      tailStreak += 1;
    } else {
      break;
    }
  }

  const daysSinceLatest = todayEpoch - latestEpoch;
  // In Pause Mode, the streak is preserved gently without penalty until the author writes again.
  const currentStreakDays = isPaused || daysSinceLatest <= 1 ? tailStreak : 0;

  return {
    currentStreakDays,
    bestStreakDays: bestStreak,
    activeDaysCount: dayKeys.size,
    wroteToday,
    isPaused,
  };
}
