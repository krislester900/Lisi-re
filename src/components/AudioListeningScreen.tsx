import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Moon,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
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

function sliceCaptionWindow(
  raw: string,
  wordStart: number | null,
  wordLength: number | null,
  maxChars = 125
): {
  text: string;
  localWordStart: number | null;
  localWordLength: number | null;
} {
  if (!raw || raw.length <= maxChars) {
    return {
      text: raw,
      localWordStart: wordStart,
      localWordLength: wordLength,
    };
  }

  const anchor =
    wordStart !== null && wordStart >= 0 && wordStart < raw.length ? wordStart : 0;
  let winStart = Math.max(0, anchor - Math.floor(maxChars * 0.36));
  let winEnd = Math.min(raw.length, winStart + maxChars);

  if (winEnd === raw.length) {
    winStart = Math.max(0, raw.length - maxChars);
  }

  if (winStart > 0) {
    const nextSpace = raw.indexOf(' ', winStart);
    if (nextSpace !== -1 && nextSpace < anchor) {
      winStart = nextSpace + 1;
    }
  }

  if (winEnd < raw.length) {
    const prevSpace = raw.lastIndexOf(' ', winEnd);
    const minEnd = anchor + (wordLength ?? 6);
    if (prevSpace > minEnd) {
      winEnd = prevSpace;
    }
  }

  const prefix = winStart > 0 ? '… ' : '';
  const suffix = winEnd < raw.length ? ' …' : '';
  const slice = raw.slice(winStart, winEnd).trim();
  const trimOffset = raw.slice(winStart, winEnd).search(/\S|$/);

  const localStart =
    wordStart !== null && wordStart >= winStart && wordStart < winEnd
      ? prefix.length + Math.max(0, wordStart - winStart - trimOffset)
      : null;

  return {
    text: `${prefix}${slice}${suffix}`,
    localWordStart: localStart,
    localWordLength: localStart !== null ? wordLength : null,
  };
}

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
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [controller.isPlaying, controller.isPaused]);

  const highlightedCaption = useMemo(() => {
    const raw = controller.activeChunkText;
    if (!raw) return null;

    const { text, localWordStart, localWordLength } = sliceCaptionWindow(
      raw,
      controller.activeWordStart,
      controller.activeWordLength
    );

    if (localWordStart === null || localWordStart < 0 || localWordStart >= text.length) {
      return <span>{text}</span>;
    }

    let end =
      localWordLength && localWordLength > 0
        ? localWordStart + localWordLength
        : text.indexOf(' ', localWordStart);
    if (end === -1 || end <= localWordStart) end = text.length;
    end = Math.min(text.length, end);

    const before = text.slice(0, localWordStart);
    const word = text.slice(localWordStart, end);
    const after = text.slice(end);

    return (
      <>
        <span>{before}</span>
        <span
          className={
            nightAmbiance
              ? 'text-white font-medium'
              : 'text-[#1B365D] font-semibold'
          }
        >
          {word}
        </span>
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

  const rootSurface = nightAmbiance
    ? isAdFormat
      ? 'bg-[#07110E] text-[#E6F2EC]'
      : 'bg-[#060911] text-[#EAEFF7]'
    : isAdFormat
      ? 'bg-[#EFF6F2] text-[#112621]'
      : 'bg-[#FAF8F4] text-stone-900';

  const ghostBtn = nightAmbiance
    ? 'text-slate-300/70 hover:text-white hover:bg-white/[0.06]'
    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-900/[0.05]';

  const playCircleBtn = nightAmbiance
    ? isAdFormat
      ? 'bg-emerald-300 text-stone-950 hover:bg-emerald-200'
      : 'bg-white text-slate-950 hover:bg-sky-100'
    : isAdFormat
      ? 'bg-[#145344] text-white hover:bg-[#0F4236]'
      : 'bg-[#1B365D] text-white hover:bg-[#132744]';

  const currentParaDisplay =
    controller.activeParagraphIndex !== null
      ? controller.activeParagraphIndex + 1
      : 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Écran d’écoute audio : ${title}`}
      className={`fixed inset-0 z-[70] flex flex-col overflow-hidden transition-colors duration-300 ${rootSurface}`}
    >
      {/* Borderless Whisper-Quiet Top Bar */}
      <header className="px-5 sm:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base sm:text-lg font-medium truncate opacity-90">
            {title}
          </h2>
          <p className="text-xs opacity-45 truncate mt-0.5">
            {authorLabel}
            {chapterTitle
              ? ` · ${chapterTitle}`
              : isRoman
                ? ` · Ch. ${currentChapterNumber}/${totalChapters}`
                : ''}
          </p>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSetupModal(true)}
            aria-label="Réglages audio"
            title="Réglages audio"
            className={`min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center transition-colors ${ghostBtn}`}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setNightAmbiance((prev) => !prev)}
            aria-label={nightAmbiance ? 'Ambiance jour' : 'Ambiance nuit'}
            className={`min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center transition-colors ${ghostBtn}`}
          >
            {nightAmbiance ? (
              <Sun className="w-[18px] h-[18px]" />
            ) : (
              <Moon className="w-[18px] h-[18px]" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Revenir au texte"
            className={`min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center transition-colors ${ghostBtn}`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Open Minimalist Center Sanctuary */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 sm:px-10 py-4 overflow-y-auto">
        <div className="w-full max-w-xl mx-auto flex flex-col items-center text-center space-y-8">
          {/* Seamless Floating Blue 3D Orb (feathered edge mask removes pale backdrop ring) */}
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className={`absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full blur-3xl transition-opacity duration-700 pointer-events-none ${
                nightAmbiance ? 'bg-blue-600/25' : 'bg-blue-500/15'
              } ${controller.isSpeakingNow ? 'opacity-100' : 'opacity-45'}`}
            />

            <button
              ref={orbWrapperRef}
              type="button"
              onClick={controller.startOrTogglePlay}
              aria-label={
                controller.isPlaying && !controller.isPaused
                  ? 'Mettre la lecture audio en pause'
                  : 'Lancer ou reprendre la lecture audio'
              }
              style={{
                maskImage:
                  'radial-gradient(circle closest-side, #000 68%, rgba(0,0,0,0.6) 85%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(circle closest-side, #000 68%, rgba(0,0,0,0.6) 85%, transparent 100%)',
              }}
              className="relative z-10 w-52 h-52 sm:w-60 sm:h-60 rounded-full overflow-hidden shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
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
                className="w-full h-full object-cover scale-[2.12] pointer-events-none select-none"
              />
            </button>
          </div>

          {/* Unboxed Calm Caption / Subtle State */}
          <div className="w-full max-w-md min-h-[4.75rem] flex flex-col items-center justify-center space-y-3">
            {controller.isLoadingAudio ? (
              <div className="inline-flex items-center gap-2 text-xs opacity-60">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Préparation de la voix…</span>
              </div>
            ) : controller.activeChunkText ? (
              <p
                className={`font-display text-lg sm:text-xl leading-relaxed line-clamp-3 transition-opacity duration-300 ${
                  nightAmbiance ? 'text-slate-300/65' : 'text-stone-600/80'
                }`}
              >
                {highlightedCaption}
              </p>
            ) : (
              <p className="text-xs tracking-wide opacity-45">
                Toucher l’animation pour écouter
              </p>
            )}

            {controller.voiceError && (
              <div className="w-full rounded-xl bg-rose-500/10 px-4 py-2 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3 text-left">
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
          </div>
        </div>
      </main>

      {/* Borderless Minimal Bottom Transport */}
      <footer className="px-6 sm:px-10 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))] shrink-0">
        <div className="max-w-sm mx-auto space-y-4">
          {/* Hairline Progress */}
          <div className="space-y-1.5">
            <div
              aria-hidden="true"
              className={`h-[2px] w-full rounded-full overflow-hidden ${
                nightAmbiance ? 'bg-white/10' : 'bg-stone-900/10'
              }`}
            >
              <div
                style={{ width: `${controller.progressPercent}%` }}
                className={`h-full transition-[width] duration-300 ${
                  nightAmbiance
                    ? isAdFormat
                      ? 'bg-emerald-300'
                      : 'bg-sky-400'
                    : isAdFormat
                      ? 'bg-[#145344]'
                      : 'bg-[#1B365D]'
                }`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] opacity-40 tabular-nums">
              <span>
                {currentParaDisplay} / {Math.max(1, controller.totalParagraphs)}
              </span>
              <span>~{controller.remainingMinutes} min</span>
            </div>
          </div>

          {/* Pure 3-Control Transport */}
          <div className="flex items-center justify-center gap-8">
            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(-1)}
              aria-label="Paragraphe précédent"
              className={`min-h-[48px] min-w-[48px] rounded-full inline-flex items-center justify-center disabled:opacity-30 transition-colors ${ghostBtn}`}
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={controller.startOrTogglePlay}
              aria-label={
                controller.isPlaying && !controller.isPaused
                  ? 'Mettre en pause'
                  : 'Écouter'
              }
              className={`w-14 h-14 rounded-full inline-flex items-center justify-center shadow-lg transition-transform active:scale-95 ${playCircleBtn}`}
            >
              {controller.isPlaying && !controller.isPaused ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(1)}
              aria-label="Paragraphe suivant"
              className={`min-h-[48px] min-w-[48px] rounded-full inline-flex items-center justify-center disabled:opacity-30 transition-colors ${ghostBtn}`}
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          {/* Quiet Multi-Chapter Switcher (Only when Roman > 1 chapter) */}
          {isRoman && totalChapters > 1 && (
            <div className="flex items-center justify-center gap-6 pt-0.5">
              <button
                type="button"
                disabled={currentChapterNumber <= 1}
                onClick={onPrevChapter}
                aria-label="Chapitre précédent"
                className="min-h-[36px] px-2 text-[11px] opacity-50 hover:opacity-90 disabled:opacity-20 inline-flex items-center gap-1 transition-opacity"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Ch. préc.</span>
              </button>
              <button
                type="button"
                disabled={currentChapterNumber >= totalChapters}
                onClick={onNextChapter}
                aria-label="Chapitre suivant"
                className="min-h-[36px] px-2 text-[11px] opacity-50 hover:opacity-90 disabled:opacity-20 inline-flex items-center gap-1 transition-opacity"
              >
                <span>Ch. suiv.</span>
                <ChevronRight className="w-3.5 h-3.5" />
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
