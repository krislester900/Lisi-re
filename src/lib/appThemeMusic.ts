import { Capacitor } from '@capacitor/core';
import type { ChapterThemeMusicSelection } from '../components/ChapterMusicThemePicker';
import type { ReadingTrack } from './musicService';

export interface AppThemeTrackDefinition {
  id: string;
  title: string;
  artist: string;
  album: string;
  youtubeVideoId?: string;
  youtubeFallbackVideoIds?: readonly string[];
  youtubeUrl?: string;
  audiusTrackId?: string;
  audiusExternalUrl?: string;
  coverUrl: string;
}

export function resolveDirectAudiusStreamUrl(audiusTrackId: string): string {
  return `https://api.audius.co/v1/tracks/${encodeURIComponent(audiusTrackId)}/stream?app_name=Lisiere`;
}

export function resolveAudiusStreamUrl(audiusTrackId: string): string {
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    return resolveDirectAudiusStreamUrl(audiusTrackId);
  }
  return `/api/music/audius/stream/${encodeURIComponent(audiusTrackId)}`;
}

export function getAppThemeYouTubeCandidateIds(track: AppThemeTrackDefinition): string[] {
  const candidates: string[] = [];
  if (track.youtubeVideoId) {
    candidates.push(track.youtubeVideoId);
  }
  if (track.youtubeFallbackVideoIds) {
    for (const id of track.youtubeFallbackVideoIds) {
      if (id && !candidates.includes(id)) {
        candidates.push(id);
      }
    }
  }
  return candidates;
}

export const APP_THEME_TRACKS: readonly AppThemeTrackDefinition[] = [
  {
    id: 'lisiere_app_theme_daniel_pemberton',
    title: 'The Places You Take Me To',
    artist: 'Daniel Pemberton',
    album: 'Materialists (Original Soundtrack)',
    youtubeVideoId: 'mUM3W-Lr7D0',
    youtubeFallbackVideoIds: ['2ekDUyRmS50', 'NgAhE9PjVAQ'],
    youtubeUrl: 'https://www.youtube.com/watch?v=mUM3W-Lr7D0',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/fb9edab65a3472ddd7d0ed5ef933f587/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_tv_girl_louise',
    title: 'Louise',
    artist: 'TV Girl',
    album: 'French Exit',
    youtubeVideoId: '5Z0KqZuqprI',
    youtubeFallbackVideoIds: ['8HaH3pqp6XY', 'BzWpHOFxa9Y', 'qMwRRV_mFQE'],
    youtubeUrl: 'https://www.youtube.com/watch?v=5Z0KqZuqprI',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/b7fbbf269348650cee5dd6c5e3df4127/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_jeune_lion_qabbala',
    title: 'QABBALA',
    artist: 'Jeune Lion',
    album: 'BEFORE BABYLONE BURNT',
    youtubeVideoId: 'dmV7yeudmeQ',
    youtubeFallbackVideoIds: ['ze4qYPDSUi8', 'Cg0l_SvYru0', 'EO_jNy3ULzI'],
    youtubeUrl: 'https://www.youtube.com/watch?v=dmV7yeudmeQ',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/6521a668740b74782eea6c11d086775f/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_doja_cat_agora_hills',
    title: 'Agora Hills',
    artist: 'Doja Cat',
    album: 'Scarlet',
    youtubeVideoId: 'YHH4giJHWB8',
    youtubeFallbackVideoIds: ['7Vd6K6i51WQ', '0c66ksfigtU'],
    youtubeUrl: 'https://www.youtube.com/watch?v=YHH4giJHWB8',
    audiusTrackId: '87wNz7m',
    audiusExternalUrl: 'https://audius.co/zax/doja-cat-agora-hills-zax-remix',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/57ea185ecde0635f7b02f245b9d67c96/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_naruto_wind',
    title: 'Wind (Naruto)',
    artist: 'Akeboshi',
    album: 'Akeboshi',
    youtubeVideoId: 'WqGOaOHu5uY',
    youtubeFallbackVideoIds: ['lmqT4HnypIk', '6Bosj_gedCA', 'ev8G3y0tHQE'],
    youtubeUrl: 'https://www.youtube.com/watch?v=WqGOaOHu5uY',
    audiusTrackId: 'jb0Ro',
    audiusExternalUrl: 'https://audius.co/gh0st_lol/wind-akeboshi-381433',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/9de951b266a85cc0e8b38dc95ffcd1b8/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_jeune_lion_222',
    title: '222',
    artist: 'Jeune Lion',
    album: 'BEFORE BABYLONE BURNT',
    youtubeVideoId: 'HnOffpEN9UE',
    youtubeFallbackVideoIds: ['OYOnSXt3-jI'],
    youtubeUrl: 'https://www.youtube.com/watch?v=HnOffpEN9UE',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/6521a668740b74782eea6c11d086775f/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_makala_slo_jam',
    title: "SLO' JAM",
    artist: 'Makala',
    album: 'YAMOTO',
    youtubeVideoId: 'L1MqSJVx3XI',
    youtubeFallbackVideoIds: ['IGMoAKQP38M', 'GJRsRCyU978'],
    youtubeUrl: 'https://www.youtube.com/watch?v=L1MqSJVx3XI',
    coverUrl:
      'https://cdn-images.dzcdn.net/images/cover/501200205a5843042b7a7e42c22d7912/250x250-000000-80-0-0.jpg',
  },
  {
    id: 'lisiere_app_theme_nocturno_piano',
    title: 'Nocturno en FaMenor',
    artist: 'José Luna-Patiño',
    album: 'Piano Nocturne',
    audiusTrackId: 'kGJPRaN',
    audiusExternalUrl: 'https://audius.co/josel_1p/nocturno-en-famenor',
    coverUrl:
      'https://audius-creator-8.theblueprint.xyz/content/QmXwF1kzzM6veajBGzxNFvmELT9Y3LntcCW9v4qCSD29D1/150x150.jpg',
  },
  {
    id: 'lisiere_app_theme_lofi_chill_beat',
    title: 'Lofi Instrumental Chill Beat',
    artist: 'Lofi Army',
    album: 'Late Night Reading',
    audiusTrackId: '2RlV2',
    audiusExternalUrl: 'https://audius.co/LofiArmy/lofi-instrumental-hip-hop-chill-beat',
    coverUrl:
      'https://audius-content-8.figment.io/content/QmUaZHeW38c99zhLtR3oMdUuDnSwUmC2EGV8NhwNhcwi79/150x150.jpg',
  },
  {
    id: 'lisiere_app_theme_midnight_groove',
    title: 'Midnight Groove Session',
    artist: 'Myth',
    album: 'Nocturne Jazz',
    audiusTrackId: '12WM4E',
    audiusExternalUrl: 'https://audius.co/mythroath/midnight-groove-session',
    coverUrl:
      'https://v.monophonic.digital/content/01K5ENJ4FFM0MV9K2KJA9HVNPF/150x150.jpg',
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
  const audiusStream = track.audiusTrackId
    ? resolveAudiusStreamUrl(track.audiusTrackId)
    : undefined;

  if (track.youtubeUrl) {
    return {
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      coverUrl: track.coverUrl,
      source: 'youtube',
      externalUrl: track.youtubeUrl,
      streamUrl: audiusStream,
      isPreview: false,
    };
  }

  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    coverUrl: track.coverUrl,
    source: 'audius',
    streamUrl: audiusStream,
    externalUrl: track.audiusExternalUrl,
    isPreview: false,
  };
}

export function toAppThemeChapterSelection(
  track: AppThemeTrackDefinition = APP_THEME_TRACK
): ChapterThemeMusicSelection {
  const mediaUrl =
    track.youtubeUrl ||
    (track.audiusTrackId ? `/api/music/audius/stream/${encodeURIComponent(track.audiusTrackId)}` : '');

  return {
    title: track.title,
    artist: track.artist,
    mediaUrl,
    source: 'online',
  };
}
