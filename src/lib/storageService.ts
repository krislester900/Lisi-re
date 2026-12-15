/**
 * Client-side image compression for zero-config mobile & desktop photo uploads
 * plus music link parsing (Spotify, YouTube, SoundCloud, Deezer, direct audio).
 */

import { Capacitor } from '@capacitor/core';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from './firebase';
import { addLocalAudioFiles } from './localAudioStore';
import { sanitizeHttpUrl } from './urlSecurity';

const MAX_INLINE_WALL_DATA_URL_CHARS = 52000;
const MAX_INLINE_AVATAR_DATA_URL_CHARS = 42000;
const IMAGE_STORAGE_TIMEOUT_MS = 7000;

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function tryUploadImageBlobToStorage(
  folder: 'wallPhotos' | 'avatars' | 'storyCovers',
  ownerId: string | undefined,
  blob: Blob | null
): Promise<string | null> {
  if (!blob) return null;
  const effectiveUid = (ownerId || auth.currentUser?.uid || '').trim();
  if (!effectiveUid) return null;

  const safeUid = effectiveUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const safeId = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${folder}/${safeUid}/${safeId}.jpg`;

  try {
    const storageRef = ref(storage, storagePath);
    const uploadPromise = uploadBytes(storageRef, blob, {
      contentType: 'image/jpeg',
    }).then((snap) => getDownloadURL(snap.ref));

    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('IMAGE_STORAGE_TIMEOUT')), IMAGE_STORAGE_TIMEOUT_MS);
    });

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    if (downloadUrl && downloadUrl.length <= 1000) {
      return downloadUrl;
    }
  } catch {
    // Graceful fallback to compact inline JPEG data URL below
  }
  return null;
}

async function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  const isImageMime = file.type.startsWith('image/');
  const isImageExt = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name);
  if (!isImageMime && !isImageExt) {
    throw new Error('Sélectionnez une image depuis votre téléphone ou ordinateur (JPG, PNG, WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Cette image est trop lourde (maximum 15 Mo avant compression).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire cette photo.'));
      }
    };
    reader.onerror = () => reject(new Error('Impossible de lire cette photo.'));
    reader.readAsDataURL(file);
  });

  return new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(
        new Error(
          'Format d’image non pris en charge par ce navigateur (convertissez en JPG ou PNG si besoin).'
        )
      );
    el.src = dataUrl;
  });
}

export async function compressPhotoForWall(file: File, ownerId?: string): Promise<string> {
  const img = await loadImageFromFile(file);

  const primaryScale = Math.min(1, 960 / Math.max(img.width || 1, img.height || 1));
  const primaryCanvas = document.createElement('canvas');
  primaryCanvas.width = Math.max(1, Math.round((img.width || 1) * primaryScale));
  primaryCanvas.height = Math.max(1, Math.round((img.height || 1) * primaryScale));
  const primaryCtx = primaryCanvas.getContext('2d');
  if (!primaryCtx) {
    throw new Error('Traitement d’image indisponible sur ce navigateur.');
  }
  primaryCtx.drawImage(img, 0, 0, primaryCanvas.width, primaryCanvas.height);

  const primaryBlob = await canvasToJpegBlob(primaryCanvas, 0.82);
  const uploadedUrl = await tryUploadImageBlobToStorage('wallPhotos', ownerId, primaryBlob);
  if (uploadedUrl) {
    return uploadedUrl;
  }

  const maxSideList = [640, 520, 420];
  const qualities = [0.72, 0.58, 0.44];

  for (const maxSide of maxSideList) {
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Traitement d’image indisponible sur ce navigateur.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualities) {
      const compressed = canvas.toDataURL('image/jpeg', quality);
      if (compressed.length <= MAX_INLINE_WALL_DATA_URL_CHARS) {
        return compressed;
      }
    }
  }

  throw new Error(
    'Cette photo reste trop dense après compression. Essayez une autre photo ou collez son lien.'
  );
}

export async function compressAvatarForProfile(file: File, userId?: string): Promise<string> {
  const img = await loadImageFromFile(file);
  const srcWidth = img.width || 1;
  const srcHeight = img.height || 1;
  const cropSide = Math.min(srcWidth, srcHeight);
  const offsetX = Math.max(0, Math.round((srcWidth - cropSide) / 2));
  const offsetY = Math.max(0, Math.round((srcHeight - cropSide) / 2));

  const primaryCanvas = document.createElement('canvas');
  primaryCanvas.width = 400;
  primaryCanvas.height = 400;
  const primaryCtx = primaryCanvas.getContext('2d');
  if (!primaryCtx) {
    throw new Error('Traitement d’image indisponible sur ce navigateur.');
  }
  primaryCtx.drawImage(img, offsetX, offsetY, cropSide, cropSide, 0, 0, 400, 400);
  const primaryBlob = await canvasToJpegBlob(primaryCanvas, 0.84);
  const uploadedUrl = await tryUploadImageBlobToStorage('avatars', userId, primaryBlob);
  if (uploadedUrl) {
    return uploadedUrl;
  }

  const targetSizes = [300, 240, 192];
  const qualities = [0.76, 0.64, 0.5];

  for (const size of targetSizes) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Traitement d’image indisponible sur ce navigateur.');
    }
    ctx.drawImage(img, offsetX, offsetY, cropSide, cropSide, 0, 0, size, size);

    for (const quality of qualities) {
      const compressed = canvas.toDataURL('image/jpeg', quality);
      if (compressed.length <= MAX_INLINE_AVATAR_DATA_URL_CHARS) {
        return compressed;
      }
    }
  }

  throw new Error(
    'Cette photo de profil reste trop lourde après compression. Essayez une autre image.'
  );
}

export async function compressNovelCover(file: File, authorId?: string): Promise<string> {
  const img = await loadImageFromFile(file);
  const srcWidth = img.width || 1;
  const srcHeight = img.height || 1;
  const targetRatio = 2 / 3;
  const srcRatio = srcWidth / srcHeight;

  let cropW = srcWidth;
  let cropH = srcHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (srcRatio > targetRatio) {
    cropW = Math.round(srcHeight * targetRatio);
    offsetX = Math.max(0, Math.round((srcWidth - cropW) / 2));
  } else if (srcRatio < targetRatio) {
    cropH = Math.round(srcWidth / targetRatio);
    offsetY = Math.max(0, Math.round((srcHeight - cropH) / 2));
  }

  const primaryCanvas = document.createElement('canvas');
  primaryCanvas.width = 600;
  primaryCanvas.height = 900;
  const primaryCtx = primaryCanvas.getContext('2d');
  if (!primaryCtx) {
    throw new Error('Traitement d’image indisponible sur ce navigateur.');
  }
  primaryCtx.drawImage(img, offsetX, offsetY, cropW, cropH, 0, 0, 600, 900);
  const primaryBlob = await canvasToJpegBlob(primaryCanvas, 0.84);
  const uploadedUrl = await tryUploadImageBlobToStorage('storyCovers', authorId, primaryBlob);
  if (uploadedUrl) {
    return uploadedUrl;
  }

  const targetWidths = [460, 380, 300, 240];
  const qualities = [0.76, 0.62, 0.48];

  for (const width of targetWidths) {
    const height = Math.round(width * 1.5);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Traitement d’image indisponible sur ce navigateur.');
    }
    ctx.drawImage(img, offsetX, offsetY, cropW, cropH, 0, 0, width, height);

    for (const quality of qualities) {
      const compressed = canvas.toDataURL('image/jpeg', quality);
      if (compressed.length <= MAX_INLINE_WALL_DATA_URL_CHARS) {
        return compressed;
      }
    }
  }

  throw new Error(
    'Cette couverture reste trop lourde après compression. Essayez une autre image ou collez un lien.'
  );
}

export interface ParsedMusicSource {
  type: 'audio' | 'youtube' | 'soundcloud' | 'spotify' | 'deezer' | 'link' | 'none';
  trackId?: string;
  embedUrl?: string;
  originalUrl?: string;
}

function normalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/music/')) {
    return trimmed;
  }
  const candidate = /^(www\.|open\.spotify\.com|youtu\.be|youtube\.com|music\.youtube\.com|soundcloud\.com|deezer\.com)/i.test(
    trimmed
  )
    ? `https://${trimmed}`
    : trimmed;
  return sanitizeHttpUrl(candidate, { allowRelativeApiOrAssets: true });
}

export function parseMusicSource(rawUrl: string): ParsedMusicSource {
  const url = normalizeUrl(rawUrl);
  if (!url) return { type: 'none' };

  const lower = url.toLowerCase();
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  const audiusProxyMatch = url.match(/\/api\/music\/audius\/stream\/([a-zA-Z0-9_-]+)/i);
  if (audiusProxyMatch) {
    const cleanId = encodeURIComponent(audiusProxyMatch[1]);
    return {
      type: 'audio',
      trackId: audiusProxyMatch[1],
      originalUrl: isNative
        ? `https://api.audius.co/v1/tracks/${cleanId}/stream?app_name=Lisiere`
        : `/api/music/audius/stream/${cleanId}`,
    };
  }

  const audiusDirectMatch = url.match(/\/v1\/tracks\/([^/?#]+)\/stream/i);
  if (audiusDirectMatch) {
    const cleanId = encodeURIComponent(audiusDirectMatch[1]);
    return {
      type: 'audio',
      trackId: audiusDirectMatch[1],
      originalUrl: isNative
        ? `https://api.audius.co/v1/tracks/${cleanId}/stream?app_name=Lisiere`
        : `/api/music/audius/stream/${cleanId}`,
    };
  }

  const deezerProxyMatch = url.match(/\/api\/music\/deezer\/stream\/([0-9]+)/i);
  if (deezerProxyMatch) {
    return {
      type: 'audio',
      originalUrl: `/api/music/deezer/stream/${deezerProxyMatch[1]}`,
    };
  }

  const uploadedAudioMatch = url.match(/\/api\/music\/uploaded\/([a-zA-Z0-9_-]+)/i);
  if (uploadedAudioMatch) {
    return {
      type: 'audio',
      originalUrl: `/api/music/uploaded/${encodeURIComponent(uploadedAudioMatch[1])}`,
    };
  }

  if (
    /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)(\?|$)/i.test(lower) ||
    /dzcdn\.net\//i.test(lower) ||
    (/firebasestorage\.googleapis\.com\//i.test(lower) && /storyaudio/i.test(lower))
  ) {
    return { type: 'audio', originalUrl: url };
  }

  // YouTube (watch, youtu.be, music.youtube, m.youtube, youtube-nocookie, shorts, embed, live)
  const ytShort = url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/);
  const ytLong = url.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
  const ytPath = url.match(/(?:youtube(?:-nocookie)?\.com)\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{6,})/);
  const ytId = ytShort?.[1] || ytLong?.[1] || ytPath?.[1];
  if (ytId) {
    const rawOrigin = typeof window !== 'undefined' ? window.location?.origin || '' : '';
    const isPublicOrigin =
      Boolean(rawOrigin) &&
      rawOrigin.startsWith('https://') &&
      !/^https:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(rawOrigin);
    const originParam = isPublicOrigin ? `&origin=${encodeURIComponent(rawOrigin)}` : '';
    return {
      type: 'youtube',
      trackId: ytId,
      embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(
        ytId
      )}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1${originParam}`,
      originalUrl: url,
    };
  }

  // SoundCloud
  if (lower.includes('soundcloud.com/')) {
    return {
      type: 'soundcloud',
      embedUrl: `https://w.soundcloud.com/player/?url=${encodeURIComponent(
        url
      )}&auto_play=true&visual=false&show_artwork=false`,
      originalUrl: url,
    };
  }

  // Spotify
  const spotifyMatch = url.match(
    /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist)\/([a-zA-Z0-9]+)/
  );
  if (spotifyMatch) {
    return {
      type: 'spotify',
      embedUrl: `https://open.spotify.com/embed/${spotifyMatch[1]}/${spotifyMatch[2]}?utm_source=generator&theme=0`,
      originalUrl: url,
    };
  }

  // Deezer
  const deezerMatch = url.match(/deezer\.com\/(?:[a-z]+\/)?(track|album|playlist)\/([0-9]+)/);
  if (deezerMatch) {
    return {
      type: 'deezer',
      embedUrl: `https://widget.deezer.com/widget/light/${deezerMatch[1]}/${deezerMatch[2]}`,
      originalUrl: url,
    };
  }

  return { type: 'link', originalUrl: url };
}

const MAX_STORY_AUDIO_BYTES = 15 * 1024 * 1024;
const STORY_AUDIO_EXT_REGEX = /\.(mp3|m4a|mp4|wav|ogg|opus|aac|flac|webm)$/i;

export interface UploadedStoryThemeAudio {
  title: string;
  artist: string;
  mediaUrl: string;
  durationMs?: number;
}

export async function uploadStoryThemeAudio(
  authorId: string,
  file: File
): Promise<UploadedStoryThemeAudio> {
  const isAudioMime = Boolean(file.type && file.type.toLowerCase().startsWith('audio/'));
  const isAudioExt = STORY_AUDIO_EXT_REGEX.test(file.name || '');
  if (!isAudioMime && !isAudioExt) {
    throw new Error(
      'Sélectionnez un fichier audio compatible depuis votre téléphone (MP3, M4A, WAV, OGG, AAC, FLAC).'
    );
  }
  if (file.size < 512) {
    throw new Error('Ce fichier audio semble vide ou corrompu.');
  }
  if (file.size > MAX_STORY_AUDIO_BYTES) {
    throw new Error('Ce fichier audio dépasse 15 Mo. Choisissez un extrait ou un morceau plus léger.');
  }

  const cleanTitle =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_]+/g, ' ')
      .trim()
      .slice(0, 120) || 'Son de l’auteur';

  // Keep a local copy in IndexedDB on the author's device as well
  let durationMs: number | undefined;
  try {
    const localRes = await addLocalAudioFiles([file]);
    durationMs = localRes.added[0]?.durationMs;
  } catch {
    // Non-blocking
  }

  const safeExtMatch = (file.name || '').toLowerCase().match(STORY_AUDIO_EXT_REGEX);
  const safeExt = safeExtMatch ? `.${safeExtMatch[1]}` : '.mp3';
  const safeId = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  // 1. Try Firebase Storage first for durable cross-device cloud URL
  try {
    const storagePath = `storyAudio/${authorId.replace(/[^a-zA-Z0-9_-]/g, '_')}/${safeId}${safeExt}`;
    const storageRef = ref(storage, storagePath);
    const uploadPromise = uploadBytes(storageRef, file, {
      contentType: file.type || 'audio/mpeg',
    }).then((snap) => getDownloadURL(snap.ref));

    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('STORAGE_UPLOAD_TIMEOUT')), 12000);
    });

    const downloadUrl = await Promise.race([uploadPromise, timeoutPromise]);
    if (downloadUrl && downloadUrl.length <= 1000) {
      return {
        title: cleanTitle,
        artist: 'Depuis le téléphone de l’auteur',
        mediaUrl: downloadUrl,
        durationMs,
      };
    }
  } catch {
    // Fallback to authenticated server audio upload below
  }

  // 2. Fallback: Authenticated /api/music/upload endpoint
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Connectez-vous avec votre compte Google pour importer ce son.');
  }
  const idToken = await currentUser.getIdToken();
  const resp = await fetch('/api/music/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': file.type || 'audio/mpeg',
      'X-Audio-Filename': encodeURIComponent(file.name || `theme${safeExt}`),
    },
    body: file,
  });

  if (!resp.ok) {
    const payload = (await resp.json().catch(() => null)) as { error?: string } | null;
    throw new Error(
      payload?.error || 'Impossible d’envoyer ce fichier audio pour le moment.'
    );
  }

  const payload = (await resp.json()) as { url?: string };
  if (!payload?.url) {
    throw new Error('Réponse serveur invalide après l’envoi du son.');
  }

  return {
    title: cleanTitle,
    artist: 'Depuis le téléphone de l’auteur',
    mediaUrl: payload.url,
    durationMs,
  };
}

