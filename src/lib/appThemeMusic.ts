import type { ChapterThemeMusicSelection } from '../components/ChapterMusicThemePicker';
import type { ReadingTrack } from './musicService';

export interface AppThemeTrackDefinition {
  id: string;
  title: string;
  artist: string;
  album: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  deezerStreamUrl: string;
  coverUrl: string;
}

export const APP_THEME_TRACKS: readonly AppThemeTrackDefinition[] = [
  {
    id: 'lisiere_app_theme_daniel_pemberton',
    title: 'The Places You Take Me To',
    artist: 'Daniel Pemberton',
    album: 'Materialists (Original Soundtrack)',
    youtubeVideoId: 'mUM3W-Lr7D0',
    youtubeUrl: 'https://www.youtube.com/watch?v=mUM3W-Lr7D0',
    deezerStreamUrl: '/api/music/deezer/stream/4144403042',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/fb9edab65a3472ddd7d0ed5ef933f587/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_tv_girl_louise',
    title: 'Louise',
    artist: 'TV Girl',
    album: 'French Exit',
    youtubeVideoId: '5Z0KqZuqprI',
    youtubeUrl: 'https://www.youtube.com/watch?v=5Z0KqZuqprI',
    deezerStreamUrl: '/api/music/deezer/stream/1751425967',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/b7fbbf269348650cee5dd6c5e3df4127/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_jeune_lion_qabbala',
    title: 'QABBALA',
    artist: 'Jeune Lion',
    album: 'BEFORE BABYLONE BURNT',
    youtubeVideoId: 'dmV7yeudmeQ',
    youtubeUrl: 'https://www.youtube.com/watch?v=dmV7yeudmeQ',
    deezerStreamUrl: '/api/music/deezer/stream/2506045081',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/6521a668740b74782eea6c11d086775f/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_doja_cat_agora_hills',
    title: 'Agora Hills',
    artist: 'Doja Cat',
    album: 'Scarlet',
    youtubeVideoId: 'YHH4giJHWB8',
    youtubeUrl: 'https://www.youtube.com/watch?v=YHH4giJHWB8',
    deezerStreamUrl: '/api/music/deezer/stream/2459517745',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/57ea185ecde0635f7b02f245b9d67c96/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_naruto_wind',
    title: 'Wind (Naruto)',
    artist: 'Akeboshi',
    album: 'Akeboshi',
    youtubeVideoId: 'WqGOaOHu5uY',
    youtubeUrl: 'https://www.youtube.com/watch?v=WqGOaOHu5uY',
    deezerStreamUrl: '/api/music/deezer/stream/1124198222',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/9de951b266a85cc0e8b38dc95ffcd1b8/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_jeune_lion_222',
    title: '222',
    artist: 'Jeune Lion',
    album: 'BEFORE BABYLONE BURNT',
    youtubeVideoId: 'HnOffpEN9UE',
    youtubeUrl: 'https://www.youtube.com/watch?v=HnOffpEN9UE',
    deezerStreamUrl: '/api/music/deezer/stream/2506045111',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/6521a668740b74782eea6c11d086775f/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_makala_slo_jam',
    title: "SLO' JAM",
    artist: 'Makala',
    album: 'YAMOTO',
    youtubeVideoId: 'L1MqSJVx3XI',
    youtubeUrl: 'https://www.youtube.com/watch?v=L1MqSJVx3XI',
    deezerStreamUrl: '/api/music/deezer/stream/3777137462',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/501200205a5843042b7a7e42c22d7912/250x250-000000-80-0-0.jpg',
  },
] as const;

export const APP_THEME_TRACK = APP_THEME_TRACKS[0];

const APP_THEME_ENABLED_STORAGE_KEY = 'lisiere_app_theme_music_enabled';
const APP_THEME_MUTED_STORAGE_KEY = 'lisiere_app_theme_music_muted';
const APP_THEME_TRACK_STORAGE_KEY = 'lisiere_app_theme_music_track_id';

export function getAppThemeTrackById(trackId?: string | null): AppThemeTrackDefinition {
  if (!trackId) return APP_THEME_TRACK;
  return APP_THEME_TRACKS.find((track) => track.id === trackId) ?? APP_THEME_TRACK;
}

export function readStoredAppThemeTrackId(): string {
  if (typeof window === 'undefined') return APP_THEME_TRACK.id;
  try {
    const raw = window.localStorage.getItem(APP_THEME_TRACK_STORAGE_KEY);
    return getAppThemeTrackById(raw).id;
  } catch {
    return APP_THEME_TRACK.id;
  }
}

export function writeStoredAppThemeTrackId(trackId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APP_THEME_TRACK_STORAGE_KEY, getAppThemeTrackById(trackId).id);
  } catch {
    // Ignore storage errors
  }
}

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

export function toAppThemeReadingTrack(
  track: AppThemeTrackDefinition = APP_THEME_TRACK
): ReadingTrack {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    coverUrl: track.coverUrl,
    source: 'youtube',
    externalUrl: track.youtubeUrl,
    streamUrl: track.deezerStreamUrl,
    isPreview: false,
  };
}

export function toAppThemeChapterSelection(
  track: AppThemeTrackDefinition = APP_THEME_TRACK
): ChapterThemeMusicSelection {
  return {
    title: track.title,
    artist: track.artist,
    mediaUrl: track.youtubeUrl,
    source: 'online',
  };
}
