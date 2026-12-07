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
  const [isAppDark, setIsAppDark] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );
  const [showSetupModal, setShowSetupModal] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const orbWrapperRef = useRef<HTMLButtonElement | null>(null);

  // Stay strictly synced with the app's active Light / Dark mode
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsAppDark(root.classList.contains('dark'));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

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

  // Keep screen awake on compatible mobile browsers during listening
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
        <span className="text-stone-900 dark:text-white font-medium transition-colors duration-150">
          {word}
        </span>
        <span>{after}</span>
      </>
    );
  }, [
    controller.activeChunkText,
    controller.activeWordStart,
    controller.activeWordLength,
  ]);

  const currentParaDisplay =
    controller.activeParagraphIndex !== null
      ? controller.activeParagraphIndex + 1
      : 1;

  const ghostIconBtn =
    'min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] transition-colors';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Écran d’écoute audio : ${title}`}
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-[#FAF8F5] dark:bg-[#080A0F] text-stone-900 dark:text-slate-100 transition-colors duration-300"
    >
      {/* Whisper-Quiet Top Bar */}
      <header className="px-6 sm:px-10 pt-[max(1.1rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base sm:text-lg font-medium tracking-tight text-stone-900 dark:text-slate-100 truncate">
            {title}
          </h2>
          <p className="text-xs text-stone-400 dark:text-slate-500 truncate mt-0.5">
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
            className={ghostIconBtn}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('lisiere:toggle-theme'))}
            aria-label={isAppDark ? 'Passer en mode diurne' : 'Passer en mode nocturne'}
            title={isAppDark ? 'Mode diurne' : 'Mode nocturne'}
            className={ghostIconBtn}
          >
            {isAppDark ? (
              <Sun className="w-[18px] h-[18px]" strokeWidth={1.75} />
            ) : (
              <Moon className="w-[18px] h-[18px]" strokeWidth={1.75} />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Revenir au texte"
            title="Revenir au texte"
            className={ghostIconBtn}
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      {/* Open Minimalist Center Sanctuary */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 sm:px-10 py-4 overflow-y-auto">
        <div className="w-full max-w-lg mx-auto flex flex-col items-center text-center space-y-10">
          {/* Feathered Floating Orb */}
          <div className="relative flex items-center justify-center">
            <div
              aria-hidden="true"
              className={`absolute w-64 h-64 sm:w-72 sm:h-72 rounded-full blur-3xl transition-opacity duration-700 pointer-events-none bg-[#1B365D]/[0.07] dark:bg-[#93B4E2]/[0.11] ${
                controller.isSpeakingNow ? 'opacity-100' : 'opacity-45'
              }`}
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
                  'radial-gradient(circle closest-side, #000 56%, rgba(0,0,0,0.48) 78%, transparent 100%)',
                WebkitMaskImage:
                  'radial-gradient(circle closest-side, #000 56%, rgba(0,0,0,0.48) 78%, transparent 100%)',
              }}
              className="relative z-10 w-48 h-48 sm:w-56 sm:h-56 rounded-full overflow-hidden shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 dark:focus-visible:ring-white/40"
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

          {/* Unboxed Literary Caption */}
          <div className="w-full max-w-md min-h-[5.25rem] flex flex-col items-center justify-center space-y-3">
            {controller.isLoadingAudio ? (
              <div className="inline-flex items-center gap-2 text-xs text-stone-400 dark:text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Préparation de la voix…</span>
              </div>
            ) : controller.activeChunkText ? (
              <p className="font-display text-lg sm:text-[21px] leading-[1.55] tracking-[-0.01em] line-clamp-3 text-stone-400 dark:text-slate-500 transition-opacity duration-300">
                {highlightedCaption}
              </p>
            ) : (
              <p className="text-xs tracking-wide text-stone-400 dark:text-slate-500">
                Toucher l’orbe pour écouter
              </p>
            )}

            {controller.voiceError && (
              <div className="w-full rounded-xl border border-rose-300/70 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3 text-left">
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

      {/* Hairline Minimal Bottom Transport */}
      <footer className="px-6 sm:px-10 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shrink-0">
        <div className="max-w-xs sm:max-w-sm mx-auto space-y-5">
          {/* Hairline Progress */}
          <div className="space-y-2">
            <div
              aria-hidden="true"
              className="h-[2px] w-full rounded-full overflow-hidden bg-stone-200 dark:bg-white/[0.08]"
            >
              <div
                style={{ width: `${controller.progressPercent}%` }}
                className="h-full bg-stone-900 dark:bg-white transition-[width] duration-300"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-stone-400 dark:text-slate-500 tabular-nums">
              <span>
                {currentParaDisplay} / {Math.max(1, controller.totalParagraphs)}
              </span>
              <span>{controller.speechRate}×</span>
              <span>~{controller.remainingMinutes} min</span>
            </div>
          </div>

          {/* Sculptural 3-Control Transport */}
          <div className="flex items-center justify-center gap-8">
            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(-1)}
              aria-label="Paragraphe précédent"
              className={`${ghostIconBtn} min-h-[48px] min-w-[48px] disabled:opacity-25`}
            >
              <SkipBack className="w-5 h-5" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={controller.startOrTogglePlay}
              aria-label={
                controller.isPlaying && !controller.isPaused
                  ? 'Mettre en pause'
                  : 'Écouter'
              }
              className="w-14 h-14 rounded-full inline-flex items-center justify-center bg-stone-900 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 active:scale-95 shadow-sm transition-all"
            >
              {controller.isPlaying && !controller.isPaused ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              disabled={controller.totalParagraphs === 0}
              onClick={() => controller.stepParagraph(1)}
              aria-label="Paragraphe suivant"
              className={`${ghostIconBtn} min-h-[48px] min-w-[48px] disabled:opacity-25`}
            >
              <SkipForward className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          {/* Quiet Multi-Chapter Switcher */}
          {isRoman && totalChapters > 1 && (
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                disabled={currentChapterNumber <= 1}
                onClick={onPrevChapter}
                aria-label="Chapitre précédent"
                className="min-h-[40px] px-2 text-[11px] text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-white disabled:opacity-25 inline-flex items-center gap-1 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Ch. préc.</span>
              </button>
              <button
                type="button"
                disabled={currentChapterNumber >= totalChapters}
                onClick={onNextChapter}
                aria-label="Chapitre suivant"
                className="min-h-[40px] px-2 text-[11px] text-stone-400 dark:text-slate-500 hover:text-stone-900 dark:hover:text-white disabled:opacity-25 inline-flex items-center gap-1 transition-colors"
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
