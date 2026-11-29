import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { StoryAudioDescriptionController } from './ReadingAudioDescriptionBar';
import { AudioReadingSetupModal } from './AudioReadingSetupModal';

interface AudioListeningScreenProps {
  title: string;
  authorLabel: string;
  salonLabel: string;
  isRoman: boolean;
  currentChapterNumber: number;
  totalChapters: number;
  chapterTitle?: string;
  controller: StoryAudioDescriptionController;
  paragraphFocusMode?: boolean;
  onChangeParagraphFocusMode?: (next: boolean) => void;
  onPrevChapter?: () => void;
  onNextChapter?: () => void;
  onClose: () => void;
}

const SPEECH_BAR_COUNT = 15;
const SPEECH_BAR_WEIGHTS = [
  0.34, 0.46, 0.58, 0.72, 0.85, 0.94, 1.0, 1.0, 1.0, 0.94, 0.85, 0.72, 0.58, 0.46, 0.34,
];

export function AudioListeningScreen({
  title,
  authorLabel,
  salonLabel: _salonLabel,
  isRoman,
  currentChapterNumber,
  totalChapters,
  chapterTitle,
  controller,
  paragraphFocusMode = false,
  onChangeParagraphFocusMode,
  onPrevChapter,
  onNextChapter,
  onClose,
}: AudioListeningScreenProps) {
  const [nightAmbiance, setNightAmbiance] = useState(true);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Smooth vocal cadence envelope driven by speaking state + word boundary impulses
  const [bars, setBars] = useState<number[]>(() =>
    SPEECH_BAR_WEIGHTS.map((w) => w * 0.22)
  );
  const impulseRef = useRef(0);
  const phaseRef = useRef(0);

  useEffect(() => {
    if (controller.isSpeakingNow) {
      impulseRef.current = 1;
    }
  }, [controller.wordPulseTick, controller.isSpeakingNow]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!controller.isSpeakingNow || prefersReducedMotion) {
      setBars(
        SPEECH_BAR_WEIGHTS.map((w) =>
          controller.isSpeakingNow ? Math.max(0.28, w * 0.62) : Math.max(0.18, w * 0.22)
        )
      );
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.06, (now - lastTime) / 1000);
      lastTime = now;
      phaseRef.current += dt * (4.6 * Math.max(0.85, controller.speechRate));
      impulseRef.current = Math.max(0.18, impulseRef.current - dt * 2.1);

      const t = phaseRef.current;
      const energy = impulseRef.current;

      const nextBars = SPEECH_BAR_WEIGHTS.map((weight, idx) => {
        const waveA = Math.sin(t * 2.1 + idx * 0.68) * 0.5 + 0.5;
        const waveB = Math.sin(t * 3.5 - idx * 0.43) * 0.5 + 0.5;
        const speechMod = 0.32 + 0.42 * waveA + 0.26 * waveB;
        const level = weight * (0.28 + energy * 0.72 * speechMod);
        return Math.min(1, Math.max(0.18, level));
      });

      setBars(nextBars);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [controller.isSpeakingNow, controller.speechRate]);

  // Keep screen awake on compatible mobile browsers during car listening
  useEffect(() => {
    let sentinel: { release: () => Promise<void> } | null = null;
    let cancelled = false;

    const navWithWakeLock = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };

    if (controller.isPlaying && !controller.isPaused && navWithWakeLock.wakeLock) {
      void navWithWakeLock.wakeLock
        .request('screen')
        .then((lock) => {
          if (cancelled) {
            void lock.release().catch(() => {});
            return;
          }
          sentinel = lock;
          setWakeLockActive(true);
        })
        .catch(() => {
          setWakeLockActive(false);
        });
    } else {
      setWakeLockActive(false);
    }

    return () => {
      cancelled = true;
      setWakeLockActive(false);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [controller.isPlaying, controller.isPaused]);

  const highlightedSpokenChunk = useMemo(() => {
    const raw = controller.activeChunkText;
    if (!raw) return null;
    const start = controller.activeWordStart;
    if (start === null || start < 0 || start >= raw.length) {
      return <span>{raw}</span>;
    }

    let end =
      controller.activeWordLength && controller.activeWordLength > 0
        ? start + controller.activeWordLength
        : raw.indexOf(' ', start);
    if (end === -1 || end <= start) end = raw.length;
    end = Math.min(raw.length, end);

    const before = raw.slice(0, start);
    const word = raw.slice(start, end);
    const after = raw.slice(end);

    return (
      <>
        <span>{before}</span>
        <mark
          className={
            nightAmbiance
              ? 'bg-amber-300/25 text-amber-200 rounded px-1 py-0.5'
              : 'bg-[#1B365D]/15 text-[#1B365D] rounded px-1 py-0.5 font-semibold'
          }
        >
          {word}
        </mark>
        <span>{after}</span>
      </>
    );
  }, [
    controller.activeChunkText,
    controller.activeWordStart,
    controller.activeWordLength,
    nightAmbiance,
  ]);

  const isAdFormat = controller.audioFormat === 'audiodescription';
  const isCarFormat = controller.audioFormat === 'story';

  const rootSurface = nightAmbiance
    ? isAdFormat
      ? 'bg-[#0C1915] text-[#EAF5F0]'
      : isCarFormat
        ? 'bg-[#0F172A] text-[#F1F5F9]'
        : 'bg-[#121110] text-[#F4EFE6]'
    : isAdFormat
      ? 'bg-[#EEF5F1] text-[#112621]'
      : 'bg-[#FBF9F5] text-stone-900';

  const cardSurface = nightAmbiance
    ? isAdFormat
      ? 'bg-[#132620] border-[#224237] text-[#EAF5F0]'
      : isCarFormat
        ? 'bg-[#162238] border-[#253654] text-[#F1F5F9]'
        : 'bg-[#1C1A18] border-[#2E2A26] text-[#F4EFE6]'
    : isAdFormat
      ? 'bg-white border-[#C4DDD1] text-[#112621]'
      : 'bg-white border-stone-200 text-stone-900';

  const secondaryBtn = nightAmbiance
    ? isAdFormat
      ? 'border-[#274A3E] bg-[#183129] text-[#E2F2EB] hover:border-emerald-300/60'
      : isCarFormat
        ? 'border-[#2D4061] bg-[#1B2A45] text-[#E2E8F0] hover:border-amber-300/60'
        : 'border-[#332E29] bg-[#23201D] text-[#EDE7DC] hover:border-amber-300/60'
    : isAdFormat
      ? 'border-[#BDD6CA] bg-white text-[#112621] hover:border-[#145344]'
      : 'border-stone-200 bg-white text-stone-800 hover:border-[#1B365D]';

  const primaryBtn = nightAmbiance
    ? isAdFormat
      ? 'bg-emerald-300 text-stone-950 border-emerald-300 hover:bg-emerald-200'
      : 'bg-amber-300 text-stone-950 border-amber-300 hover:bg-amber-200'
    : isAdFormat
      ? 'bg-[#145344] text-white border-[#145344] hover:bg-[#0F4236]'
      : 'bg-[#1B365D] text-white border-[#1B365D] hover:bg-[#132744]';

  const currentParaDisplay =
    controller.activeParagraphIndex !== null
      ? controller.activeParagraphIndex + 1
      : controller.isPlaying
        ? 0
        : 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Écran d’écoute audio : ${title}`}
      className={`fixed inset-0 z-[70] flex flex-col overflow-hidden transition-colors ${rootSurface}`}
    >
      {/* Minimal Top Bar */}
      <header
        className={`px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b flex items-center justify-between gap-3 shrink-0 ${
          nightAmbiance ? 'border-[#2B2723]' : 'border-stone-200'
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 className="font-display text-base sm:text-lg font-medium truncate">
            {title}
          </h2>
          <p className="text-xs opacity-70 truncate">
            {authorLabel}
            {chapterTitle ? ` · ${chapterTitle}` : isRoman ? ` · Ch. ${currentChapterNumber}/${totalChapters}` : ''}
            {wakeLockActive ? '' : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSetupModal(true)}
            aria-label="Réglages audio"
            title="Réglages audio"
            className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtn}`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Réglages</span>
          </button>

          <button
            type="button"
            onClick={() => setNightAmbiance((prev) => !prev)}
            aria-label={nightAmbiance ? 'Ambiance jour' : 'Ambiance nuit'}
            className={`min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-lg border inline-flex items-center justify-center transition-colors ${secondaryBtn}`}
          >
            {nightAmbiance ? (
              <Sun className="w-4 h-4 text-amber-200" />
            ) : (
              <Moon className="w-4 h-4 text-[#1B365D]" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Revenir au texte"
            className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${secondaryBtn}`}
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Texte</span>
          </button>
        </div>
      </header>

      {/* Scrollable Center Stage */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-8">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Speaking Voice Pulse Visualizer */}
          <section
            aria-label="Pulsation vocale de la lecture"
            className={`rounded-2xl border p-6 sm:p-8 flex flex-col items-center text-center space-y-5 ${cardSurface}`}
          >
            <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
              {/* Concentric organic ripples when speaking */}
              <div
                aria-hidden="true"
                className={`absolute inset-0 rounded-full border transition-opacity duration-300 ${
                  nightAmbiance ? 'border-amber-200/35' : 'border-[#1B365D]/30'
                } ${
                  controller.isSpeakingNow
                    ? 'lisiere-voice-ring-outer opacity-100'
                    : 'opacity-20 scale-95'
                }`}
              />
              <div
                aria-hidden="true"
                className={`absolute inset-4 rounded-full border transition-opacity duration-300 ${
                  nightAmbiance ? 'border-amber-200/50' : 'border-[#1B365D]/45'
                } ${
                  controller.isSpeakingNow
                    ? 'lisiere-voice-ring-inner opacity-100'
                    : 'opacity-25 scale-95'
                }`}
              />

              {/* Central Vocal Core */}
              <button
                type="button"
                onClick={controller.startOrTogglePlay}
                aria-label={
                  controller.isPlaying && !controller.isPaused
                    ? 'Mettre la lecture audio en pause'
                    : 'Lancer ou reprendre la lecture audio'
                }
                className={`relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-full border flex flex-col items-center justify-center gap-1 shadow-lg transition-transform active:scale-95 ${
                  controller.isSpeakingNow
                    ? nightAmbiance
                      ? 'bg-amber-200 text-stone-950 border-amber-100'
                      : 'bg-[#1B365D] text-white border-[#1B365D]'
                    : nightAmbiance
                      ? 'bg-[#262320] text-amber-200 border-[#3A342E] hover:border-amber-200/60'
                      : 'bg-[#F3F6FA] text-[#1B365D] border-[#C9D6E8] hover:border-[#1B365D]'
                }`}
              >
                {controller.isSpeakingNow ? (
                  <>
                    <AudioLines className="w-8 h-8" />
                    <span className="text-[11px] font-semibold">
                      {controller.isTestingVoice ? 'Aperçu' : 'En voix'}
                    </span>
                  </>
                ) : (
                  <>
                    <Play className="w-8 h-8 fill-current translate-x-0.5" />
                    <span className="text-[11px] font-semibold">
                      {controller.isPaused ? 'Reprendre' : 'Écouter'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* 15-bar Speech Cadence Pulse */}
            <div
              aria-hidden="true"
              className="h-11 flex items-center justify-center gap-1.5 sm:gap-2 px-4"
            >
              {bars.slice(0, SPEECH_BAR_COUNT).map((level, idx) => (
                <span
                  key={idx}
                  style={{
                    transform: `scaleY(${level.toFixed(3)})`,
                    opacity: controller.isSpeakingNow ? 0.45 + level * 0.55 : 0.25,
                  }}
                  className={`w-1.5 sm:w-2 h-10 rounded-full origin-center transition-[transform,opacity] duration-75 ${
                    nightAmbiance ? 'bg-amber-200' : 'bg-[#1B365D]'
                  }`}
                />
              ))}
            </div>

            {/* Live Spoken Phrase */}
            {controller.activeChunkText ? (
              <div
                className={`w-full rounded-xl border p-4 sm:p-5 text-left ${
                  nightAmbiance
                    ? 'bg-[#151413] border-[#2C2824]'
                    : 'bg-[#FBF9F5] border-stone-200'
                }`}
              >
                <p className="font-display text-lg sm:text-xl leading-relaxed">
                  {highlightedSpokenChunk}
                </p>
              </div>
            ) : (
              <p className="text-xs opacity-65">
                Appuyez sur Écouter pour démarrer
              </p>
            )}
          </section>
        </div>
      </main>

      {/* Car-Friendly Bottom Transport Bar */}
      <footer
        className={`px-4 sm:px-8 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t shrink-0 ${
          nightAmbiance
            ? 'bg-[#171513] border-[#2B2723]'
            : 'bg-white border-stone-200'
        }`}
      >
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Progress */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs opacity-80 tabular-nums">
              <span>
                Paragraphe {currentParaDisplay} / {Math.max(1, controller.totalParagraphs)}
              </span>
              <span>
                {controller.progressPercent}% · ~{controller.remainingMinutes} min restantes
              </span>
            </div>
            <div
              aria-hidden="true"
              className={`h-1.5 w-full rounded-full overflow-hidden ${
                nightAmbiance ? 'bg-[#2C2824]' : 'bg-stone-200'
              }`}
            >
              <div
                style={{ width: `${controller.progressPercent}%` }}
                className={`h-full transition-[width] duration-300 ${
                  nightAmbiance ? 'bg-amber-200' : 'bg-[#1B365D]'
                }`}
              />
            </div>
          </div>

          {/* Primary Car Buttons */}
          <div className="flex items-center justify-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={controller.restartWithDescription}
              aria-label="Reprendre depuis le début"
              className={`min-h-[52px] min-w-[52px] px-3 rounded-xl border inline-flex items-center justify-center transition-colors ${secondaryBtn}`}
            >
              <RotateCcw className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(-1)}
              aria-label="Paragraphe précédent"
              className={`min-h-[56px] flex-1 max-w-[130px] px-3 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors ${secondaryBtn}`}
            >
              <SkipBack className="w-5 h-5" />
              <span className="hidden min-[400px]:inline">Précédent</span>
            </button>

            <button
              type="button"
              onClick={controller.startOrTogglePlay}
              aria-label={
                controller.isPlaying && !controller.isPaused
                  ? 'Pause'
                  : 'Écouter'
              }
              className={`min-h-[60px] min-w-[116px] sm:min-w-[144px] px-5 rounded-2xl border text-base font-semibold inline-flex items-center justify-center gap-2 shadow-md transition-transform active:scale-95 ${primaryBtn}`}
            >
              {controller.isPlaying && !controller.isPaused ? (
                <>
                  <Pause className="w-5 h-5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span>{controller.isPaused ? 'Reprendre' : 'Écouter'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(1)}
              aria-label="Paragraphe suivant"
              className={`min-h-[56px] flex-1 max-w-[130px] px-3 rounded-xl border text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors ${secondaryBtn}`}
            >
              <span className="hidden min-[400px]:inline">Suivant</span>
              <SkipForward className="w-5 h-5" />
            </button>

            {controller.isPlaying && (
              <button
                type="button"
                onClick={controller.stop}
                aria-label="Arrêter la lecture audio"
                className={`min-h-[52px] min-w-[52px] px-3 rounded-xl border inline-flex items-center justify-center transition-colors ${secondaryBtn}`}
              >
                <Square className="w-4 h-4 fill-current" />
              </button>
            )}
          </div>

          {/* Multi-Chapter Quick Navigation */}
          {isRoman && totalChapters > 1 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={currentChapterNumber <= 1}
                onClick={onPrevChapter}
                className={`min-h-[44px] flex-1 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors ${secondaryBtn}`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Chapitre précédent</span>
              </button>
              <button
                type="button"
                disabled={currentChapterNumber >= totalChapters}
                onClick={onNextChapter}
                className={`min-h-[44px] flex-1 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40 transition-colors ${secondaryBtn}`}
              >
                <span>Chapitre suivant</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </footer>
      <AudioReadingSetupModal
        open={showSetupModal}
        onClose={() => setShowSetupModal(false)}
        storyTitle={title}
        controller={controller}
        paragraphFocusMode={paragraphFocusMode}
        defaultOpenListeningScreen={true}
        isUpdatingActiveSession={controller.isPlaying}
        onConfirmLaunch={({ openListeningScreen, paragraphFocus }) => {
          onChangeParagraphFocusMode?.(paragraphFocus);
          setShowSetupModal(false);
          if (!openListeningScreen) {
            onClose();
          }
        }}
      />
    </div>
  );
}
