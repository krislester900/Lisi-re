import type { ChapterThemeMusicSelection } from '../components/ChapterMusicThemePicker';
import type { ReadingTrack } from './musicService';

export const APP_THEME_TRACK = {
  id: 'lisiere_app_theme_daniel_pemberton',
  title: 'The Places You Take Me To',
  artist: 'Daniel Pemberton',
  album: 'Materialists (Original Soundtrack)',
  youtubeVideoId: 'mUM3W-Lr7D0',
  youtubeUrl: 'https://www.youtube.com/watch?v=mUM3W-Lr7D0',
  deezerStreamUrl: '/api/music/deezer/stream/4144403042',
  coverUrl:
    'https://cdn-images.dzcdn.net/images/cover/fb9edab65a3472ddd7d0ed5ef933f587/250x250-000000-80-0-0.jpg',
} as const;

const APP_THEME_ENABLED_STORAGE_KEY = 'lisiere_app_theme_music_enabled';
const APP_THEME_MUTED_STORAGE_KEY = 'lisiere_app_theme_music_muted';

export function readStoredAppThemeEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(APP_THEME_ENABLED_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

export function writeStoredAppThemeEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function readStoredAppThemeMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(APP_THEME_MUTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeStoredAppThemeMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_MUTED_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function toAppThemeReadingTrack(): ReadingTrack {
  return {
    id: APP_THEME_TRACK.id,
    title: APP_THEME_TRACK.title,
    artist: APP_THEME_TRACK.artist,
    album: APP_THEME_TRACK.album,
    coverUrl: APP_THEME_TRACK.coverUrl,
    source: 'youtube',
    externalUrl: APP_THEME_TRACK.youtubeUrl,
    streamUrl: APP_THEME_TRACK.deezerStreamUrl,
    isPreview: false,
  };
}

export function toAppThemeChapterSelection(): ChapterThemeMusicSelection {
  return {
    title: APP_THEME_TRACK.title,
    artist: APP_THEME_TRACK.artist,
    mediaUrl: APP_THEME_TRACK.youtubeUrl,
    source: 'online',
  };
}
