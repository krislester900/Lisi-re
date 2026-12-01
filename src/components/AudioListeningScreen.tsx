import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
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

const FLOATING_ORB_VIDEO_SRC =
  '/assets/aistudio/Floating_Blue_Object_Wallpaper_Sites_layout__Mobile_app_desi_eb1590d4.mp4';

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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const orbWrapperRef = useRef<HTMLButtonElement | null>(null);

  // Sync looping 3D orb video playback strictly with speaking state (respecting reduced motion)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (controller.isSpeakingNow && !prefersReducedMotion) {
      video.playbackRate = Math.min(1.4, Math.max(0.85, controller.speechRate));
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [controller.isSpeakingNow, controller.speechRate]);

  // Subtle 60fps amplitude breathing on the orb container driven by real vocal energy
  useEffect(() => {
    const wrapper = orbWrapperRef.current;
    if (!wrapper) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!controller.isSpeakingNow || prefersReducedMotion) {
      wrapper.style.transform = 'scale(1)';
      return;
    }

    let rafId = 0;
    let smoothed = 0;

    const tick = () => {
      const level = controller.getAudioLevel();
      smoothed += (level - smoothed) * 0.25;
      const scale = 1 + smoothed * 0.065;
      wrapper.style.transform = `scale(${scale.toFixed(4)})`;
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      wrapper.style.transform = 'scale(1)';
    };
  }, [controller.isSpeakingNow, controller.getAudioLevel]);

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
              ? 'bg-sky-400/25 text-sky-200 rounded px-1 py-0.5'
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
        ? 'bg-[#0B1220] text-[#F1F5F9]'
        : 'bg-[#0F131A] text-[#EEF2F7]'
    : isAdFormat
      ? 'bg-[#EEF5F1] text-[#112621]'
      : 'bg-[#FBF9F5] text-stone-900';

  const cardSurface = nightAmbiance
    ? isAdFormat
      ? 'bg-[#132620] border-[#224237] text-[#EAF5F0]'
      : isCarFormat
        ? 'bg-[#111B2E] border-[#1F3150] text-[#F1F5F9]'
        : 'bg-[#161C26] border-[#253042] text-[#EEF2F7]'
    : isAdFormat
      ? 'bg-white border-[#C4DDD1] text-[#112621]'
      : 'bg-white border-stone-200 text-stone-900';

  const secondaryBtn = nightAmbiance
    ? isAdFormat
      ? 'border-[#274A3E] bg-[#183129] text-[#E2F2EB] hover:border-emerald-300/60'
      : isCarFormat
        ? 'border-[#263B5E] bg-[#16233B] text-[#E2E8F0] hover:border-sky-400/60'
        : 'border-[#2B374B] bg-[#1D2532] text-[#E2E8F0] hover:border-sky-400/60'
    : isAdFormat
      ? 'border-[#BDD6CA] bg-white text-[#112621] hover:border-[#145344]'
      : 'border-stone-200 bg-white text-stone-800 hover:border-[#1B365D]';

  const primaryBtn = nightAmbiance
    ? isAdFormat
      ? 'bg-emerald-300 text-stone-950 border-emerald-300 hover:bg-emerald-200'
      : 'bg-sky-400 text-slate-950 border-sky-400 hover:bg-sky-300'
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
          nightAmbiance ? 'border-[#1F2A3C]' : 'border-stone-200'
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <h2 className="font-display text-base sm:text-lg font-medium truncate">
            {title}
          </h2>
          <p className="text-xs opacity-70 truncate">
            {authorLabel}
            {chapterTitle
              ? ` · ${chapterTitle}`
              : isRoman
                ? ` · Ch. ${currentChapterNumber}/${totalChapters}`
                : ''}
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
              <Sun className="w-4 h-4 text-sky-300" />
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
          <section
            aria-label="Animation de la lecture audio"
            className={`rounded-2xl border p-6 sm:p-8 flex flex-col items-center text-center space-y-5 ${cardSurface}`}
          >
            {/* Floating Blue 3D Animation Orb */}
            <button
              ref={orbWrapperRef}
              type="button"
              onClick={controller.startOrTogglePlay}
              aria-label={
                controller.isPlaying && !controller.isPaused
                  ? 'Mettre la lecture audio en pause'
                  : 'Lancer ou reprendre la lecture audio'
              }
              className={`relative w-44 h-44 sm:w-52 sm:h-52 rounded-full overflow-hidden shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition-shadow duration-300 ${
                controller.isSpeakingNow
                  ? 'shadow-[0_14px_44px_-8px_rgba(56,189,248,0.55)]'
                  : 'shadow-[0_10px_30px_-10px_rgba(37,99,235,0.35)] opacity-90 hover:opacity-100'
              }`}
            >
              <video
                ref={videoRef}
                src={FLOATING_ORB_VIDEO_SRC}
                muted
                loop
                playsInline
                preload="auto"
                onLoadedData={(e) => {
                  const el = e.currentTarget;
                  if (el.paused && el.currentTime === 0) {
                    el.currentTime = 0.05;
                  }
                }}
                aria-hidden="true"
                className="w-full h-full object-cover scale-[1.9] pointer-events-none select-none"
              />
            </button>

            {controller.isLoadingAudio && (
              <div className="inline-flex items-center gap-2 text-xs opacity-80">
                <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                <span>Préparation de la voix…</span>
              </div>
            )}

            {controller.voiceError && (
              <div className="w-full rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3 text-left">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{controller.voiceError}</span>
                </div>
                {controller.isBrowserSpeechSupported && controller.voiceEngine === 'neural' && (
                  <button
                    type="button"
                    onClick={() => controller.setVoiceEngine('browser')}
                    className="shrink-0 underline font-medium hover:opacity-80 whitespace-nowrap"
                  >
                    Voix appareil
                  </button>
                )}
              </div>
            )}

            {/* Live Spoken Phrase */}
            {controller.activeChunkText ? (
              <div
                className={`w-full rounded-xl border p-4 sm:p-5 text-left ${
                  nightAmbiance
                    ? 'bg-[#0E1523] border-[#1E2B42]'
                    : 'bg-[#FBF9F5] border-stone-200'
                }`}
              >
                <p className="font-display text-lg sm:text-xl leading-relaxed">
                  {highlightedSpokenChunk}
                </p>
              </div>
            ) : (
              !controller.isLoadingAudio && (
                <p className="text-xs opacity-65">
                  Appuyez sur l’animation ou sur Écouter pour démarrer
                </p>
              )
            )}
          </section>
        </div>
      </main>

      {/* Car-Friendly Bottom Transport Bar */}
      <footer
        className={`px-4 sm:px-8 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t shrink-0 ${
          nightAmbiance
            ? 'bg-[#0F1727] border-[#1F2A3C]'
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
                nightAmbiance ? 'bg-[#1E2A40]' : 'bg-stone-200'
              }`}
            >
              <div
                style={{ width: `${controller.progressPercent}%` }}
                className={`h-full transition-[width] duration-300 ${
                  nightAmbiance ? 'bg-sky-400' : 'bg-[#1B365D]'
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
