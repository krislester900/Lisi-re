import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Disc3,
  Music2,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  APP_THEME_TRACKS,
  AppThemeTrackDefinition,
  getAppThemeTrackById,
  getAppThemeYouTubeCandidateIds,
  readStoredAppThemeEnabled,
  readStoredAppThemeMuted,
  readStoredAppThemeTrackId,
  resolveAudiusStreamUrl,
  resolveDirectAudiusStreamUrl,
  writeStoredAppThemeEnabled,
  writeStoredAppThemeMuted,
  writeStoredAppThemeTrackId,
} from '../lib/appThemeMusic';

export interface AppThemeMusicController {
  enabled: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  pausedByReader: boolean;
  hasInteracted: boolean;
  activeTrack: AppThemeTrackDefinition;
  tracks: readonly AppThemeTrackDefinition[];
  togglePlay: () => void;
  toggleMute: () => void;
  selectTrack: (trackId: string) => void;
  cycleTrack: () => void;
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
  const [activeTrackId, setActiveTrackId] = useState<string>(() => readStoredAppThemeTrackId());
  const [hasInteracted, setHasInteracted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const activeTrack = getAppThemeTrackById(activeTrackId);
  const ytCandidates = getAppThemeYouTubeCandidateIds(activeTrack);

  const [ytCandidateIdx, setYtCandidateIdx] = useState(0);
  const [useAudiusAudio, setUseAudiusAudio] = useState<boolean>(
    () => ytCandidates.length === 0 && Boolean(activeTrack.audiusTrackId)
  );
  const [audiusDirectFallback, setAudiusDirectFallback] = useState(false);

  const activeYtVideoId = ytCandidates[ytCandidateIdx] ?? '';
  const activeAudiusId = activeTrack.audiusTrackId ?? '';

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytReadyRef = useRef(false);
  const cycleTrackRef = useRef<() => void>(() => {});
  const errorAdvanceCountRef = useRef(0);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const pausedByReaderRef = useRef(pausedByReader);
  pausedByReaderRef.current = pausedByReader;
  const useAudiusAudioRef = useRef(useAudiusAudio);
  useAudiusAudioRef.current = useAudiusAudio;
  const ytCandidateIdxRef = useRef(ytCandidateIdx);
  ytCandidateIdxRef.current = ytCandidateIdx;
  const ytCandidateCountRef = useRef(ytCandidates.length);
  ytCandidateCountRef.current = ytCandidates.length;
  const activeAudiusIdRef = useRef(activeAudiusId);
  activeAudiusIdRef.current = activeAudiusId;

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
      if (useAudiusAudioRef.current) {
        const el = audioRef.current;
        if (!el) return;
        el.muted = muted;
        el.volume = 0.45;
        if (shouldPlay) {
          void el.play().then(
            () => {
              errorAdvanceCountRef.current = 0;
              setIsPlaying(true);
            },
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

  const handleYouTubeUnavailable = useCallback(() => {
    ytReadyRef.current = false;
    setIsPlaying(false);

    if (ytCandidateIdxRef.current + 1 < ytCandidateCountRef.current) {
      setYtCandidateIdx((prev) => prev + 1);
      return;
    }

    if (activeAudiusIdRef.current) {
      setAudiusDirectFallback(false);
      setUseAudiusAudio(true);
      return;
    }

    if (
      enabledRef.current &&
      !pausedByReaderRef.current &&
      errorAdvanceCountRef.current < APP_THEME_TRACKS.length - 1
    ) {
      errorAdvanceCountRef.current += 1;
      cycleTrackRef.current();
    }
  }, []);

  // Unlock autoplay immediately inside the user's first pointer, touch, click, or key gesture
  useEffect(() => {
    if (hasInteracted) return;
    const unlock = () => {
      setHasInteracted(true);
      if (enabledRef.current && !pausedByReaderRef.current) {
        syncPlaybackNow(true, isMutedRef.current);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true, capture: true });
    window.addEventListener('touchstart', unlock, { passive: true, capture: true });
    window.addEventListener('click', unlock, { passive: true, capture: true });
    window.addEventListener('keydown', unlock, { passive: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true });
      window.removeEventListener('touchstart', unlock, { capture: true });
      window.removeEventListener('click', unlock, { capture: true });
      window.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [hasInteracted, syncPlaybackNow]);

  // Listen to YouTube player state & errors, falling back only to full-length tracks (never 30s previews)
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
          handleYouTubeUnavailable();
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
            errorAdvanceCountRef.current = 0;
            setIsPlaying(true);
          }
        } else if (playerState === 2) {
          setIsPlaying(false);
        } else if (playerState === 0) {
          setIsPlaying(false);
          if (enabledRef.current && !pausedByReaderRef.current) {
            errorAdvanceCountRef.current = 0;
            cycleTrackRef.current();
          }
        }
      } catch {
        // Ignore non-JSON YouTube messages
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleYouTubeUnavailable, sendYouTubeCommand, syncPlaybackNow]);

  // If YouTube embed stalls completely in a restricted WebView without firing onError after user interaction,
  // switch cleanly to full-length fallback (alternate YouTube / Audius / next playable track).
  useEffect(() => {
    if (useAudiusAudio || !activeYtVideoId || !enabled || !hasInteracted || pausedByReader || isPlaying) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!ytReadyRef.current && enabledRef.current && !pausedByReaderRef.current) {
        handleYouTubeUnavailable();
      }
    }, 8500);
    return () => window.clearTimeout(timer);
  }, [
    useAudiusAudio,
    activeYtVideoId,
    ytCandidateIdx,
    enabled,
    hasInteracted,
    pausedByReader,
    isPlaying,
    handleYouTubeUnavailable,
  ]);

  // Sync play/pause & mute whenever state changes
  useEffect(() => {
    const shouldPlay = enabled && !pausedByReader;
    if (!hasInteracted && !shouldPlay) return;
    syncPlaybackNow(shouldPlay, isMuted);
  }, [
    enabled,
    isMuted,
    pausedByReader,
    hasInteracted,
    useAudiusAudio,
    audiusDirectFallback,
    activeTrack.id,
    ytCandidateIdx,
    syncPlaybackNow,
  ]);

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

  const selectTrack = useCallback(
    (trackId: string, options?: { preserveMute?: boolean }) => {
      const resolved = getAppThemeTrackById(trackId);
      const nextYtCandidates = getAppThemeYouTubeCandidateIds(resolved);
      if (!options?.preserveMute) {
        errorAdvanceCountRef.current = 0;
        setHasInteracted(true);
        if (isMutedRef.current) {
          setIsMuted(false);
          writeStoredAppThemeMuted(false);
        }
      }
      setActiveTrackId(resolved.id);
      writeStoredAppThemeTrackId(resolved.id);
      ytReadyRef.current = false;
      setYtCandidateIdx(0);
      setAudiusDirectFallback(false);
      setUseAudiusAudio(nextYtCandidates.length === 0 && Boolean(resolved.audiusTrackId));
      setIsPlaying(false);
      if (!enabledRef.current) {
        setEnabled(true);
        writeStoredAppThemeEnabled(true);
      }
    },
    []
  );

  const advancePlaylistAutomatically = useCallback(() => {
    const currentIndex = APP_THEME_TRACKS.findIndex((t) => t.id === activeTrack.id);
    const nextTrack =
      APP_THEME_TRACKS[(currentIndex + 1) % APP_THEME_TRACKS.length] ?? APP_THEME_TRACKS[0];
    selectTrack(nextTrack.id, { preserveMute: true });
  }, [activeTrack.id, selectTrack]);

  cycleTrackRef.current = advancePlaylistAutomatically;

  const cycleTrack = useCallback(() => {
    const currentIndex = APP_THEME_TRACKS.findIndex((t) => t.id === activeTrack.id);
    const nextTrack =
      APP_THEME_TRACKS[(currentIndex + 1) % APP_THEME_TRACKS.length] ?? APP_THEME_TRACKS[0];
    selectTrack(nextTrack.id);
  }, [activeTrack.id, selectTrack]);

  const rawOrigin = typeof window !== 'undefined' ? window.location?.origin || '' : '';
  const isPublicHttpsOrigin =
    Boolean(rawOrigin) &&
    rawOrigin.startsWith('https://') &&
    !/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawOrigin);
  const originParam = isPublicHttpsOrigin ? `&origin=${encodeURIComponent(rawOrigin)}` : '';

  const embedUrl = activeYtVideoId
    ? `https://www.youtube.com/embed/${encodeURIComponent(
        activeYtVideoId
      )}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1${originParam}`
    : '';

  const activeAudiusSrc = activeAudiusId
    ? audiusDirectFallback
      ? resolveDirectAudiusStreamUrl(activeAudiusId)
      : resolveAudiusStreamUrl(activeAudiusId)
    : '';

  const renderPlayer = useCallback(() => {
    if (!enabled && !hasInteracted) return null;

    if ((useAudiusAudio || !embedUrl) && activeAudiusSrc) {
      return (
        <audio
          key={`audius-${activeTrack.id}-${audiusDirectFallback ? 'direct' : 'proxy'}`}
          ref={audioRef}
          src={activeAudiusSrc}
          preload="auto"
          muted={isMuted}
          onPlay={() => {
            errorAdvanceCountRef.current = 0;
            setIsPlaying(true);
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => {
            setIsPlaying(false);
            if (enabledRef.current && !pausedByReaderRef.current) {
              errorAdvanceCountRef.current = 0;
              cycleTrackRef.current();
            }
          }}
          onError={() => {
            setIsPlaying(false);
            if (!audiusDirectFallback && activeAudiusSrc.startsWith('/api/')) {
              setAudiusDirectFallback(true);
              return;
            }
            if (
              enabledRef.current &&
              !pausedByReaderRef.current &&
              errorAdvanceCountRef.current < APP_THEME_TRACKS.length - 1
            ) {
              errorAdvanceCountRef.current += 1;
              cycleTrackRef.current();
            }
          }}
          className="hidden"
        />
      );
    }

    if (!embedUrl) {
      return null;
    }

    return (
      <div
        aria-hidden="true"
        className="fixed bottom-0 right-0 z-0 w-[200px] h-[120px] pointer-events-none opacity-[0.01] overflow-hidden"
      >
        <iframe
          key={`yt-${activeTrack.id}-${activeYtVideoId}`}
          ref={iframeRef}
          title={`Thème musical de Lisière : ${activeTrack.artist} — ${activeTrack.title}`}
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
              } else {
                sendYouTubeCommand('playVideo');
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
  }, [
    activeAudiusSrc,
    activeTrack.artist,
    activeTrack.id,
    activeTrack.title,
    activeYtVideoId,
    audiusDirectFallback,
    embedUrl,
    enabled,
    hasInteracted,
    isMuted,
    sendYouTubeCommand,
    useAudiusAudio,
  ]);

  return {
    enabled,
    isPlaying,
    isMuted,
    pausedByReader,
    hasInteracted,
    activeTrack,
    tracks: APP_THEME_TRACKS,
    togglePlay,
    toggleMute,
    selectTrack: (trackId: string) => selectTrack(trackId),
    cycleTrack,
    renderPlayer,
  };
}

export function AppThemeHeaderButton({
  controller,
}: {
  controller: AppThemeMusicController;
}) {
  const activePlaying = controller.isPlaying && !controller.isMuted;
  const { activeTrack, tracks, cycleTrack } = controller;
  const nextTrack =
    tracks[(tracks.findIndex((t) => t.id === activeTrack.id) + 1) % tracks.length];

  return (
    <div className="inline-flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        onClick={controller.togglePlay}
        aria-pressed={controller.enabled}
        aria-label={
          activePlaying
            ? `Mettre en pause le thème musical : ${activeTrack.artist} — ${activeTrack.title}`
            : `Écouter le thème musical : ${activeTrack.artist} — ${activeTrack.title}`
        }
        title={`Thème de Lisière · ${activeTrack.artist} — ${activeTrack.title}`}
        className={`min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] px-2 sm:px-3 py-1 rounded-full transition-colors whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 text-xs font-medium ${
          activePlaying
            ? 'bg-stone-900/[0.08] dark:bg-white/[0.12] text-stone-950 dark:text-white'
            : 'text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07]'
        }`}
      >
        {activePlaying ? (
          <Disc3 className="w-4 h-4 lisiere-disc-spin shrink-0" />
        ) : (
          <Music2 className="w-4 h-4 shrink-0" />
        )}
        <span className="hidden md:inline max-w-[132px] truncate">
          {activePlaying ? activeTrack.title : `Thème · ${activeTrack.title}`}
        </span>
        {activePlaying && (
          <span aria-hidden="true" className="hidden sm:inline-flex items-end gap-[2px] h-3 shrink-0">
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

      {tracks.length > 1 && nextTrack && (
        <button
          type="button"
          onClick={cycleTrack}
          aria-label={`Changer de thème musical (suivant : ${nextTrack.artist} — ${nextTrack.title})`}
          title={`Passer à : ${nextTrack.artist} — ${nextTrack.title}`}
          className="hidden min-[400px]:inline-flex min-h-[32px] min-w-[30px] sm:min-h-[34px] sm:min-w-[32px] rounded-full text-stone-500 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.07] items-center justify-center transition-colors shrink-0"
        >
          <SkipForward className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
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
  const { activeTrack, tracks, selectTrack } = controller;

  if (compact) {
    return (
      <button
        type="button"
        onClick={controller.togglePlay}
        title={`Thème : ${activeTrack.artist} — ${activeTrack.title}`}
        aria-label={
          activePlaying
            ? `Mettre en pause le thème musical (${activeTrack.title})`
            : `Écouter le thème musical (${activeTrack.title})`
        }
        className={`w-full min-h-[36px] inline-flex items-center justify-center rounded-xl transition-colors ${
          activePlaying
            ? 'bg-stone-900/[0.08] dark:bg-white/[0.10] text-stone-950 dark:text-white'
            : 'text-stone-600 dark:text-slate-300 hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06]'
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
    <div className="rounded-xl border border-stone-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] px-2.5 py-2 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            aria-hidden="true"
            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
              activePlaying
                ? 'bg-stone-900 dark:bg-white text-white dark:text-stone-950'
                : 'bg-stone-900/[0.06] dark:bg-white/[0.08] text-stone-600 dark:text-slate-300'
            }`}
          >
            {activePlaying ? (
              <Disc3 className="w-3.5 h-3.5 lisiere-disc-spin" />
            ) : (
              <Music2 className="w-3 h-3" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-stone-900 dark:text-slate-100 truncate">
              {activeTrack.title}
            </p>
            <p className="text-[10px] text-stone-500 dark:text-slate-400 truncate">
              {activeTrack.artist}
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
            className="min-h-[28px] min-w-[28px] rounded-full text-stone-700 dark:text-slate-200 hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors"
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
            className="min-h-[28px] min-w-[28px] rounded-full text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-900/[0.06] dark:hover:bg-white/[0.08] inline-flex items-center justify-center transition-colors"
          >
            {controller.isMuted ? (
              <VolumeX className="w-3 h-3" />
            ) : (
              <Volume2 className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {tracks.length > 1 && (
        <div
          role="group"
          aria-label="Choisir le thème musical"
          className="max-h-32 overflow-y-auto space-y-1 pt-1.5 pr-0.5 border-t border-stone-200/60 dark:border-white/[0.06]"
        >
          {tracks.map((track) => {
            const selected = track.id === activeTrack.id;
            return (
              <button
                key={track.id}
                type="button"
                aria-pressed={selected}
                onClick={() => selectTrack(track.id)}
                title={`${track.title} — ${track.artist}`}
                className={`w-full min-h-[26px] px-2 py-0.5 rounded-lg text-[10px] font-medium transition-colors flex items-center justify-between gap-2 text-left ${
                  selected
                    ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-950'
                    : 'text-stone-600 dark:text-slate-400 hover:text-stone-950 dark:hover:text-white hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">{track.title}</span>
                <span
                  className={`text-[9px] truncate shrink-0 max-w-[78px] ${
                    selected ? 'opacity-80' : 'text-stone-400 dark:text-slate-500'
                  }`}
                >
                  {track.artist}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
