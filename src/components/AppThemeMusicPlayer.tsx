import { useCallback, useEffect, useRef, useState } from 'react';
import { Disc3, Music2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  APP_THEME_TRACK,
  readStoredAppThemeEnabled,
  readStoredAppThemeMuted,
  writeStoredAppThemeEnabled,
  writeStoredAppThemeMuted,
} from '../lib/appThemeMusic';

export interface AppThemeMusicController {
  enabled: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  pausedByReader: boolean;
  hasInteracted: boolean;
  togglePlay: () => void;
  toggleMute: () => void;
  renderPlayer: () => React.ReactNode;
}

interface UseAppThemeMusicOptions {
  pausedByReader: boolean;
}

export function useAppThemeMusic({
  pausedByReader,
}: UseAppThemeMusicOptions): AppThemeMusicController {
  const [enabled, setEnabled] = useState<boolean>(() => readStoredAppThemeEnabled());
  const [isMuted, setIsMuted] = useState<boolean>(() => readStoredAppThemeMuted());
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [useAudioFallback, setUseAudioFallback] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytReadyRef = useRef(false);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const pausedByReaderRef = useRef(pausedByReader);
  pausedByReaderRef.current = pausedByReader;
  const useAudioFallbackRef = useRef(useAudioFallback);
  useAudioFallbackRef.current = useAudioFallback;

  const sendYouTubeCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        'https://www.youtube.com'
      );
    } catch {
      // Ignore cross-origin frame postMessage failures
    }
  }, []);

  const syncPlaybackNow = useCallback(
    (shouldPlay: boolean, muted: boolean) => {
      if (useAudioFallbackRef.current) {
        const el = audioRef.current;
        if (!el) return;
        el.muted = muted;
        el.volume = 0.45;
        if (shouldPlay) {
          void el.play().then(
            () => setIsPlaying(true),
            () => setIsPlaying(false)
          );
        } else {
          el.pause();
          setIsPlaying(false);
        }
        return;
      }

      if (!ytReadyRef.current) return;
      sendYouTubeCommand('setVolume', [50]);
      sendYouTubeCommand(muted ? 'mute' : 'unMute');
      if (shouldPlay) {
        sendYouTubeCommand('playVideo');
      } else {
        sendYouTubeCommand('pauseVideo');
        setIsPlaying(false);
      }
    },
    [sendYouTubeCommand]
  );

  // Unlock autoplay smoothly on the user's first pointer or key interaction
  useEffect(() => {
    if (hasInteracted) return;
    const unlock = () => {
      setHasInteracted(true);
    };
    window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
    window.addEventListener('keydown', unlock, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [hasInteracted]);

  // Listen to YouTube player state & errors
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.youtube.com' &&
        event.origin !== 'https://www.youtube-nocookie.com'
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const payload = JSON.parse(event.data) as {
          event?: string;
          info?: number | { playerState?: number };
        };

        if (payload.event === 'onError') {
          setUseAudioFallback(true);
          return;
        }

        if (payload.event === 'onReady') {
          ytReadyRef.current = true;
          const shouldPlay = enabledRef.current && !pausedByReaderRef.current;
          syncPlaybackNow(shouldPlay, isMutedRef.current);
          return;
        }

        const playerState =
          typeof payload.info === 'number'
            ? payload.info
            : typeof payload.info === 'object' && payload.info !== null
              ? payload.info.playerState
              : undefined;

        if (typeof playerState !== 'number') return;
        ytReadyRef.current = true;

        if (playerState === 1) {
          if (!enabledRef.current || pausedByReaderRef.current) {
            sendYouTubeCommand('pauseVideo');
            setIsPlaying(false);
          } else {
            setIsPlaying(true);
          }
        } else if (playerState === 2) {
          setIsPlaying(false);
        } else if (playerState === 0) {
          if (enabledRef.current && !pausedByReaderRef.current) {
            sendYouTubeCommand('seekTo', [0, true]);
            sendYouTubeCommand('playVideo');
          } else {
            setIsPlaying(false);
          }
        }
      } catch {
        // Ignore non-JSON YouTube messages
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendYouTubeCommand, syncPlaybackNow]);

  // Sync play/pause & mute whenever state changes after user interaction
  useEffect(() => {
    if (!hasInteracted) return;
    const shouldPlay = enabled && !pausedByReader;
    syncPlaybackNow(shouldPlay, isMuted);
  }, [enabled, isMuted, pausedByReader, hasInteracted, useAudioFallback, syncPlaybackNow]);

  const togglePlay = useCallback(() => {
    setHasInteracted(true);
    if (!enabled) {
      setEnabled(true);
      writeStoredAppThemeEnabled(true);
      if (isMuted) {
        setIsMuted(false);
        writeStoredAppThemeMuted(false);
      }
      syncPlaybackNow(!pausedByReader, false);
      return;
    }

    if (!isPlaying && !pausedByReader) {
      if (isMuted) {
        setIsMuted(false);
        writeStoredAppThemeMuted(false);
      }
      syncPlaybackNow(true, false);
      return;
    }

    setEnabled(false);
    writeStoredAppThemeEnabled(false);
    syncPlaybackNow(false, isMuted);
  }, [enabled, isMuted, isPlaying, pausedByReader, syncPlaybackNow]);

  const toggleMute = useCallback(() => {
    setHasInteracted(true);
    setIsMuted((prev) => {
      const next = !prev;
      writeStoredAppThemeMuted(next);
      return next;
    });
  }, []);

  const originParam =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';

  const embedUrl = `https://www.youtube.com/embed/${APP_THEME_TRACK.youtubeVideoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1&loop=1&playlist=${APP_THEME_TRACK.youtubeVideoId}${originParam}`;

  const renderPlayer = useCallback(() => {
    if (!hasInteracted) return null;

    if (useAudioFallback) {
      return (
        <audio
          ref={audioRef}
          src={APP_THEME_TRACK.deezerStreamUrl}
          loop
          preload="auto"
          muted={isMuted}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          className="hidden"
        />
      );
    }

    // Mount iframe once user has interacted & wants theme enabled (keep mounted afterwards so resume is instant)
    return (
      <div
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[200px] h-[120px] pointer-events-none opacity-[0.001] overflow-hidden -z-10"
      >
        <iframe
          ref={iframeRef}
          title={`Thème musical de Lisière : ${APP_THEME_TRACK.artist} — ${APP_THEME_TRACK.title}`}
          src={embedUrl}
          tabIndex={-1}
          width="200"
          height="120"
          onLoad={() => {
            ytReadyRef.current = true;
            try {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: 'listening', id: 'lisiere-theme', channel: 'widget' }),
                'https://www.youtube.com'
              );
              sendYouTubeCommand('setVolume', [50]);
              if (isMutedRef.current) {
                sendYouTubeCommand('mute');
              }
              if (!enabledRef.current || pausedByReaderRef.current) {
                sendYouTubeCommand('pauseVideo');
              }
            } catch {
              // Ignore cross-origin frame init errors
            }
          }}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          className="border-0 w-full h-full"
        />
      </div>
    );
  }, [embedUrl, hasInteracted, isMuted, sendYouTubeCommand, useAudioFallback]);

  return {
    enabled,
    isPlaying,
    isMuted,
    pausedByReader,
    hasInteracted,
    togglePlay,
    toggleMute,
    renderPlayer,
  };
}

export function AppThemeHeaderButton({
  controller,
}: {
  controller: AppThemeMusicController;
}) {
  const activePlaying = controller.isPlaying && !controller.isMuted;

  return (
    <button
      type="button"
      onClick={controller.togglePlay}
      aria-pressed={controller.enabled}
      aria-label={
        activePlaying
          ? `Mettre en pause le thème musical : ${APP_THEME_TRACK.artist} — ${APP_THEME_TRACK.title}`
          : `Écouter le thème musical : ${APP_THEME_TRACK.artist} — ${APP_THEME_TRACK.title}`
      }
      title={`Thème de Lisière · ${APP_THEME_TRACK.artist} — ${APP_THEME_TRACK.title}`}
      className={`min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 text-xs font-medium ${
        activePlaying
          ? 'border-[#1E3A8A]/45 dark:border-sky-500/60 bg-[#F3F6FA] dark:bg-sky-950/50 text-[#1E3A8A] dark:text-sky-200'
          : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-500'
      }`}
    >
      {activePlaying ? (
        <Disc3 className="w-3.5 h-3.5 lisiere-disc-spin shrink-0" />
      ) : (
        <Music2 className="w-3.5 h-3.5 shrink-0" />
      )}
      <span className="hidden md:inline max-w-[128px] truncate">
        {activePlaying ? APP_THEME_TRACK.title : 'Thème sonore'}
      </span>
      {activePlaying && (
        <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-3 shrink-0">
          <span className="w-[2px] h-2 rounded-full bg-current lisiere-eq-bar" />
          <span
            className="w-[2px] h-3 rounded-full bg-current lisiere-eq-bar"
            style={{ animationDelay: '180ms' }}
          />
          <span
            className="w-[2px] h-2 rounded-full bg-current lisiere-eq-bar"
            style={{ animationDelay: '360ms' }}
          />
        </span>
      )}
    </button>
  );
}

export function AppThemeSidebarControl({
  controller,
  compact = false,
}: {
  controller: AppThemeMusicController;
  compact?: boolean;
}) {
  const activePlaying = controller.isPlaying && !controller.isMuted;

  if (compact) {
    return (
      <button
        type="button"
        onClick={controller.togglePlay}
        title={`Thème : ${APP_THEME_TRACK.artist} — ${APP_THEME_TRACK.title}`}
        aria-label={
          activePlaying
            ? 'Mettre en pause le thème musical'
            : 'Écouter le thème musical'
        }
        className={`w-full min-h-[36px] inline-flex items-center justify-center rounded-md border transition-colors ${
          activePlaying
            ? 'border-[#1E3A8A]/50 dark:border-sky-500/60 bg-[#F3F6FA] dark:bg-sky-950/50 text-[#1E3A8A] dark:text-sky-200'
            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:border-stone-400'
        }`}
      >
        {activePlaying ? (
          <Disc3 className="w-4 h-4 lisiere-disc-spin" />
        ) : (
          <Music2 className="w-4 h-4" />
        )}
      </button>
    );
  }

  return (
    <div className="rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800/90 px-2.5 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            aria-hidden="true"
            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
              activePlaying
                ? 'bg-[#1E3A8A] dark:bg-sky-700 border-[#1E3A8A] dark:border-sky-600 text-white'
                : 'bg-[#FBF9F5] dark:bg-stone-900 border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
            }`}
          >
            {activePlaying ? (
              <Disc3 className="w-3.5 h-3.5 lisiere-disc-spin" />
            ) : (
              <Music2 className="w-3 h-3" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-stone-900 dark:text-stone-100 truncate">
              {APP_THEME_TRACK.title}
            </p>
            <p className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
              {APP_THEME_TRACK.artist}
              {controller.pausedByReader ? ' · Pause lecture' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={controller.togglePlay}
            aria-label={activePlaying ? 'Mettre en pause le thème' : 'Lancer le thème'}
            title={activePlaying ? 'Pause' : 'Écouter'}
            className="min-h-[28px] min-w-[28px] rounded border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900 text-[#1E3A8A] dark:text-sky-300 hover:border-[#1E3A8A] inline-flex items-center justify-center transition-colors"
          >
            {controller.isPlaying ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
          </button>
          <button
            type="button"
            onClick={controller.toggleMute}
            aria-label={controller.isMuted ? 'Réactiver le son du thème' : 'Couper le son du thème'}
            title={controller.isMuted ? 'Réactiver le son' : 'Couper le son'}
            className="min-h-[28px] min-w-[28px] rounded border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white inline-flex items-center justify-center transition-colors"
          >
            {controller.isMuted ? (
              <VolumeX className="w-3 h-3" />
            ) : (
              <Volume2 className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
