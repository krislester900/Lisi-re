import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  AudioLines,
  CarFront,
  Eye,
  Headphones,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';

export type AudioReadingFormat = 'story' | 'complete' | 'audiodescription';

export type VoiceProfileId = 'conteur' | 'douce' | 'grave' | 'dynamique';

export interface VoiceProfileDefinition {
  id: VoiceProfileId;
  label: string;
  tone: string;
  description: string;
  pitch: number;
  rateMultiplier: number;
  preferredKeywords: string[];
}

export const VOICE_PROFILES: readonly VoiceProfileDefinition[] = [
  {
    id: 'conteur',
    label: 'Conteur',
    tone: 'Chaleureuse',
    description: 'Timbre posé et naturel, équilibré pour les récits et romans.',
    pitch: 0.98,
    rateMultiplier: 1.0,
    preferredKeywords: ['natural', 'wavenet', 'neural', 'google français', 'aurelie', 'julie', 'thomas'],
  },
  {
    id: 'douce',
    label: 'Douce',
    tone: 'Apaisante',
    description: 'Voix feutrée et claire, idéale le soir ou pour une écoute sereine.',
    pitch: 1.1,
    rateMultiplier: 0.95,
    preferredKeywords: ['female', 'femme', 'amélie', 'amelie', 'denise', 'celine', 'céline', 'audrey', 'hortense', 'léa', 'lea', 'marie', 'claire', 'sylvie', 'virginie', 'fr-ca'],
  },
  {
    id: 'grave',
    label: 'Grave',
    tone: 'Posée',
    description: 'Timbre profond et calme, confortable sur de longs trajets en voiture.',
    pitch: 0.84,
    rateMultiplier: 0.97,
    preferredKeywords: ['male', 'homme', 'thomas', 'paul', 'henri', 'nicolas', 'daniel', 'alain', 'jacques', 'mathieu', 'remy', 'rémy'],
  },
  {
    id: 'dynamique',
    label: 'Claire',
    tone: 'Rythmée',
    description: 'Articulation vive et précise pour rester attentif sur la route.',
    pitch: 1.04,
    rateMultiplier: 1.06,
    preferredKeywords: ['google', 'microsoft', 'natural', 'eloise', 'éloïse', 'brigitte', 'vivienne'],
  },
] as const;

export const AUDIO_READING_FORMATS: ReadonlyArray<{
  id: AudioReadingFormat;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'story',
    label: 'Récit seul (voiture)',
    shortLabel: 'Récit · Voiture',
    description: 'Lance directement le texte du récit, idéal en voiture ou en marchant.',
  },
  {
    id: 'complete',
    label: 'Lecture complète',
    shortLabel: 'Complet',
    description: 'Annonce le titre, l’auteur, le texte intégral et la note de fin.',
  },
  {
    id: 'audiodescription',
    label: 'Audiodescription',
    shortLabel: 'Audiodescription',
    description: 'Décrit la couverture, le salon, le format et lit le récit complet.',
  },
];

export interface AudioDescriptionContext {
  storyId: string;
  title: string;
  authorName: string;
  isAnonymous: boolean;
  isRoman: boolean;
  genreLabel?: string;
  salonLabel: string;
  salonAtmosphere?: string;
  hasCustomCover: boolean;
  isMature?: boolean;
  matureReason?: string;
  currentChapterNumber: number;
  totalChapters: number;
  chapterTitle?: string;
  authorNote?: string;
  readingMinutes: number;
  paragraphs: string[];
}

interface SpeechChunk {
  id: string;
  kind: 'description' | 'body' | 'outro';
  paragraphIndex: number | null;
  statusLabel: string;
  text: string;
}

const SPEECH_RATES = [
  { value: 0.85, label: '0,85×' },
  { value: 1, label: '1×' },
  { value: 1.15, label: '1,15×' },
  { value: 1.35, label: '1,35×' },
] as const;

const STORAGE_FORMAT_KEY = 'lisiere_audio_format';
const STORAGE_VOICE_PROFILE_KEY = 'lisiere_voice_profile';
const STORAGE_VOICE_URI_KEY = 'lisiere_voice_uri';
const STORAGE_RATE_KEY = 'lisiere_speech_rate';

function readStoredFormat(): AudioReadingFormat {
  try {
    const raw = window.localStorage.getItem(STORAGE_FORMAT_KEY);
    if (raw === 'story' || raw === 'complete' || raw === 'audiodescription') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'story';
}

function readStoredVoiceProfile(): VoiceProfileId {
  try {
    const raw = window.localStorage.getItem(STORAGE_VOICE_PROFILE_KEY);
    if (raw === 'conteur' || raw === 'douce' || raw === 'grave' || raw === 'dynamique') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'conteur';
}

function readStoredVoiceURI(): string {
  try {
    return window.localStorage.getItem(STORAGE_VOICE_URI_KEY) ?? '';
  } catch {
    return '';
  }
}

function readStoredSpeechRate(): number {
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_RATE_KEY));
    if (SPEECH_RATES.some((item) => item.value === raw)) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 1;
}

function splitIntoSpeechChunks(text: string, maxLen = 220): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.match(/[^.!?…]+[.!?…]*\s*/g) ?? [cleaned];
  const chunks: string[] = [];
  let buffer = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if ((buffer ? `${buffer} ${sentence}` : sentence).length <= maxLen) {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    } else {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      if (sentence.length <= maxLen) {
        buffer = sentence;
      } else {
        const words = sentence.split(' ');
        for (const word of words) {
          if ((buffer ? `${buffer} ${word}` : word).length <= maxLen) {
            buffer = buffer ? `${buffer} ${word}` : word;
          } else {
            if (buffer) chunks.push(buffer);
            buffer = word;
          }
        }
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

function buildNarrationQueue(
  ctx: AudioDescriptionContext,
  format: AudioReadingFormat
): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  const totalParas = ctx.paragraphs.length;

  if (format === 'audiodescription') {
    const introParts: string[] = [
      'Audiodescription de Lisière.',
      `${ctx.isRoman ? 'Roman à chapitres' : 'Confession'}${
        ctx.genreLabel ? `, genre ${ctx.genreLabel}` : ''
      }, intitulé : ${ctx.title}.`,
      ctx.isAnonymous
        ? 'Texte publié de manière anonyme.'
        : `Écrit par ${ctx.authorName}.`,
      `Salon d’origine : ${ctx.salonLabel}${
        ctx.salonAtmosphere ? `, ambiance ${ctx.salonAtmosphere}` : ''
      }.`,
    ];

    if (ctx.isRoman) {
      introParts.push(
        ctx.hasCustomCover
          ? 'Description visuelle : une couverture illustrée personnelle accompagne ce roman.'
          : 'Description visuelle : couverture éditoriale couleur parchemin avec liseré d’encre et titre en lettres serif.'
      );
    }

    if (ctx.isMature) {
      introParts.push(
        `Avertissement : contenu mature${
          ctx.matureReason ? `, ${ctx.matureReason}` : ''
        }.`
      );
    }

    if (ctx.isRoman) {
      introParts.push(
        `Chapitre ${ctx.currentChapterNumber} sur ${ctx.totalChapters}${
          ctx.chapterTitle ? ` : ${ctx.chapterTitle}` : ''
        }.`
      );
    }

    introParts.push(
      `Temps de lecture estimé : ${ctx.readingMinutes} minute${
        ctx.readingMinutes > 1 ? 's' : ''
      }, ${totalParas} paragraphe${totalParas > 1 ? 's' : ''}.`
    );

    const introText = introParts.join(' ');
    splitIntoSpeechChunks(introText).forEach((part, partIdx) => {
      chunks.push({
        id: `intro-${partIdx}`,
        kind: 'description',
        paragraphIndex: null,
        statusLabel: 'Audiodescription · Présentation visuelle de l’œuvre',
        text: part,
      });
    });
  } else if (format === 'complete') {
    const headerParts: string[] = [
      `${ctx.title}.`,
      ctx.isAnonymous ? 'Récit anonyme.' : `Par ${ctx.authorName}.`,
    ];
    if (ctx.isRoman) {
      headerParts.push(
        `Chapitre ${ctx.currentChapterNumber} sur ${ctx.totalChapters}${
          ctx.chapterTitle ? ` : ${ctx.chapterTitle}` : ''
        }.`
      );
    }
    splitIntoSpeechChunks(headerParts.join(' ')).forEach((part, partIdx) => {
      chunks.push({
        id: `complete-intro-${partIdx}`,
        kind: 'description',
        paragraphIndex: null,
        statusLabel: 'Lecture complète · Ouverture',
        text: part,
      });
    });
  }

  ctx.paragraphs.forEach((para, idx) => {
    const statusLabel = `Paragraphe ${idx + 1} sur ${totalParas}`;
    splitIntoSpeechChunks(para).forEach((part, partIdx) => {
      chunks.push({
        id: `p-${idx}-${partIdx}`,
        kind: 'body',
        paragraphIndex: idx,
        statusLabel,
        text: part,
      });
    });
  });

  if (format === 'audiodescription' || format === 'complete') {
    if (ctx.authorNote?.trim()) {
      splitIntoSpeechChunks(
        `Note de fin de l’auteur : ${ctx.authorNote.trim()}`
      ).forEach((part, partIdx) => {
        chunks.push({
          id: `note-${partIdx}`,
          kind: 'outro',
          paragraphIndex: null,
          statusLabel: 'Note de fin de l’auteur',
          text: part,
        });
      });
    }

    const endingText =
      ctx.isRoman && ctx.currentChapterNumber < ctx.totalChapters
        ? `Fin du chapitre ${ctx.currentChapterNumber} sur ${ctx.totalChapters}.`
        : 'Fin de la lecture audio.';

    chunks.push({
      id: 'outro-end',
      kind: 'outro',
      paragraphIndex: null,
      statusLabel: 'Fin du passage',
      text: endingText,
    });
  }

  return chunks;
}

function resolveBestVoiceForProfile(
  frenchVoices: SpeechSynthesisVoice[],
  profile: VoiceProfileDefinition,
  manualVoiceURI: string
): SpeechSynthesisVoice | undefined {
  if (frenchVoices.length === 0) return undefined;

  if (manualVoiceURI) {
    const explicit = frenchVoices.find((v) => v.voiceURI === manualVoiceURI);
    if (explicit) return explicit;
  }

  for (const kw of profile.preferredKeywords) {
    const match = frenchVoices.find(
      (v) =>
        v.name.toLowerCase().includes(kw) ||
        v.lang.toLowerCase().includes(kw)
    );
    if (match) return match;
  }

  return (
    frenchVoices.find((v) => v.lang.toLowerCase() === 'fr-fr' && !v.localService) ??
    frenchVoices.find((v) => v.lang.toLowerCase() === 'fr-fr') ??
    frenchVoices[0]
  );
}

export interface StoryAudioDescriptionController {
  isSupported: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  isSpeakingNow: boolean;
  isTestingVoice: boolean;
  isActive: boolean;
  audioFormat: AudioReadingFormat;
  setAudioFormat: (next: AudioReadingFormat) => void;
  includeAudioDescription: boolean;
  setIncludeAudioDescription: (next: boolean) => void;
  speechRate: number;
  setSpeechRate: (next: number) => void;
  voiceProfileId: VoiceProfileId;
  setVoiceProfileId: (next: VoiceProfileId) => void;
  activeVoiceProfile: VoiceProfileDefinition;
  frenchVoices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setSelectedVoiceURI: (uri: string) => void;
  activeVoiceLabel: string;
  activeChunkIndex: number;
  totalChunks: number;
  activeChunkText: string;
  activeWordStart: number | null;
  activeWordLength: number | null;
  wordPulseTick: number;
  progressPercent: number;
  remainingMinutes: number;
  activeParagraphIndex: number | null;
  activeKind: 'description' | 'body' | 'outro' | null;
  statusText: string;
  totalParagraphs: number;
  startOrTogglePlay: () => void;
  restartWithDescription: () => void;
  stop: () => void;
  playFromParagraph: (paragraphIdx: number) => void;
  stepParagraph: (delta: -1 | 1) => void;
  testVoice: (overrideProfileId?: VoiceProfileId) => void;
}

export function useStoryAudioDescription(
  context: AudioDescriptionContext | null,
  options?: { onBeforeStart?: () => void }
): StoryAudioDescriptionController {
  const isSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [audioFormat, setAudioFormatState] = useState<AudioReadingFormat>(readStoredFormat);
  const [voiceProfileId, setVoiceProfileIdState] = useState<VoiceProfileId>(
    readStoredVoiceProfile
  );
  const [selectedVoiceURI, setSelectedVoiceURIState] = useState<string>(readStoredVoiceURI);
  const [speechRate, setSpeechRateState] = useState<number>(readStoredSpeechRate);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [activeChunkIndex, setActiveChunkIndex] = useState<number>(-1);
  const [activeWordStart, setActiveWordStart] = useState<number | null>(null);
  const [activeWordLength, setActiveWordLength] = useState<number | null>(null);
  const [wordPulseTick, setWordPulseTick] = useState(0);

  const sessionTokenRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isPausedRef = useRef(false);
  const rateRef = useRef(speechRate);
  rateRef.current = speechRate;
  const voiceUriRef = useRef(selectedVoiceURI);
  voiceUriRef.current = selectedVoiceURI;
  const voiceProfileIdRef = useRef(voiceProfileId);
  voiceProfileIdRef.current = voiceProfileId;
  const onBeforeStartRef = useRef(options?.onBeforeStart);
  onBeforeStartRef.current = options?.onBeforeStart;

  const activeVoiceProfile = useMemo(
    () =>
      VOICE_PROFILES.find((p) => p.id === voiceProfileId) ?? VOICE_PROFILES[0],
    [voiceProfileId]
  );

  useEffect(() => {
    if (!isSupported) return;
    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      if (all.length > 0) setVoices(all);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [isSupported]);

  const frenchVoices = useMemo(() => {
    const fr = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
    return fr.length > 0 ? fr : voices;
  }, [voices]);

  useEffect(() => {
    if (frenchVoices.length === 0 || !selectedVoiceURI) return;
    if (!frenchVoices.some((v) => v.voiceURI === selectedVoiceURI)) {
      setSelectedVoiceURIState('');
    }
  }, [frenchVoices, selectedVoiceURI]);

  const resolvedVoice = useMemo(
    () => resolveBestVoiceForProfile(frenchVoices, activeVoiceProfile, selectedVoiceURI),
    [frenchVoices, activeVoiceProfile, selectedVoiceURI]
  );

  const queue = useMemo(() => {
    if (!context) return [];
    return buildNarrationQueue(context, audioFormat);
  }, [context, audioFormat]);

  const queueRef = useRef(queue);
  queueRef.current = queue;

  const stop = useCallback(() => {
    sessionTokenRef.current += 1;
    isPlayingRef.current = false;
    isPausedRef.current = false;
    setIsPlaying(false);
    setIsPaused(false);
    setIsTestingVoice(false);
    setActiveChunkIndex(-1);
    setActiveWordStart(null);
    setActiveWordLength(null);
    if (isSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel errors
      }
    }
  }, [isSupported]);

  // Reset cleanly whenever story or chapter changes or component unmounts
  useEffect(() => {
    stop();
  }, [context?.storyId, context?.currentChapterNumber, stop]);

  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      if (isSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [isSupported]);

  const speakChunkAt = useCallback(
    (index: number, token: number) => {
      if (!isSupported) return;
      const currentQueue = queueRef.current;
      if (token !== sessionTokenRef.current) return;

      if (index < 0 || index >= currentQueue.length) {
        isPlayingRef.current = false;
        isPausedRef.current = false;
        setIsPlaying(false);
        setIsPaused(false);
        setActiveChunkIndex(-1);
        setActiveWordStart(null);
        setActiveWordLength(null);
        return;
      }

      const chunk = currentQueue[index];
      setActiveChunkIndex(index);
      setActiveWordStart(null);
      setActiveWordLength(null);
      setWordPulseTick((t) => t + 1);

      const profileDef =
        VOICE_PROFILES.find((p) => p.id === voiceProfileIdRef.current) ??
        VOICE_PROFILES[0];
      const matchedVoice = resolveBestVoiceForProfile(
        frenchVoices,
        profileDef,
        voiceUriRef.current
      );

      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.lang = matchedVoice?.lang || 'fr-FR';
      utterance.pitch = profileDef.pitch;
      utterance.rate = Math.min(
        1.75,
        Math.max(0.7, Number((rateRef.current * profileDef.rateMultiplier).toFixed(2)))
      );
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        if (token !== sessionTokenRef.current) return;
        setWordPulseTick((t) => t + 1);
      };

      utterance.onboundary = (ev) => {
        if (token !== sessionTokenRef.current) return;
        if (typeof ev.charIndex === 'number') {
          setActiveWordStart(ev.charIndex);
          setActiveWordLength(
            typeof ev.charLength === 'number' && ev.charLength > 0
              ? ev.charLength
              : null
          );
        }
        setWordPulseTick((t) => t + 1);
      };

      utterance.onend = () => {
        if (token !== sessionTokenRef.current) return;
        if (isPausedRef.current) return;
        setActiveWordStart(null);
        setActiveWordLength(null);
        speakChunkAt(index + 1, token);
      };

      utterance.onerror = (ev) => {
        if (token !== sessionTokenRef.current) return;
        if (ev.error === 'interrupted' || ev.error === 'canceled') return;
        speakChunkAt(index + 1, token);
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        stop();
      }
    },
    [isSupported, frenchVoices, stop]
  );

  const startAtChunk = useCallback(
    (index: number) => {
      if (!isSupported || queueRef.current.length === 0) return;
      onBeforeStartRef.current?.();
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      setIsTestingVoice(false);
      isPlayingRef.current = true;
      isPausedRef.current = false;
      setIsPlaying(true);
      setIsPaused(false);
      speakChunkAt(index, token);
    },
    [isSupported, speakChunkAt]
  );

  const startOrTogglePlay = useCallback(() => {
    if (!isSupported || queueRef.current.length === 0) return;
    if (isPlayingRef.current && !isPausedRef.current) {
      try {
        window.speechSynthesis.pause();
      } catch {
        // Fallback: stop if pause not supported
      }
      isPausedRef.current = true;
      setIsPaused(true);
      return;
    }

    if (isPlayingRef.current && isPausedRef.current) {
      onBeforeStartRef.current?.();
      isPausedRef.current = false;
      setIsPaused(false);
      try {
        window.speechSynthesis.resume();
      } catch {
        startAtChunk(Math.max(0, activeChunkIndex));
      }
      return;
    }

    startAtChunk(0);
  }, [isSupported, activeChunkIndex, startAtChunk]);

  const restartWithDescription = useCallback(() => {
    startAtChunk(0);
  }, [startAtChunk]);

  const playFromParagraph = useCallback(
    (paragraphIdx: number) => {
      const idx = queueRef.current.findIndex(
        (c) => c.paragraphIndex === paragraphIdx
      );
      if (idx !== -1) {
        startAtChunk(idx);
      }
    },
    [startAtChunk]
  );

  const stepParagraph = useCallback(
    (delta: -1 | 1) => {
      const total = context?.paragraphs.length ?? 0;
      if (total === 0) return;
      const activeChunk =
        activeChunkIndex >= 0 ? queueRef.current[activeChunkIndex] : undefined;
      const currentPara = activeChunk?.paragraphIndex;
      let targetPara = 0;
      if (currentPara === null || currentPara === undefined) {
        targetPara = delta > 0 ? 0 : total - 1;
      } else {
        targetPara = Math.max(0, Math.min(total - 1, currentPara + delta));
      }
      playFromParagraph(targetPara);
    },
    [activeChunkIndex, context?.paragraphs.length, playFromParagraph]
  );

  const handleChangeSpeechRate = useCallback(
    (nextRate: number) => {
      setSpeechRateState(nextRate);
      rateRef.current = nextRate;
      try {
        window.localStorage.setItem(STORAGE_RATE_KEY, String(nextRate));
      } catch {
        // Ignore
      }
      if (isPlayingRef.current && !isPausedRef.current && activeChunkIndex >= 0) {
        startAtChunk(activeChunkIndex);
      }
    },
    [activeChunkIndex, startAtChunk]
  );

  const handleChangeAudioFormat = useCallback(
    (nextFormat: AudioReadingFormat) => {
      setAudioFormatState(nextFormat);
      try {
        window.localStorage.setItem(STORAGE_FORMAT_KEY, nextFormat);
      } catch {
        // Ignore
      }
      if (isPlayingRef.current) {
        const currentPara =
          activeChunkIndex >= 0
            ? queueRef.current[activeChunkIndex]?.paragraphIndex
            : null;
        window.setTimeout(() => {
          if (currentPara !== null && currentPara !== undefined) {
            const idx = queueRef.current.findIndex(
              (c) => c.paragraphIndex === currentPara
            );
            startAtChunk(idx !== -1 ? idx : 0);
          } else {
            startAtChunk(0);
          }
        }, 20);
      }
    },
    [activeChunkIndex, startAtChunk]
  );

  const handleChangeVoiceProfile = useCallback(
    (nextProfileId: VoiceProfileId) => {
      setVoiceProfileIdState(nextProfileId);
      voiceProfileIdRef.current = nextProfileId;
      try {
        window.localStorage.setItem(STORAGE_VOICE_PROFILE_KEY, nextProfileId);
      } catch {
        // Ignore
      }
      if (isPlayingRef.current && !isPausedRef.current && activeChunkIndex >= 0) {
        startAtChunk(activeChunkIndex);
      }
    },
    [activeChunkIndex, startAtChunk]
  );

  const handleChangeVoiceURI = useCallback(
    (uri: string) => {
      setSelectedVoiceURIState(uri);
      voiceUriRef.current = uri;
      try {
        window.localStorage.setItem(STORAGE_VOICE_URI_KEY, uri);
      } catch {
        // Ignore
      }
      if (isPlayingRef.current && !isPausedRef.current && activeChunkIndex >= 0) {
        startAtChunk(activeChunkIndex);
      }
    },
    [activeChunkIndex, startAtChunk]
  );

  const testVoice = useCallback(
    (overrideProfileId?: VoiceProfileId) => {
      if (!isSupported) return;
      const targetProfileId = overrideProfileId ?? voiceProfileIdRef.current;
      if (overrideProfileId) {
        setVoiceProfileIdState(overrideProfileId);
        voiceProfileIdRef.current = overrideProfileId;
        try {
          window.localStorage.setItem(STORAGE_VOICE_PROFILE_KEY, overrideProfileId);
        } catch {
          // Ignore
        }
      }

      onBeforeStartRef.current?.();
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }

      isPlayingRef.current = false;
      isPausedRef.current = false;
      setIsPlaying(false);
      setIsPaused(false);
      setActiveChunkIndex(-1);
      setIsTestingVoice(true);
      setWordPulseTick((t) => t + 1);

      const profileDef =
        VOICE_PROFILES.find((p) => p.id === targetProfileId) ?? VOICE_PROFILES[0];
      const matchedVoice = resolveBestVoiceForProfile(
        frenchVoices,
        profileDef,
        voiceUriRef.current
      );

      const sampleText = `Voix ${profileDef.label.toLowerCase()}, ${profileDef.tone.toLowerCase()}. Installez-vous confortablement, la lecture de Lisière commence.`;
      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.lang = matchedVoice?.lang || 'fr-FR';
      utterance.pitch = profileDef.pitch;
      utterance.rate = Math.min(
        1.75,
        Math.max(0.7, Number((rateRef.current * profileDef.rateMultiplier).toFixed(2)))
      );
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onboundary = () => {
        if (token !== sessionTokenRef.current) return;
        setWordPulseTick((t) => t + 1);
      };

      utterance.onend = () => {
        if (token !== sessionTokenRef.current) return;
        setIsTestingVoice(false);
      };

      utterance.onerror = () => {
        if (token !== sessionTokenRef.current) return;
        setIsTestingVoice(false);
      };

      try {
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsTestingVoice(false);
      }
    },
    [isSupported, frenchVoices]
  );

  // Media Session integration for car Bluetooth & lock screen controls
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      !context
    ) {
      return;
    }

    const ms = navigator.mediaSession;
    if (!isPlaying && !isTestingVoice) {
      try {
        ms.playbackState = 'none';
      } catch {
        // Ignore
      }
      return;
    }

    try {
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: context.chapterTitle
            ? `${context.title} — ${context.chapterTitle}`
            : context.title,
          artist: context.isAnonymous ? 'Auteur anonyme · Lisière' : context.authorName,
          album: context.salonLabel,
        });
      }
      ms.playbackState = isPaused ? 'paused' : 'playing';
      ms.setActionHandler('play', () => startOrTogglePlay());
      ms.setActionHandler('pause', () => startOrTogglePlay());
      ms.setActionHandler('stop', () => stop());
      ms.setActionHandler('previoustrack', () => stepParagraph(-1));
      ms.setActionHandler('nexttrack', () => stepParagraph(1));
    } catch {
      // Some browsers restrict setActionHandler subsets
    }

    return () => {
      try {
        ms.setActionHandler('play', null);
        ms.setActionHandler('pause', null);
        ms.setActionHandler('stop', null);
        ms.setActionHandler('previoustrack', null);
        ms.setActionHandler('nexttrack', null);
      } catch {
        // Ignore
      }
    };
  }, [
    context,
    isPlaying,
    isPaused,
    isTestingVoice,
    startOrTogglePlay,
    stop,
    stepParagraph,
  ]);

  const activeChunk =
    activeChunkIndex >= 0 && activeChunkIndex < queue.length
      ? queue[activeChunkIndex]
      : null;

  const isSpeakingNow = (isPlaying && !isPaused) || isTestingVoice;

  const progressPercent = useMemo(() => {
    if (queue.length === 0 || activeChunkIndex < 0) return 0;
    return Math.min(100, Math.round(((activeChunkIndex + 1) / queue.length) * 100));
  }, [queue.length, activeChunkIndex]);

  const remainingMinutes = useMemo(() => {
    const baseMins = Math.max(1, context?.readingMinutes ?? 1);
    const effectiveRate = Math.max(0.75, speechRate * activeVoiceProfile.rateMultiplier);
    const ratioLeft = 1 - progressPercent / 100;
    return Math.max(1, Math.ceil((baseMins * Math.max(0.1, ratioLeft)) / effectiveRate));
  }, [context?.readingMinutes, speechRate, activeVoiceProfile.rateMultiplier, progressPercent]);

  const activeVoiceLabel = useMemo(() => {
    const base = `${activeVoiceProfile.label} (${activeVoiceProfile.tone})`;
    if (resolvedVoice && selectedVoiceURI) {
      return `${base} · ${resolvedVoice.name}`;
    }
    return base;
  }, [activeVoiceProfile, resolvedVoice, selectedVoiceURI]);

  const statusText = useMemo(() => {
    if (!isSupported) {
      return 'La synthèse vocale n’est pas disponible sur ce navigateur.';
    }
    if (isTestingVoice) {
      return `Aperçu · Voix ${activeVoiceProfile.label.toLowerCase()} (${activeVoiceProfile.tone})`;
    }
    if (!isPlaying) {
      if (audioFormat === 'story') {
        return `Prêt pour l’écoute · Voix ${activeVoiceProfile.label.toLowerCase()} · Récit seul (voiture)`;
      }
      if (audioFormat === 'complete') {
        return `Prêt pour l’écoute · Voix ${activeVoiceProfile.label.toLowerCase()} · Lecture complète`;
      }
      return `Audiodescription prête · Voix ${activeVoiceProfile.label.toLowerCase()}`;
    }
    if (isPaused && activeChunk) {
      return `En pause · ${activeChunk.statusLabel}`;
    }
    return activeChunk?.statusLabel ?? 'Lecture audio en cours…';
  }, [
    isSupported,
    isTestingVoice,
    isPlaying,
    isPaused,
    activeChunk,
    audioFormat,
    activeVoiceProfile,
  ]);

  return {
    isSupported,
    isPlaying,
    isPaused,
    isSpeakingNow,
    isTestingVoice,
    isActive: isPlaying || activeChunkIndex >= 0,
    audioFormat,
    setAudioFormat: handleChangeAudioFormat,
    includeAudioDescription: audioFormat === 'audiodescription',
    setIncludeAudioDescription: (next: boolean) =>
      handleChangeAudioFormat(next ? 'audiodescription' : 'story'),
    speechRate,
    setSpeechRate: handleChangeSpeechRate,
    voiceProfileId,
    setVoiceProfileId: handleChangeVoiceProfile,
    activeVoiceProfile,
    frenchVoices,
    selectedVoiceURI,
    setSelectedVoiceURI: handleChangeVoiceURI,
    activeVoiceLabel,
    activeChunkIndex,
    totalChunks: queue.length,
    activeChunkText: activeChunk?.text ?? '',
    activeWordStart,
    activeWordLength,
    wordPulseTick,
    progressPercent,
    remainingMinutes,
    activeParagraphIndex: activeChunk?.paragraphIndex ?? null,
    activeKind: activeChunk?.kind ?? null,
    statusText,
    totalParagraphs: context?.paragraphs.length ?? 0,
    startOrTogglePlay,
    restartWithDescription,
    stop,
    playFromParagraph,
    stepParagraph,
    testVoice,
  };
}

interface ReadingAudioDescriptionBarProps {
  controller: StoryAudioDescriptionController;
  paragraphFocusMode: boolean;
  onToggleParagraphFocusMode: () => void;
  onOpenListeningScreen?: () => void;
  zenNight?: boolean;
  zenSepia?: boolean;
  onClose?: () => void;
}

export function ReadingAudioDescriptionBar({
  controller,
  paragraphFocusMode,
  onToggleParagraphFocusMode,
  onOpenListeningScreen,
  zenNight = false,
  zenSepia = false,
  onClose,
}: ReadingAudioDescriptionBarProps) {
  const surfaceClass = zenNight
    ? 'bg-[#211E1B] border-[#38332E] text-[#EAE4D9]'
    : zenSepia
      ? 'bg-[#EFE4CC] border-[#D8C9AA] text-[#2F261D]'
      : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100';

  const secondaryBtnClass = zenNight
    ? 'border-[#3D3832] bg-[#2B2723] text-[#EAE4D9] hover:border-amber-300/60'
    : zenSepia
      ? 'border-[#D4C3A1] bg-[#F7EEDB] text-[#2F261D] hover:border-[#8C4D0E]'
      : 'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] dark:hover:border-amber-400';

  const primaryBtnClass = zenNight
    ? 'bg-amber-200 text-stone-950 hover:bg-amber-100 border-amber-200'
    : 'bg-[#1B365D] dark:bg-amber-600 text-white hover:bg-[#132744] dark:hover:bg-amber-500 border-[#1B365D] dark:border-amber-600';

  return (
    <section
      aria-label="Lecteur audio, formats d’écoute et types de voix"
      className={`rounded-lg border p-3.5 sm:p-4 space-y-3.5 transition-colors ${surfaceClass}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${
              zenNight
                ? 'bg-amber-200/15 text-amber-200'
                : 'bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-amber-300'
            }`}
          >
            {controller.isSpeakingNow ? (
              <AudioLines className="w-4 h-4" />
            ) : controller.audioFormat === 'audiodescription' ? (
              <Accessibility className="w-4 h-4" />
            ) : (
              <Headphones className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold tracking-tight">
              Lecture audio &amp; audiodescription
            </p>
            <p
              aria-live="polite"
              className="text-xs opacity-80 leading-snug"
            >
              {controller.statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenListeningScreen && controller.isSupported && (
            <button
              type="button"
              onClick={onOpenListeningScreen}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
            >
              <CarFront className="w-3.5 h-3.5" />
              <span>Écran d’écoute</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Masquer le panneau audio"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!controller.isSupported ? (
        <p className="text-xs opacity-75">
          Votre navigateur actuel ne prend pas en charge la synthèse vocale intégrée. Activez le lecteur d’écran de votre appareil pour parcourir le texte structuré.
        </p>
      ) : (
        <>
          {/* Transport & Rate */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={controller.startOrTogglePlay}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${primaryBtnClass}`}
            >
              {controller.isPlaying && !controller.isPaused ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : controller.isPlaying && controller.isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Reprendre</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>
                    {controller.audioFormat === 'audiodescription'
                      ? 'Écouter l’audiodescription'
                      : 'Écouter le récit'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={controller.restartWithDescription}
              title="Relancer depuis le début"
              aria-label="Relancer la lecture audio depuis le début"
              className={`min-h-[40px] px-2.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Début</span>
            </button>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={controller.totalParagraphs === 0}
                onClick={() => controller.stepParagraph(-1)}
                aria-label="Paragraphe précédent"
                title="Paragraphe précédent"
                className={`min-h-[40px] min-w-[40px] px-2 rounded-md border inline-flex items-center justify-center disabled:opacity-45 transition-colors ${secondaryBtnClass}`}
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={controller.totalParagraphs === 0}
                onClick={() => controller.stepParagraph(1)}
                aria-label="Paragraphe suivant"
                title="Paragraphe suivant"
                className={`min-h-[40px] min-w-[40px] px-2 rounded-md border inline-flex items-center justify-center disabled:opacity-45 transition-colors ${secondaryBtnClass}`}
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            {controller.isPlaying && (
              <button
                type="button"
                onClick={controller.stop}
                aria-label="Arrêter la lecture vocale"
                className={`min-h-[40px] px-2.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Arrêter</span>
              </button>
            )}

            <div className="flex items-center gap-1 ml-auto">
              <span className="text-[11px] opacity-70 mr-1 hidden sm:inline">
                Vitesse :
              </span>
              {SPEECH_RATES.map((rateOpt) => {
                const active = controller.speechRate === rateOpt.value;
                return (
                  <button
                    key={rateOpt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => controller.setSpeechRate(rateOpt.value)}
                    className={`min-h-[36px] px-2 py-1 rounded border text-[11px] font-medium tabular-nums transition-colors ${
                      active ? primaryBtnClass : secondaryBtnClass
                    }`}
                  >
                    {rateOpt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Audio Formats */}
          <div className="space-y-1.5 pt-2 border-t border-current/10">
            <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
              <span>Format de lecture audio</span>
              <span className="truncate">
                {
                  AUDIO_READING_FORMATS.find((f) => f.id === controller.audioFormat)
                    ?.description
                }
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {AUDIO_READING_FORMATS.map((fmt) => {
                const active = controller.audioFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => controller.setAudioFormat(fmt.id)}
                    className={`min-h-[36px] px-2 py-1.5 rounded-md border text-[11px] font-medium truncate transition-colors ${
                      active ? primaryBtnClass : secondaryBtnClass
                    }`}
                  >
                    {fmt.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Voice Types */}
          <div className="space-y-1.5 pt-2 border-t border-current/10">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="opacity-75">
                Type de voix · {controller.activeVoiceProfile.description}
              </span>
              <button
                type="button"
                onClick={() => controller.testVoice()}
                className="font-medium underline underline-offset-2 opacity-85 hover:opacity-100 whitespace-nowrap shrink-0"
              >
                Tester
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {VOICE_PROFILES.map((voiceProfile) => {
                const active = controller.voiceProfileId === voiceProfile.id;
                return (
                  <button
                    key={voiceProfile.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => controller.setVoiceProfileId(voiceProfile.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-md border text-left transition-colors ${
                      active ? primaryBtnClass : secondaryBtnClass
                    }`}
                  >
                    <span className="block text-xs font-medium leading-tight">
                      {voiceProfile.label}
                    </span>
                    <span className="block text-[10px] opacity-75 leading-tight">
                      {voiceProfile.tone}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Focus & Optional System Voice */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/10 text-xs">
            <button
              type="button"
              aria-pressed={paragraphFocusMode}
              onClick={onToggleParagraphFocusMode}
              className={`min-h-[36px] px-2.5 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                paragraphFocusMode ? primaryBtnClass : secondaryBtnClass
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Focus paragraphe animé</span>
            </button>

            {controller.frenchVoices.length > 1 && (
              <div className="flex items-center gap-1.5 max-w-full">
                <label
                  htmlFor="lisiere-speech-voice"
                  className="text-[11px] opacity-70 shrink-0"
                >
                  Voix appareil :
                </label>
                <select
                  id="lisiere-speech-voice"
                  value={controller.selectedVoiceURI}
                  onChange={(e) => controller.setSelectedVoiceURI(e.target.value)}
                  className={`min-h-[36px] max-w-[200px] px-2 py-1 rounded border text-[11px] truncate ${secondaryBtnClass}`}
                >
                  <option value="">Automatique (selon le type)</option>
                  {controller.frenchVoices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
