import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  AudioLines,
  CarFront,
  Eye,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';

export type AudioReadingFormat = 'story' | 'complete' | 'audiodescription';

export type VoiceEngineMode = 'neural' | 'browser';

export type VoiceProfileId = 'conteur' | 'douce' | 'grave' | 'dynamique';

export interface VoiceProfileDefinition {
  id: VoiceProfileId;
  label: string;
  tone: string;
  neuralVoiceName: string;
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
    neuralVoiceName: 'Charon',
    description: 'Timbre humain posé et expressif, idéal pour les récits et romans.',
    pitch: 0.98,
    rateMultiplier: 1.0,
    preferredKeywords: ['natural', 'wavenet', 'neural', 'google français', 'aurelie', 'julie', 'thomas'],
  },
  {
    id: 'douce',
    label: 'Douce',
    tone: 'Apaisante',
    neuralVoiceName: 'Kore',
    description: 'Voix feutrée et sensible, parfaite le soir ou pour une écoute sereine.',
    pitch: 1.1,
    rateMultiplier: 0.95,
    preferredKeywords: ['female', 'femme', 'amélie', 'amelie', 'denise', 'celine', 'céline', 'audrey', 'hortense', 'léa', 'lea', 'marie', 'claire', 'sylvie', 'virginie', 'fr-ca'],
  },
  {
    id: 'grave',
    label: 'Grave',
    tone: 'Posée',
    neuralVoiceName: 'Fenrir',
    description: 'Timbre profond et calme, confortable sur de longs trajets en voiture.',
    pitch: 0.84,
    rateMultiplier: 0.97,
    preferredKeywords: ['male', 'homme', 'thomas', 'paul', 'henri', 'nicolas', 'daniel', 'alain', 'jacques', 'mathieu', 'remy', 'rémy'],
  },
  {
    id: 'dynamique',
    label: 'Claire',
    tone: 'Expressive',
    neuralVoiceName: 'Zephyr',
    description: 'Voix lumineuse et articulée avec une intonation vivante et naturelle.',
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

export const SPEECH_RATES = [
  { value: 0.85, label: '0,85×' },
  { value: 1, label: '1×' },
  { value: 1.15, label: '1,15×' },
  { value: 1.35, label: '1,35×' },
] as const;

const STORAGE_FORMAT_KEY = 'lisiere_audio_format';
const STORAGE_VOICE_ENGINE_KEY = 'lisiere_voice_engine';
const STORAGE_VOICE_PROFILE_KEY = 'lisiere_voice_profile';
const STORAGE_VOICE_URI_KEY = 'lisiere_voice_uri';
const STORAGE_RATE_KEY = 'lisiere_speech_rate';
const MAX_CACHED_NEURAL_CHUNKS = 18;
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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

function readStoredVoiceEngine(): VoiceEngineMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_VOICE_ENGINE_KEY);
    if (raw === 'neural' || raw === 'browser') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'neural';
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

function splitIntoSpeechChunks(text: string, maxLen = 480): string[] {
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

function extractWordSpans(text: string): Array<{ start: number; length: number }> {
  const spans: Array<{ start: number; length: number }> = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match) {
    spans.push({ start: match.index, length: match[0].length });
    match = regex.exec(text);
  }
  return spans;
}

function buildNarrationQueue(
  ctx: AudioDescriptionContext,
  format: AudioReadingFormat,
  engine: VoiceEngineMode
): SpeechChunk[] {
  const chunks: SpeechChunk[] = [];
  const totalParas = ctx.paragraphs.length;
  const maxChunkLen = engine === 'neural' ? 480 : 160;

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
    splitIntoSpeechChunks(introText, maxChunkLen).forEach((part, partIdx) => {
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
    splitIntoSpeechChunks(headerParts.join(' '), maxChunkLen).forEach((part, partIdx) => {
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
    splitIntoSpeechChunks(para, maxChunkLen).forEach((part, partIdx) => {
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
        `Note de fin de l’auteur : ${ctx.authorNote.trim()}`,
        maxChunkLen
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
  isBrowserSpeechSupported: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  isSpeakingNow: boolean;
  isLoadingAudio: boolean;
  isTestingVoice: boolean;
  isActive: boolean;
  voiceEngine: VoiceEngineMode;
  setVoiceEngine: (next: VoiceEngineMode) => void;
  activeNeuralProvider: 'gemini' | 'microsoft-edge' | null;
  voiceError: string | null;
  clearVoiceError: () => void;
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
  getAudioLevel: () => number;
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
  testVoice: (
    overrideProfileId?: VoiceProfileId,
    overrideEngine?: VoiceEngineMode,
    overrideVoiceURI?: string,
    overrideSpeechRate?: number
  ) => void;
  applyAndLaunch: (config: {
    format: AudioReadingFormat;
    voiceEngine?: VoiceEngineMode;
    voiceProfileId: VoiceProfileId;
    selectedVoiceURI: string;
    speechRate: number;
    startPlayback: boolean;
    keepPosition?: boolean;
  }) => void;
}

export function useStoryAudioDescription(
  context: AudioDescriptionContext | null,
  options?: { onBeforeStart?: () => void }
): StoryAudioDescriptionController {
  const hasNeuralAudio =
    typeof window !== 'undefined' && typeof Audio !== 'undefined';
  const isBrowserSpeechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';
  const isSupported = hasNeuralAudio || isBrowserSpeechSupported;

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [audioFormat, setAudioFormatState] = useState<AudioReadingFormat>(readStoredFormat);
  const [voiceEngine, setVoiceEngineState] = useState<VoiceEngineMode>(readStoredVoiceEngine);
  const [voiceProfileId, setVoiceProfileIdState] = useState<VoiceProfileId>(
    readStoredVoiceProfile
  );
  const [selectedVoiceURI, setSelectedVoiceURIState] = useState<string>(readStoredVoiceURI);
  const [speechRate, setSpeechRateState] = useState<number>(readStoredSpeechRate);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [activeNeuralProvider, setActiveNeuralProvider] = useState<
    'gemini' | 'microsoft-edge' | null
  >(null);
  const [activeChunkIndex, setActiveChunkIndex] = useState<number>(-1);
  const [activeWordStart, setActiveWordStart] = useState<number | null>(null);
  const [activeWordLength, setActiveWordLength] = useState<number | null>(null);
  const [wordPulseTick, setWordPulseTick] = useState(0);

  const sessionTokenRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isPausedRef = useRef(false);
  const isLoadingAudioRef = useRef(false);
  const isTestingVoiceRef = useRef(false);
  const voiceEngineRef = useRef<VoiceEngineMode>(voiceEngine);
  voiceEngineRef.current = voiceEngine;
  const rateRef = useRef(speechRate);
  rateRef.current = speechRate;
  const voiceUriRef = useRef(selectedVoiceURI);
  voiceUriRef.current = selectedVoiceURI;
  const voiceProfileIdRef = useRef(voiceProfileId);
  voiceProfileIdRef.current = voiceProfileId;
  const onBeforeStartRef = useRef(options?.onBeforeStart);
  onBeforeStartRef.current = options?.onBeforeStart;

  // Persistent neural <audio> element & speech-synthesis retention refs
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUnlockedRef = useRef(false);
  const consecutiveAudioErrorsRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const browserSpeakTimerRef = useRef<number | null>(null);
  const browserKeepAliveRef = useRef<number | null>(null);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const ttsBlobCacheRef = useRef<Map<string, string>>(new Map());
  const ttsProviderCacheRef = useRef<Map<string, 'gemini' | 'microsoft-edge'>>(new Map());
  const ttsInFlightRef = useRef<Map<string, Promise<string>>>(new Map());

  const activeVoiceProfile = useMemo(
    () =>
      VOICE_PROFILES.find((p) => p.id === voiceProfileId) ?? VOICE_PROFILES[0],
    [voiceProfileId]
  );

  useEffect(() => {
    if (!isBrowserSpeechSupported) return;
    const loadVoices = () => {
      const all = window.speechSynthesis.getVoices();
      if (all.length > 0) setVoices(all);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [isBrowserSpeechSupported]);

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
    return buildNarrationQueue(context, audioFormat, voiceEngine);
  }, [context, audioFormat, voiceEngine]);

  const queueRef = useRef(queue);
  queueRef.current = queue;

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      audioElRef.current = el;
    }
    return audioElRef.current;
  }, []);

  const primeAudioInUserGesture = useCallback(() => {
    if (audioUnlockedRef.current) return;
    const el = ensureAudioElement();
    if (!el) return;
    try {
      el.src = SILENT_WAV_DATA_URI;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            audioUnlockedRef.current = true;
          })
          .catch(() => {
            // Will retry unlock on next user tap if blocked
          });
      } else {
        audioUnlockedRef.current = true;
      }
    } catch {
      // Ignore silent unlock failure
    }
  }, [ensureAudioElement]);

  const clearBrowserTimers = useCallback(() => {
    if (browserSpeakTimerRef.current !== null) {
      window.clearTimeout(browserSpeakTimerRef.current);
      browserSpeakTimerRef.current = null;
    }
    if (browserKeepAliveRef.current !== null) {
      window.clearInterval(browserKeepAliveRef.current);
      browserKeepAliveRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    sessionTokenRef.current += 1;
    isPlayingRef.current = false;
    isPausedRef.current = false;
    isLoadingAudioRef.current = false;
    isTestingVoiceRef.current = false;
    consecutiveAudioErrorsRef.current = 0;
    activeUtteranceRef.current = null;
    clearBrowserTimers();
    setIsPlaying(false);
    setIsPaused(false);
    setIsLoadingAudio(false);
    setIsTestingVoice(false);
    setActiveChunkIndex(-1);
    setActiveWordStart(null);
    setActiveWordLength(null);

    if (activeFetchAbortRef.current) {
      activeFetchAbortRef.current.abort();
      activeFetchAbortRef.current = null;
    }

    const el = audioElRef.current;
    if (el) {
      try {
        el.onended = null;
        el.onerror = null;
        el.ontimeupdate = null;
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {
        // Ignore audio reset errors
      }
    }

    if (isBrowserSpeechSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser speech cancel errors
      }
    }
  }, [clearBrowserTimers, isBrowserSpeechSupported]);

  // Reset cleanly whenever story or chapter changes or component unmounts
  useEffect(() => {
    stop();
  }, [context?.storyId, context?.currentChapterNumber, stop]);

  useEffect(() => {
    const cache = ttsBlobCacheRef.current;
    return () => {
      sessionTokenRef.current += 1;
      clearBrowserTimers();
      activeUtteranceRef.current = null;
      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
        } catch {
          // Ignore
        }
      }
      for (const blobUrl of cache.values()) {
        URL.revokeObjectURL(blobUrl);
      }
      cache.clear();
      if (isBrowserSpeechSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [clearBrowserTimers, isBrowserSpeechSupported]);

  const fetchNeuralChunkUrl = useCallback(
    async (text: string, profileId: VoiceProfileId, signal?: AbortSignal): Promise<string> => {
      const cacheKey = `${profileId}:${text}`;
      const existing = ttsBlobCacheRef.current.get(cacheKey);
      if (existing) {
        ttsBlobCacheRef.current.delete(cacheKey);
        ttsBlobCacheRef.current.set(cacheKey, existing);
        const cachedProvider = ttsProviderCacheRef.current.get(cacheKey);
        if (cachedProvider) setActiveNeuralProvider(cachedProvider);
        return existing;
      }

      const inFlight = ttsInFlightRef.current.get(cacheKey);
      if (inFlight) {
        return inFlight;
      }

      const promise = (async () => {
        const resp = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, voiceProfileId: profileId }),
          signal,
        });

        const contentType = (resp.headers.get('content-type') || '').toLowerCase();

        if (!resp.ok) {
          let errMsg = 'Impossible de générer la voix humaine IA.';
          if (contentType.includes('application/json')) {
            try {
              const json = (await resp.json()) as { error?: string };
              if (json.error) errMsg = json.error;
            } catch {
              // Keep default error
            }
          }
          throw new Error(errMsg);
        }

        if (!contentType.startsWith('audio/')) {
          throw new Error(
            'Le service de voix humaine IA (/api/tts) n’est pas actif sur cet hébergement. Basculez sur « Voix appareil ».'
          );
        }

        const headerProvider = resp.headers.get('X-Lisiere-Tts-Provider');
        const resolvedProvider: 'gemini' | 'microsoft-edge' =
          headerProvider === 'microsoft-edge' ? 'microsoft-edge' : 'gemini';
        setActiveNeuralProvider(resolvedProvider);

        const blob = await resp.blob();
        if (blob.size < 64) {
          throw new Error('Flux audio vide reçu du serveur vocal.');
        }
        const blobUrl = URL.createObjectURL(blob);

        const cache = ttsBlobCacheRef.current;
        if (cache.size >= MAX_CACHED_NEURAL_CHUNKS) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey) {
            const oldestUrl = cache.get(oldestKey);
            cache.delete(oldestKey);
            ttsProviderCacheRef.current.delete(oldestKey);
            if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          }
        }
        cache.set(cacheKey, blobUrl);
        ttsProviderCacheRef.current.set(cacheKey, resolvedProvider);
        return blobUrl;
      })();

      ttsInFlightRef.current.set(cacheKey, promise);
      try {
        return await promise;
      } finally {
        ttsInFlightRef.current.delete(cacheKey);
      }
    },
    []
  );

  const prefetchNeuralChunk = useCallback(
    (index: number, profileId: VoiceProfileId) => {
      const target = queueRef.current[index];
      if (!target) return;
      const cacheKey = `${profileId}:${target.text}`;
      if (ttsBlobCacheRef.current.has(cacheKey) || ttsInFlightRef.current.has(cacheKey)) {
        return;
      }
      void fetchNeuralChunkUrl(target.text, profileId).catch(() => {});
    },
    [fetchNeuralChunkUrl]
  );

  const speakNeuralChunkAt = useCallback(
    async (index: number, token: number) => {
      const currentQueue = queueRef.current;
      if (token !== sessionTokenRef.current) return;

      if (index < 0 || index >= currentQueue.length) {
        isPlayingRef.current = false;
        isPausedRef.current = false;
        isLoadingAudioRef.current = false;
        setIsPlaying(false);
        setIsPaused(false);
        setIsLoadingAudio(false);
        setActiveChunkIndex(-1);
        setActiveWordStart(null);
        setActiveWordLength(null);
        return;
      }

      const el = ensureAudioElement();
      if (!el) {
        setVoiceError('Lecteur audio indisponible sur ce navigateur.');
        stop();
        return;
      }

      const chunk = currentQueue[index];
      const profileId = voiceProfileIdRef.current;
      setVoiceError(null);
      setActiveChunkIndex(index);
      setActiveWordStart(null);
      setActiveWordLength(null);
      setWordPulseTick((t) => t + 1);

      const cacheKey = `${profileId}:${chunk.text}`;
      const isCached = ttsBlobCacheRef.current.has(cacheKey);
      if (!isCached) {
        isLoadingAudioRef.current = true;
        setIsLoadingAudio(true);
      }

      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      try {
        const blobUrl = await fetchNeuralChunkUrl(chunk.text, profileId, controller.signal);
        if (token !== sessionTokenRef.current) return;

        isLoadingAudioRef.current = false;
        setIsLoadingAudio(false);

        const wordSpans = extractWordSpans(chunk.text);
        el.onended = null;
        el.onerror = null;
        el.ontimeupdate = null;
        el.src = blobUrl;
        el.playbackRate = rateRef.current;

        let lastWordIdx = -1;
        el.ontimeupdate = () => {
          if (token !== sessionTokenRef.current) return;
          if (!Number.isFinite(el.duration) || el.duration <= 0 || wordSpans.length === 0) {
            return;
          }
          const ratio = Math.min(0.999, Math.max(0, el.currentTime / el.duration));
          const wordIdx = Math.min(wordSpans.length - 1, Math.floor(ratio * wordSpans.length));
          if (wordIdx !== lastWordIdx) {
            lastWordIdx = wordIdx;
            const span = wordSpans[wordIdx];
            setActiveWordStart(span.start);
            setActiveWordLength(span.length);
            setWordPulseTick((t) => t + 1);
          }
        };

        el.onended = () => {
          if (token !== sessionTokenRef.current) return;
          if (isPausedRef.current) return;
          consecutiveAudioErrorsRef.current = 0;
          setActiveWordStart(null);
          setActiveWordLength(null);
          void speakNeuralChunkAt(index + 1, token);
        };

        el.onerror = () => {
          if (token !== sessionTokenRef.current) return;
          consecutiveAudioErrorsRef.current += 1;
          if (consecutiveAudioErrorsRef.current <= 1 && index + 1 < currentQueue.length) {
            void speakNeuralChunkAt(index + 1, token);
            return;
          }
          setVoiceError(
            'Le navigateur n’a pas pu lire le flux audio. Essayez « Voix appareil ».'
          );
          stop();
        };

        // Prefetch the next chunk immediately for gapless transition
        prefetchNeuralChunk(index + 1, profileId);

        if (!isPausedRef.current) {
          await el.play();
          consecutiveAudioErrorsRef.current = 0;
          audioUnlockedRef.current = true;
        }
      } catch (err) {
        if (token !== sessionTokenRef.current) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const isNotAllowed =
          err instanceof DOMException && err.name === 'NotAllowedError';
        const msg = isNotAllowed
          ? 'Lecture audio bloquée par le navigateur. Touchez le bouton Lecture pour autoriser le son.'
          : err instanceof Error
            ? err.message
            : 'Impossible de lancer la voix humaine IA.';
        setVoiceError(msg);
        stop();
      }
    },
    [ensureAudioElement, fetchNeuralChunkUrl, prefetchNeuralChunk, stop]
  );

  const speakBrowserChunkAt = useCallback(
    (index: number, token: number, delayMs = 0) => {
      if (!isBrowserSpeechSupported) return;
      const currentQueue = queueRef.current;
      if (token !== sessionTokenRef.current) return;

      if (index < 0 || index >= currentQueue.length) {
        activeUtteranceRef.current = null;
        clearBrowserTimers();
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

      activeUtteranceRef.current = utterance;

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
        speakBrowserChunkAt(index + 1, token, 0);
      };

      utterance.onerror = (ev) => {
        if (token !== sessionTokenRef.current) return;
        if (ev.error === 'interrupted' || ev.error === 'canceled') return;
        speakBrowserChunkAt(index + 1, token, 0);
      };

      const dispatchSpeak = () => {
        if (token !== sessionTokenRef.current) return;
        try {
          window.speechSynthesis.speak(utterance);
          if (browserKeepAliveRef.current === null) {
            browserKeepAliveRef.current = window.setInterval(() => {
              if (!isPlayingRef.current || isPausedRef.current || voiceEngineRef.current !== 'browser') {
                return;
              }
              try {
                if (window.speechSynthesis.paused) {
                  window.speechSynthesis.resume();
                }
              } catch {
                // Ignore keepalive errors
              }
            }, 5000);
          }
        } catch {
          setVoiceError('Impossible de démarrer la voix de l’appareil.');
          stop();
        }
      };

      if (delayMs > 0) {
        browserSpeakTimerRef.current = window.setTimeout(dispatchSpeak, delayMs);
      } else {
        dispatchSpeak();
      }
    },
    [clearBrowserTimers, isBrowserSpeechSupported, frenchVoices, stop]
  );

  const startAtChunk = useCallback(
    (index: number) => {
      if (!isSupported || queueRef.current.length === 0) return;
      onBeforeStartRef.current?.();
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      consecutiveAudioErrorsRef.current = 0;
      clearBrowserTimers();
      activeUtteranceRef.current = null;

      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
        activeFetchAbortRef.current = null;
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.onended = null;
          audioElRef.current.onerror = null;
          audioElRef.current.ontimeupdate = null;
          audioElRef.current.pause();
        } catch {
          // Ignore
        }
      }
      if (isBrowserSpeechSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }

      setVoiceError(null);
      setIsTestingVoice(false);
      isTestingVoiceRef.current = false;
      isPlayingRef.current = true;
      isPausedRef.current = false;
      setIsPlaying(true);
      setIsPaused(false);

      if (voiceEngineRef.current === 'neural') {
        primeAudioInUserGesture();
        void speakNeuralChunkAt(index, token);
      } else if (isBrowserSpeechSupported) {
        speakBrowserChunkAt(index, token, 60);
      } else {
        setVoiceError('Synthèse vocale locale indisponible sur ce navigateur.');
        stop();
      }
    },
    [
      clearBrowserTimers,
      isSupported,
      isBrowserSpeechSupported,
      primeAudioInUserGesture,
      speakNeuralChunkAt,
      speakBrowserChunkAt,
      stop,
    ]
  );

  const startOrTogglePlay = useCallback(() => {
    if (!isSupported || queueRef.current.length === 0) return;
    if (isPlayingRef.current && !isPausedRef.current) {
      if (voiceEngineRef.current === 'neural') {
        audioElRef.current?.pause();
      } else if (isBrowserSpeechSupported) {
        try {
          window.speechSynthesis.pause();
        } catch {
          // Ignore
        }
      }
      isPausedRef.current = true;
      setIsPaused(true);
      return;
    }

    if (isPlayingRef.current && isPausedRef.current) {
      onBeforeStartRef.current?.();
      isPausedRef.current = false;
      setIsPaused(false);
      if (voiceEngineRef.current === 'neural') {
        const el = audioElRef.current;
        if (el && el.src && el.src !== SILENT_WAV_DATA_URI) {
          void el.play().catch(() => {
            startAtChunk(Math.max(0, activeChunkIndex));
          });
        } else {
          startAtChunk(Math.max(0, activeChunkIndex));
        }
      } else if (isBrowserSpeechSupported) {
        try {
          window.speechSynthesis.resume();
        } catch {
          startAtChunk(Math.max(0, activeChunkIndex));
        }
      }
      return;
    }

    startAtChunk(0);
  }, [isSupported, isBrowserSpeechSupported, activeChunkIndex, startAtChunk]);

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
      if (voiceEngineRef.current === 'neural') {
        if (audioElRef.current) {
          audioElRef.current.playbackRate = nextRate;
        }
      } else if (isPlayingRef.current && !isPausedRef.current && activeChunkIndex >= 0) {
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

  const handleChangeVoiceEngine = useCallback(
    (nextEngine: VoiceEngineMode) => {
      const resolvedNext: VoiceEngineMode =
        nextEngine === 'browser' && !isBrowserSpeechSupported ? 'neural' : nextEngine;
      setVoiceEngineState(resolvedNext);
      voiceEngineRef.current = resolvedNext;
      setVoiceError(null);
      try {
        window.localStorage.setItem(STORAGE_VOICE_ENGINE_KEY, resolvedNext);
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
    [activeChunkIndex, isBrowserSpeechSupported, startAtChunk]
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
      if (
        voiceEngineRef.current === 'browser' &&
        isPlayingRef.current &&
        !isPausedRef.current &&
        activeChunkIndex >= 0
      ) {
        startAtChunk(activeChunkIndex);
      }
    },
    [activeChunkIndex, startAtChunk]
  );

  const testVoice = useCallback(
    (
      overrideProfileId?: VoiceProfileId,
      overrideEngine?: VoiceEngineMode,
      overrideVoiceURI?: string,
      overrideSpeechRate?: number
    ) => {
      if (!isSupported) return;
      const targetProfileId = overrideProfileId ?? voiceProfileIdRef.current;
      const targetEngine = overrideEngine ?? voiceEngineRef.current;
      const targetVoiceURI =
        overrideVoiceURI !== undefined ? overrideVoiceURI : voiceUriRef.current;
      const targetRate = overrideSpeechRate ?? rateRef.current;

      onBeforeStartRef.current?.();
      sessionTokenRef.current += 1;
      const token = sessionTokenRef.current;
      clearBrowserTimers();
      activeUtteranceRef.current = null;

      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
        activeFetchAbortRef.current = null;
      }
      if (audioElRef.current) {
        try {
          audioElRef.current.onended = null;
          audioElRef.current.onerror = null;
          audioElRef.current.ontimeupdate = null;
          audioElRef.current.pause();
        } catch {
          // Ignore
        }
      }
      if (isBrowserSpeechSupported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }

      isPlayingRef.current = false;
      isPausedRef.current = false;
      setIsPlaying(false);
      setIsPaused(false);
      setActiveChunkIndex(-1);
      setVoiceError(null);
      setIsTestingVoice(true);
      isTestingVoiceRef.current = true;
      setWordPulseTick((t) => t + 1);

      const profileDef =
        VOICE_PROFILES.find((p) => p.id === targetProfileId) ?? VOICE_PROFILES[0];
      const sampleText = `Voix ${profileDef.label.toLowerCase()}, ${profileDef.tone.toLowerCase()}. Installez-vous confortablement, la lecture de Lisière commence.`;

      if (targetEngine === 'neural') {
        const el = ensureAudioElement();
        if (!el) {
          setIsTestingVoice(false);
          isTestingVoiceRef.current = false;
          return;
        }
        primeAudioInUserGesture();
        setIsLoadingAudio(true);
        isLoadingAudioRef.current = true;
        const abortCtrl = new AbortController();
        activeFetchAbortRef.current = abortCtrl;

        void fetchNeuralChunkUrl(sampleText, targetProfileId, abortCtrl.signal)
          .then(async (blobUrl) => {
            if (token !== sessionTokenRef.current) return;
            setIsLoadingAudio(false);
            isLoadingAudioRef.current = false;
            el.src = blobUrl;
            el.playbackRate = targetRate;
            el.onended = () => {
              if (token !== sessionTokenRef.current) return;
              setIsTestingVoice(false);
              isTestingVoiceRef.current = false;
            };
            el.onerror = () => {
              if (token !== sessionTokenRef.current) return;
              setIsTestingVoice(false);
              isTestingVoiceRef.current = false;
              setVoiceError('Impossible de lire l’aperçu audio sur cet appareil.');
            };
            await el.play();
            audioUnlockedRef.current = true;
          })
          .catch((err) => {
            if (token !== sessionTokenRef.current) return;
            setIsLoadingAudio(false);
            isLoadingAudioRef.current = false;
            setIsTestingVoice(false);
            isTestingVoiceRef.current = false;
            if (err instanceof DOMException && err.name === 'AbortError') return;
            const isNotAllowed =
              err instanceof DOMException && err.name === 'NotAllowedError';
            setVoiceError(
              isNotAllowed
                ? 'Lecture audio bloquée par le navigateur. Touchez à nouveau Tester.'
                : err instanceof Error
                  ? err.message
                  : 'Impossible de tester la voix humaine IA.'
            );
          });
        return;
      }

      if (!isBrowserSpeechSupported) {
        setIsTestingVoice(false);
        isTestingVoiceRef.current = false;
        return;
      }

      const matchedVoice = resolveBestVoiceForProfile(
        frenchVoices,
        profileDef,
        targetVoiceURI
      );

      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.lang = matchedVoice?.lang || 'fr-FR';
      utterance.pitch = profileDef.pitch;
      utterance.rate = Math.min(
        1.75,
        Math.max(0.7, Number((targetRate * profileDef.rateMultiplier).toFixed(2)))
      );
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }
      activeUtteranceRef.current = utterance;

      utterance.onboundary = () => {
        if (token !== sessionTokenRef.current) return;
        setWordPulseTick((t) => t + 1);
      };

      utterance.onend = () => {
        if (token !== sessionTokenRef.current) return;
        activeUtteranceRef.current = null;
        setIsTestingVoice(false);
        isTestingVoiceRef.current = false;
      };

      utterance.onerror = (ev) => {
        if (token !== sessionTokenRef.current) return;
        if (ev.error === 'interrupted' || ev.error === 'canceled') return;
        activeUtteranceRef.current = null;
        setIsTestingVoice(false);
        isTestingVoiceRef.current = false;
      };

      browserSpeakTimerRef.current = window.setTimeout(() => {
        if (token !== sessionTokenRef.current) return;
        try {
          window.speechSynthesis.speak(utterance);
        } catch {
          activeUtteranceRef.current = null;
          setIsTestingVoice(false);
          isTestingVoiceRef.current = false;
        }
      }, 60);
    },
    [
      clearBrowserTimers,
      isSupported,
      isBrowserSpeechSupported,
      frenchVoices,
      ensureAudioElement,
      primeAudioInUserGesture,
      fetchNeuralChunkUrl,
    ]
  );

  const getAudioLevel = useCallback((): number => {
    const speaking = (isPlayingRef.current && !isPausedRef.current) || isTestingVoiceRef.current;
    if (!speaking || isLoadingAudioRef.current) return 0;

    const el = audioElRef.current;
    const baseTime =
      voiceEngineRef.current === 'neural' && el && Number.isFinite(el.currentTime)
        ? el.currentTime
        : performance.now() / 1000;
    const cadence = baseTime * (3.6 * Math.max(0.8, rateRef.current));
    const wave =
      0.48 +
      0.28 * Math.sin(cadence * Math.PI) +
      0.16 * Math.sin(cadence * Math.PI * 2.3 + 0.7);
    return Math.min(0.95, Math.max(0.2, wave));
  }, []);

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

  const isSpeakingNow = ((isPlaying && !isPaused) || isTestingVoice) && !isLoadingAudio;

  const progressPercent = useMemo(() => {
    if (queue.length === 0 || activeChunkIndex < 0) return 0;
    return Math.min(100, Math.round(((activeChunkIndex + 1) / queue.length) * 100));
  }, [queue.length, activeChunkIndex]);

  const remainingMinutes = useMemo(() => {
    const baseMins = Math.max(1, context?.readingMinutes ?? 1);
    const effectiveRate =
      voiceEngine === 'neural'
        ? Math.max(0.75, speechRate)
        : Math.max(0.75, speechRate * activeVoiceProfile.rateMultiplier);
    const ratioLeft = 1 - progressPercent / 100;
    return Math.max(1, Math.ceil((baseMins * Math.max(0.1, ratioLeft)) / effectiveRate));
  }, [context?.readingMinutes, voiceEngine, speechRate, activeVoiceProfile.rateMultiplier, progressPercent]);

  const activeVoiceLabel = useMemo(() => {
    const base = `${activeVoiceProfile.label} (${activeVoiceProfile.tone})`;
    if (voiceEngine === 'neural') {
      return activeNeuralProvider === 'microsoft-edge'
        ? `${base} · Voix Microsoft Neural`
        : `${base} · Voix humaine IA`;
    }
    if (resolvedVoice && selectedVoiceURI) {
      return `${base} · ${resolvedVoice.name}`;
    }
    return base;
  }, [activeVoiceProfile, voiceEngine, activeNeuralProvider, resolvedVoice, selectedVoiceURI]);

  const statusText = useMemo(() => {
    if (!isSupported) {
      return 'La synthèse vocale n’est pas disponible sur ce navigateur.';
    }
    if (voiceError) {
      return voiceError;
    }
    if (isLoadingAudio) {
      return `Préparation de la voix ${activeVoiceProfile.label.toLowerCase()}…`;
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
    voiceError,
    isLoadingAudio,
    isTestingVoice,
    isPlaying,
    isPaused,
    activeChunk,
    audioFormat,
    activeVoiceProfile,
  ]);

  const applyAndLaunch = useCallback(
    (config: {
      format: AudioReadingFormat;
      voiceEngine?: VoiceEngineMode;
      voiceProfileId: VoiceProfileId;
      selectedVoiceURI: string;
      speechRate: number;
      startPlayback: boolean;
      keepPosition?: boolean;
    }) => {
      const nextEngine: VoiceEngineMode =
        config.voiceEngine ?? voiceEngineRef.current;
      const currentPara =
        config.keepPosition && activeChunkIndex >= 0
          ? queueRef.current[activeChunkIndex]?.paragraphIndex
          : null;

      setAudioFormatState(config.format);
      setVoiceEngineState(nextEngine);
      setVoiceProfileIdState(config.voiceProfileId);
      setSelectedVoiceURIState(config.selectedVoiceURI);
      setSpeechRateState(config.speechRate);
      setVoiceError(null);

      voiceEngineRef.current = nextEngine;
      voiceProfileIdRef.current = config.voiceProfileId;
      voiceUriRef.current = config.selectedVoiceURI;
      rateRef.current = config.speechRate;

      try {
        window.localStorage.setItem(STORAGE_FORMAT_KEY, config.format);
        window.localStorage.setItem(STORAGE_VOICE_ENGINE_KEY, nextEngine);
        window.localStorage.setItem(STORAGE_VOICE_PROFILE_KEY, config.voiceProfileId);
        window.localStorage.setItem(STORAGE_VOICE_URI_KEY, config.selectedVoiceURI);
        window.localStorage.setItem(STORAGE_RATE_KEY, String(config.speechRate));
      } catch {
        // Ignore storage write errors
      }

      const nextQueue = context ? buildNarrationQueue(context, config.format, nextEngine) : [];
      queueRef.current = nextQueue;

      if (config.startPlayback && nextQueue.length > 0) {
        let startIdx = 0;
        if (currentPara !== null && currentPara !== undefined) {
          const found = nextQueue.findIndex((c) => c.paragraphIndex === currentPara);
          if (found !== -1) startIdx = found;
        }
        startAtChunk(startIdx);
      }
    },
    [activeChunkIndex, context, startAtChunk]
  );

  return {
    isSupported,
    isBrowserSpeechSupported,
    isPlaying,
    isPaused,
    isSpeakingNow,
    isLoadingAudio,
    isTestingVoice,
    isActive: isPlaying || activeChunkIndex >= 0,
    voiceEngine,
    setVoiceEngine: handleChangeVoiceEngine,
    activeNeuralProvider,
    voiceError,
    clearVoiceError: () => setVoiceError(null),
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
    getAudioLevel,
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
    applyAndLaunch,
  };
}

interface ReadingAudioDescriptionBarProps {
  controller: StoryAudioDescriptionController;
  paragraphFocusMode: boolean;
  onToggleParagraphFocusMode: () => void;
  onOpenSetup?: () => void;
  onOpenListeningScreen?: () => void;
  zenNight?: boolean;
  zenSepia?: boolean;
  onClose?: () => void;
}

export function ReadingAudioDescriptionBar({
  controller,
  paragraphFocusMode,
  onToggleParagraphFocusMode,
  onOpenSetup,
  onOpenListeningScreen,
  zenNight = false,
  zenSepia = false,
  onClose,
}: ReadingAudioDescriptionBarProps) {
  const formatThemeSurface =
    !zenNight && !zenSepia
      ? controller.audioFormat === 'audiodescription'
        ? 'bg-[#EEF5F1] dark:bg-[#10221D] border-[#C4DDD1] dark:border-[#1F4037] text-[#112621] dark:text-[#E5F2ED]'
        : controller.audioFormat === 'story'
          ? 'bg-[#0F172A] border-[#243656] text-slate-100'
          : 'bg-white dark:bg-stone-900 border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100'
      : '';

  const surfaceClass = zenNight
    ? 'bg-[#211E1B] border-[#38332E] text-[#EAE4D9]'
    : zenSepia
      ? 'bg-[#EFE4CC] border-[#D8C9AA] text-[#2F261D]'
      : formatThemeSurface;

  const isDarkStoryTheme = !zenNight && !zenSepia && controller.audioFormat === 'story';

  const secondaryBtnClass = zenNight
    ? 'border-[#3D3832] bg-[#2B2723] text-[#EAE4D9] hover:border-sky-300/60'
    : zenSepia
      ? 'border-[#D4C3A1] bg-[#F7EEDB] text-[#2F261D] hover:border-[#8C4D0E]'
      : isDarkStoryTheme
        ? 'border-[#2E4266] bg-[#1A2742] text-slate-100 hover:border-sky-300/60'
        : controller.audioFormat === 'audiodescription'
          ? 'border-[#BDD6CA] dark:border-[#24483E] bg-white dark:bg-[#163129] text-[#112621] dark:text-emerald-100 hover:border-[#145344]'
          : 'border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-950 text-stone-800 dark:text-stone-200 hover:border-[#1B365D] dark:hover:border-sky-400';

  const primaryBtnClass = zenNight
    ? 'bg-sky-300 text-stone-950 hover:bg-sky-200 border-sky-300'
    : isDarkStoryTheme
      ? 'bg-sky-300 text-slate-950 hover:bg-sky-200 border-sky-300'
      : controller.audioFormat === 'audiodescription'
        ? 'bg-[#145344] dark:bg-emerald-300 text-white dark:text-stone-950 border-[#145344] dark:border-emerald-300 hover:bg-[#0F4236]'
        : 'bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600 border-[#1B365D] dark:border-sky-600';

  const activeFormatMeta =
    AUDIO_READING_FORMATS.find((f) => f.id === controller.audioFormat) ??
    AUDIO_READING_FORMATS[0];

  return (
    <section
      aria-label="Lecteur audio en cours"
      className={`rounded-xl border p-3.5 sm:p-4 space-y-3 transition-colors duration-200 ${surfaceClass}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              zenNight || isDarkStoryTheme
                ? 'bg-sky-400/15 text-sky-300'
                : controller.audioFormat === 'audiodescription'
                  ? 'bg-[#DCEEE5] dark:bg-[#1A3B32] text-[#145344] dark:text-emerald-300'
                  : 'bg-[#F3F6FA] dark:bg-stone-800 text-[#1B365D] dark:text-sky-300'
            }`}
          >
            {controller.isLoadingAudio ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : controller.isSpeakingNow ? (
              <AudioLines className="w-4 h-4" />
            ) : controller.voiceEngine === 'neural' ? (
              <Sparkles className="w-4 h-4" />
            ) : controller.audioFormat === 'audiodescription' ? (
              <Accessibility className="w-4 h-4" />
            ) : (
              <Headphones className="w-4 h-4" />
            )}
          </div>
          <p aria-live="polite" className="text-xs font-semibold tracking-tight truncate">
            {activeFormatMeta.shortLabel} · {controller.activeVoiceProfile.label} ·{' '}
            {controller.voiceEngine === 'neural' ? 'Voix IA' : 'Voix appareil'} ·{' '}
            {controller.speechRate}×
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenSetup && controller.isSupported && (
            <button
              type="button"
              onClick={onOpenSetup}
              aria-label="Réglages audio"
              title="Réglages audio"
              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Réglages</span>
            </button>
          )}
          {onOpenListeningScreen && controller.isSupported && (
            <button
              type="button"
              onClick={onOpenListeningScreen}
              aria-label="Écran d’écoute"
              title="Écran d’écoute"
              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
            >
              <CarFront className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Écran</span>
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Masquer la barre audio"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {controller.voiceError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300/70 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-900 dark:text-red-200 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{controller.voiceError}</span>
          {controller.voiceEngine === 'neural' && controller.isBrowserSpeechSupported && (
            <button
              type="button"
              onClick={() => controller.setVoiceEngine('browser')}
              className="font-semibold underline whitespace-nowrap"
            >
              Utiliser la voix appareil
            </button>
          )}
        </div>
      )}

      {!controller.isSupported ? (
        <p className="text-xs opacity-75">
          Votre navigateur actuel ne prend pas en charge la synthèse vocale intégrée. Activez le lecteur d’écran de votre appareil pour parcourir le texte structuré.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={
              controller.isPlaying
                ? controller.startOrTogglePlay
                : onOpenSetup ?? controller.startOrTogglePlay
            }
            className={`min-h-[40px] px-3.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${primaryBtnClass}`}
          >
            {controller.isLoadingAudio ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Préparation…</span>
              </>
            ) : controller.isPlaying && !controller.isPaused ? (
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
                <span>Configurer &amp; lancer</span>
              </>
            )}
          </button>

          {controller.isPlaying && (
            <>
              <button
                type="button"
                onClick={controller.restartWithDescription}
                title="Relancer depuis le début"
                aria-label="Relancer la lecture audio depuis le début"
                className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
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
                  className={`min-h-[40px] min-w-[40px] px-2 rounded-lg border inline-flex items-center justify-center disabled:opacity-45 transition-colors ${secondaryBtnClass}`}
                >
                  <SkipBack className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={controller.totalParagraphs === 0}
                  onClick={() => controller.stepParagraph(1)}
                  aria-label="Paragraphe suivant"
                  title="Paragraphe suivant"
                  className={`min-h-[40px] min-w-[40px] px-2 rounded-lg border inline-flex items-center justify-center disabled:opacity-45 transition-colors ${secondaryBtnClass}`}
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={controller.stop}
                aria-label="Arrêter la lecture vocale"
                className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtnClass}`}
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Arrêter</span>
              </button>
            </>
          )}

          <button
            type="button"
            aria-pressed={paragraphFocusMode}
            onClick={onToggleParagraphFocusMode}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 ml-auto whitespace-nowrap transition-colors ${
              paragraphFocusMode ? primaryBtnClass : secondaryBtnClass
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Focus animé</span>
          </button>
        </div>
      )}
    </section>
  );
}
