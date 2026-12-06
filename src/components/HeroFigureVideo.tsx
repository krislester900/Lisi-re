import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface HeroFigureVideoProps {
  src: string;
  introActive?: boolean;
  onError?: () => void;
  variant?: 'framed' | 'floating';
  mutePosition?: 'bottom-right' | 'top-right';
}

const HERO_VIDEO_MUTED_STORAGE_KEY = 'lisiere_hero_video_muted';

function readStoredHeroVideoMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(HERO_VIDEO_MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredHeroVideoMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HERO_VIDEO_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Hero Figure continuous looping video with automatic audio and mute toggle.
 * - Plays continuously in a loop as soon as loaded/visible.
 * - Unmutes automatically when visible (unless muted by the user, or until first gesture if blocked).
 * - Immediately mutes audio once the user scrolls past the video or hides the tab.
 * - Provides a minimalist bottom-right button to mute/unmute the video at any time.
 */
export function HeroFigureVideo({
  src,
  introActive = false,
  onError,
  variant = 'framed',
  mutePosition = 'bottom-right',
}: HeroFigureVideoProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const muteButtonRef = useRef<HTMLButtonElement | null>(null);
  const isInViewRef = useRef(true);
  const introActiveRef = useRef(introActive);
  introActiveRef.current = introActive;

  const [userMuted, setUserMuted] = useState<boolean>(() => readStoredHeroVideoMuted());
  const userMutedRef = useRef(userMuted);
  userMutedRef.current = userMuted;

  const [effectiveMuted, setEffectiveMuted] = useState<boolean>(userMuted);

  const computeIsInViewport = useCallback((): boolean => {
    const el = containerRef.current;
    if (!el || typeof window === 'undefined') return false;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) return false;

    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(window.innerHeight, rect.bottom);
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);
    const visibleRatio = visibleHeight / rect.height;

    return visibleRatio >= 0.25 && rect.bottom > 40;
  }, []);

  const syncPlaybackAndAudio = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const inView = isInViewRef.current;
    const canHearAudio =
      inView &&
      !introActiveRef.current &&
      !userMutedRef.current &&
      typeof document !== 'undefined' &&
      !document.hidden;

    const ensurePlay = () => {
      if (!video.paused) return;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          video.muted = true;
          setEffectiveMuted(true);
          void video.play().catch(() => {});
        });
      }
    };

    if (!canHearAudio) {
      video.muted = true;
      setEffectiveMuted(true);
      ensurePlay();
      return;
    }

    video.volume = 0.85;
    video.muted = false;
    setEffectiveMuted(false);

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        video.muted = true;
        setEffectiveMuted(true);
        void video.play().catch(() => {});
      });
    } else {
      queueMicrotask(() => {
        if (video.paused && !video.muted) {
          video.muted = true;
          setEffectiveMuted(true);
          void video.play().catch(() => {});
        }
      });
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !effectiveMuted;
    userMutedRef.current = nextMuted;
    setUserMuted(nextMuted);
    writeStoredHeroVideoMuted(nextMuted);

    const video = videoRef.current;
    if (!video) {
      setEffectiveMuted(nextMuted);
      return;
    }

    if (nextMuted) {
      video.muted = true;
      setEffectiveMuted(true);
      return;
    }

    video.volume = 0.85;
    video.muted = false;
    setEffectiveMuted(false);
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        video.muted = true;
        setEffectiveMuted(true);
        void video.play().catch(() => {});
      });
    }
  }, [effectiveMuted]);

  useEffect(() => {
    isInViewRef.current = computeIsInViewport();
    syncPlaybackAndAudio();
  }, [introActive, userMuted, computeIsInViewport, syncPlaybackAndAudio]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateVisibility = () => {
      isInViewRef.current = computeIsInViewport();
      syncPlaybackAndAudio();
    };

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isInViewRef.current =
            entry.isIntersecting && entry.intersectionRatio >= 0.25;
          syncPlaybackAndAudio();
        },
        {
          threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
        }
      );
      observer.observe(container);
    }

    const handleGestureUnlock = (event: Event) => {
      if (
        muteButtonRef.current &&
        event.target instanceof Node &&
        muteButtonRef.current.contains(event.target)
      ) {
        return;
      }
      if (
        !userMutedRef.current &&
        isInViewRef.current &&
        !introActiveRef.current &&
        !document.hidden
      ) {
        syncPlaybackAndAudio();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (videoRef.current) {
          videoRef.current.muted = true;
          setEffectiveMuted(true);
        }
      } else {
        updateVisibility();
      }
    };

    window.addEventListener('scroll', updateVisibility, { passive: true });
    window.addEventListener('resize', updateVisibility, { passive: true });
    window.addEventListener('pointerdown', handleGestureUnlock, { passive: true });
    window.addEventListener('touchstart', handleGestureUnlock, { passive: true });
    window.addEventListener('keydown', handleGestureUnlock, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const video = videoRef.current;
    const handleCanPlay = () => syncPlaybackAndAudio();
    const handleVolumeChange = () => {
      if (video) {
        setEffectiveMuted(video.muted || video.volume === 0);
      }
    };
    const handleBrowserForcedPause = () => {
      if (video && !video.muted && !document.hidden) {
        video.muted = true;
        setEffectiveMuted(true);
        void video.play().catch(() => {});
      }
    };
    const handleEnded = () => {
      if (video) {
        video.currentTime = 0;
        void video.play().catch(() => {});
      }
    };

    if (video) {
      video.addEventListener('canplay', handleCanPlay);
      video.addEventListener('volumechange', handleVolumeChange);
      video.addEventListener('pause', handleBrowserForcedPause);
      video.addEventListener('ended', handleEnded);
    }

    updateVisibility();

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', updateVisibility);
      window.removeEventListener('resize', updateVisibility);
      window.removeEventListener('pointerdown', handleGestureUnlock);
      window.removeEventListener('touchstart', handleGestureUnlock);
      window.removeEventListener('keydown', handleGestureUnlock);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (video) {
        video.removeEventListener('canplay', handleCanPlay);
        video.removeEventListener('volumechange', handleVolumeChange);
        video.removeEventListener('pause', handleBrowserForcedPause);
        video.removeEventListener('ended', handleEnded);
        video.muted = true;
        video.pause();
      }
    };
  }, [computeIsInViewport, syncPlaybackAndAudio]);

  const isFloating = variant === 'floating';
  const mutePositionClass =
    mutePosition === 'top-right' ? 'top-3 right-3' : 'bottom-2.5 right-2.5';

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className={
        isFloating
          ? 'relative w-full aspect-[702/360] rounded-3xl bg-[#F2EFF3] dark:bg-[#0D1017] overflow-hidden select-none shadow-[0_24px_56px_-22px_rgba(28,25,23,0.18)] dark:shadow-[0_26px_64px_-20px_rgba(0,0,0,0.75)]'
          : 'relative w-full aspect-[702/360] rounded-md border border-stone-200/80 dark:border-stone-700/70 bg-[#F2EFF3] overflow-hidden select-none shadow-[0_18px_42px_-12px_rgba(28,25,23,0.20),0_6px_16px_-6px_rgba(28,25,23,0.10)] dark:shadow-[0_20px_48px_-12px_rgba(0,0,0,0.65)]'
      }
    >
      <video
        ref={videoRef}
        src={src}
        autoPlay
        loop
        muted={userMuted}
        playsInline
        preload="auto"
        controls={false}
        disablePictureInPicture
        disableRemotePlayback
        controlsList="nodownload noplaybackrate nofullscreen"
        aria-label="Illustration animée — Prendre le temps d’écrire pour aller à la rencontre des autres"
        className="w-full h-full object-cover pointer-events-none select-none block"
        onError={() => onError?.()}
      />

      {isFloating && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#FAF8F5]/55 via-transparent to-[#FAF8F5]/75 dark:from-[#080A0F]/60 dark:via-transparent dark:to-[#080A0F]/85"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#FAF8F5]/45 via-transparent to-[#FAF8F5]/45 dark:from-[#080A0F]/55 dark:via-transparent dark:to-[#080A0F]/55"
          />
        </>
      )}

      <button
        ref={muteButtonRef}
        type="button"
        onClick={handleToggleMute}
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        aria-pressed={effectiveMuted}
        aria-label={
          effectiveMuted
            ? 'Réactiver le son de la vidéo'
            : 'Couper le son de la vidéo'
        }
        title={
          effectiveMuted
            ? 'Réactiver le son de la vidéo'
            : 'Couper le son de la vidéo'
        }
        className={`absolute ${mutePositionClass} z-10 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-stone-950/55 hover:bg-stone-950/75 text-white/95 backdrop-blur-xl border border-white/20 shadow-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80`}
      >
        {effectiveMuted ? (
          <>
            <VolumeX className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[11px] font-medium tracking-wide">Son coupé</span>
          </>
        ) : (
          <>
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
            <span className="text-[11px] font-medium tracking-wide">Couper le son</span>
          </>
        )}
      </button>
    </div>
  );
}

