import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Disc3,
  Globe,
  Music2,
  Pause,
  Play,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  APP_THEME_TRACKS,
  toAppThemeChapterSelection,
} from '../lib/appThemeMusic';
import { parseMusicSource, uploadStoryThemeAudio } from '../lib/storageService';
import { FIELD_LIMITS, ThemeTrackSource } from '../types/story';
import { MusicCatalogPicker, PickedWallMusic } from './MusicCatalogPicker';

export interface ChapterThemeMusicSelection {
  title: string;
  artist: string;
  mediaUrl: string;
  source: ThemeTrackSource;
}

interface ChapterMusicThemePickerProps {
  authorId: string;
  value: ChapterThemeMusicSelection | null;
  onChange: (next: ChapterThemeMusicSelection | null) => void;
  label?: string;
  helperText?: string;
  compact?: boolean;
}

export function ChapterMusicThemePicker({
  authorId,
  value,
  onChange,
  label = 'Son à thème du chapitre (facultatif)',
  helperText = 'Proposez une musique de fond qui accompagnera la lecture si le lecteur l’accepte.',
  compact = false,
}: ChapterMusicThemePickerProps) {
  const [expanded, setExpanded] = useState(false);
  const [sourceMode, setSourceMode] = useState<'online' | 'device'>(
    value?.source === 'device' ? 'device' : 'online'
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState(value?.title ?? '');
  const [previewPlaying, setPreviewPlaying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setCustomTitle(value?.title ?? '');
    if (value?.source) {
      setSourceMode(value.source);
    }
  }, [value?.title, value?.source]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
    };
  }, []);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.src = '';
    }
    setPreviewPlaying(false);
  };

  const parsedSelected = value?.mediaUrl ? parseMusicSource(value.mediaUrl) : null;
  const canInlinePreview = Boolean(
    parsedSelected?.type === 'audio' && parsedSelected.originalUrl
  );

  const handleTogglePreview = async () => {
    if (!canInlinePreview || !parsedSelected?.originalUrl || !previewAudioRef.current) {
      return;
    }
    if (previewPlaying) {
      previewAudioRef.current.pause();
      setPreviewPlaying(false);
      return;
    }
    try {
      previewAudioRef.current.src = parsedSelected.originalUrl;
      await previewAudioRef.current.play();
      setPreviewPlaying(true);
    } catch {
      setUploadError('Aperçu audio bloqué par ce navigateur.');
      setPreviewPlaying(false);
    }
  };

  const handleOnlineSelect = (picked: PickedWallMusic) => {
    stopPreview();
    setUploadError(null);
    onChange({
      title: picked.title.slice(0, FIELD_LIMITS.themeTrackTitle.max),
      artist: picked.artist.slice(0, FIELD_LIMITS.themeTrackArtist.max),
      mediaUrl: picked.mediaUrl.slice(0, FIELD_LIMITS.themeTrackUrl.max),
      source: 'online',
    });
    setExpanded(false);
  };

  const handleManualUrlChange = (url: string) => {
    const rawTrimmed = url.trim();
    if (!rawTrimmed) {
      onChange(null);
      return;
    }
    const normalized = (
      /^(www\.|open\.spotify\.com|youtu\.be|youtube\.com|music\.youtube\.com|soundcloud\.com|deezer\.com)/i.test(
        rawTrimmed
      )
        ? `https://${rawTrimmed}`
        : rawTrimmed
    ).slice(0, FIELD_LIMITS.themeTrackUrl.max);
    const parsed = parseMusicSource(normalized);
    const defaultTitle =
      customTitle.trim() ||
      (parsed.type === 'youtube'
        ? 'Ambiance YouTube'
        : parsed.type === 'spotify'
          ? 'Piste Spotify'
          : parsed.type === 'soundcloud'
            ? 'Son SoundCloud'
            : parsed.type === 'deezer'
              ? 'Piste Deezer'
              : 'Thème musical');
    onChange({
      title: defaultTitle.slice(0, FIELD_LIMITS.themeTrackTitle.max),
      artist: value?.artist || 'Lien musical',
      mediaUrl: normalized,
      source: 'online',
    });
  };

  const handleDeviceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    stopPreview();
    setUploadError(null);
    setUploading(true);
    try {
      const uploaded = await uploadStoryThemeAudio(authorId, file);
      const chosenTitle =
        customTitle.trim() && value?.source === 'device'
          ? customTitle.trim().slice(0, FIELD_LIMITS.themeTrackTitle.max)
          : uploaded.title;
      onChange({
        title: chosenTitle,
        artist: uploaded.artist,
        mediaUrl: uploaded.mediaUrl,
        source: 'device',
      });
      setExpanded(false);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger ce fichier audio depuis votre téléphone.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = () => {
    stopPreview();
    setUploadError(null);
    setCustomTitle('');
    onChange(null);
    setExpanded(false);
  };

  return (
    <div
      className={`rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden ${
        compact ? 'text-xs' : ''
      }`}
    >
      <audio
        ref={previewAudioRef}
        onEnded={() => setPreviewPlaying(false)}
        onError={() => setPreviewPlaying(false)}
        className="hidden"
      />

      {/* Compact summary header / selected track row */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              value?.mediaUrl
                ? 'bg-[#1B365D] dark:bg-sky-700 border-[#1B365D] dark:border-sky-600 text-white'
                : 'bg-[#FBF9F5] dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-[#1B365D] dark:text-sky-300'
            }`}
          >
            {previewPlaying ? (
              <Disc3 className="w-4 h-4 lisiere-disc-spin" />
            ) : (
              <Music2 className="w-4 h-4" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {value?.mediaUrl ? (
              <>
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {value.title}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {value.source === 'device' ? 'Depuis mon téléphone' : 'En ligne'}
                  {value.artist ? ` · ${value.artist}` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  {label}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-1">
                  {helperText}
                </p>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {value?.mediaUrl && canInlinePreview && (
            <button
              type="button"
              onClick={() => void handleTogglePreview()}
              aria-label={previewPlaying ? 'Mettre en pause l’aperçu' : 'Écouter un aperçu'}
              className="min-h-[38px] min-w-[38px] rounded-lg border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-800 text-stone-700 dark:text-stone-200 hover:border-[#1B365D] dark:hover:border-sky-400 inline-flex items-center justify-center transition-colors"
            >
              {previewPlaying ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
            </button>
          )}

          {value?.mediaUrl && (
            <button
              type="button"
              onClick={handleRemove}
              aria-label="Retirer la musique de thème"
              className="min-h-[38px] min-w-[38px] rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 dark:text-stone-400 hover:text-red-700 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800 inline-flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-800 text-xs font-medium text-[#1B365D] dark:text-sky-300 hover:border-[#1B365D] dark:hover:border-sky-400 transition-colors whitespace-nowrap"
          >
            {expanded ? 'Fermer' : value?.mediaUrl ? 'Changer' : 'Choisir un son'}
          </button>
        </div>
      </div>

      {/* Expanded organized source selector: En ligne vs Mon téléphone */}
      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-stone-100 dark:border-stone-800 bg-[#FBF9F5]/60 dark:bg-stone-950/50 space-y-3.5">
          {/* Two clear modes */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
            <button
              type="button"
              onClick={() => {
                setSourceMode('online');
                setUploadError(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                sourceMode === 'online'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Chercher en ligne</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSourceMode('device');
                setUploadError(null);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                sourceMode === 'device'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Depuis mon téléphone</span>
            </button>
          </div>

          {value?.mediaUrl && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="theme-track-custom-title"
                className="text-[11px] font-medium text-stone-600 dark:text-stone-400 whitespace-nowrap"
              >
                Nom affiché :
              </label>
              <input
                id="theme-track-custom-title"
                type="text"
                maxLength={FIELD_LIMITS.themeTrackTitle.max}
                value={value.title}
                onChange={(e) =>
                  onChange({
                    ...value,
                    title: e.target.value,
                  })
                }
                placeholder="Titre du son pour les lecteurs"
                className="flex-1 min-w-0 min-h-[36px] px-3 py-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B365D] dark:focus:border-sky-400"
              />
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300 flex items-start justify-between gap-2"
            >
              <span>{uploadError}</span>
              <button
                type="button"
                onClick={() => setUploadError(null)}
                aria-label="Fermer l’erreur"
                className="shrink-0 opacity-75 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {sourceMode === 'device' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac,.opus,.webm"
                onChange={(e) => void handleDeviceFileChange(e)}
                className="hidden"
              />

              <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Importer un fichier audio depuis votre appareil
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                    MP3, M4A, WAV, OGG ou AAC (15 Mo max). Les lecteurs pourront écouter ce son directement en ouvrant le chapitre.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-60 text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploading
                      ? 'Importation en cours…'
                      : value?.source === 'device' && value.mediaUrl
                        ? 'Remplacer le fichier'
                        : 'Choisir sur mon téléphone'}
                  </span>
                </button>
              </div>

              {value?.source === 'device' && value.mediaUrl && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Son prêt pour les lecteurs : <strong>{value.title}</strong>
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {APP_THEME_TRACKS.filter(
                (themeTrack) => value?.mediaUrl !== toAppThemeChapterSelection(themeTrack).mediaUrl
              ).map(
                (themeTrack, idx) => (
                  <div
                    key={themeTrack.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#CBD6E6] dark:border-sky-800/70 bg-[#F3F6FA] dark:bg-sky-950/35 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-[#1B365D] dark:text-sky-300">
                        Thème de l’application · {idx + 1}/{APP_THEME_TRACKS.length}
                      </p>
                      <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                        {themeTrack.title} · {themeTrack.artist}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        stopPreview();
                        setUploadError(null);
                        onChange(toAppThemeChapterSelection(themeTrack));
                        setExpanded(false);
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-md bg-[#1B365D] dark:bg-sky-700 text-white hover:bg-[#132744] dark:hover:bg-sky-600 text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      Utiliser ce thème
                    </button>
                  </div>
                )
              )}

              <MusicCatalogPicker
                selectedUrl={value?.source === 'online' ? value.mediaUrl : ''}
                selectedTitle={value?.source === 'online' ? value.title : ''}
                onSelectTrack={handleOnlineSelect}
                onManualUrlChange={handleManualUrlChange}
                maxUrlLength={FIELD_LIMITS.themeTrackUrl.max}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
