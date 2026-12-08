import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export interface NotificationPreferences {
  enabled: boolean;
  messages: boolean;
  announcements: boolean;
}

const PREFS_KEY_PREFIX = 'lisiere_notification_prefs_';
const LAST_NOTIFIED_ANN_PREFIX = 'lisiere_last_notified_ann_ms_';
const LAST_NOTIFIED_WELCOME_PREFIX = 'lisiere_last_notified_welcome_ms_';
const PASSERELLES_PROMPT_DISMISSED_KEY = 'lisiere_notif_passerelles_dismissed';
const PHONE_PROMPT_DISMISSED_KEY = 'lisiere_phone_notif_prompt_dismissed';
const NATIVE_AUTO_ASKED_KEY = 'lisiere_native_notif_auto_asked_v1';
const PREFS_EVENT = 'lisiere-notification-prefs-changed';

const DEFAULT_PREFS: NotificationPreferences = {
  enabled: true,
  messages: true,
  announcements: true,
};

let nativeListenerRegistered = false;
let nativeNavigateHandler: ((url: string) => void) | null = null;
let lastKnownNativePermission: BrowserNotificationPermission = 'default';

export function isCapacitorNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export function registerNativeNotificationTapHandler(
  handler: (url: string) => void
): () => void {
  nativeNavigateHandler = handler;

  if (!isCapacitorNativePlatform() || nativeListenerRegistered) {
    return () => {
      if (nativeNavigateHandler === handler) {
        nativeNavigateHandler = null;
      }
    };
  }

  nativeListenerRegistered = true;
  void LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
    const extraUrl = action.notification?.extra?.url;
    if (typeof extraUrl === 'string' && extraUrl && nativeNavigateHandler) {
      nativeNavigateHandler(extraUrl);
    }
  }).catch(() => {
    nativeListenerRegistered = false;
  });

  return () => {
    if (nativeNavigateHandler === handler) {
      nativeNavigateHandler = null;
    }
  };
}

function mapNativeDisplayToPermission(
  display?: string
): BrowserNotificationPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

function hashTagToNotificationId(tag?: string): number {
  const source = tag || `lisiere-${Date.now()}`;
  let hash = 0;
  for (let i = 0; i < source.length; i += 1) {
    hash = (hash * 31 + source.charCodeAt(i)) | 0;
  }
  return Math.max(1, Math.abs(hash) % 2147483640);
}

export async function checkLisiereNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (isCapacitorNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      lastKnownNativePermission = mapNativeDisplayToPermission(status.display);
      return lastKnownNativePermission;
    } catch {
      return lastKnownNativePermission;
    }
  }
  return getBrowserNotificationPermission();
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined') return 'unsupported';
  if (isCapacitorNativePlatform()) {
    return lastKnownNativePermission;
  }
  if (!('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function readNotificationPreferences(
  userId?: string | null
): NotificationPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  const key = `${PREFS_KEY_PREFIX}${userId || 'guest'}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      enabled: parsed.enabled !== false,
      messages: parsed.messages !== false,
      announcements: parsed.announcements !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeNotificationPreferences(
  userId: string | null | undefined,
  prefs: NotificationPreferences
): void {
  if (typeof window === 'undefined') return;
  const key = `${PREFS_KEY_PREFIX}${userId || 'guest'}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent(PREFS_EVENT));
  } catch {
    // Ignore storage restrictions
  }
}

export function readLastNotifiedAnnouncementMs(userId?: string | null): number {
  if (!userId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(`${LAST_NOTIFIED_ANN_PREFIX}${userId}`);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function writeLastNotifiedAnnouncementMs(
  userId: string | null | undefined,
  ms: number
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LAST_NOTIFIED_ANN_PREFIX}${userId}`, String(ms));
  } catch {
    // Ignore storage restrictions
  }
}

export function readLastNotifiedWelcomeMs(userId?: string | null): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(
      `${LAST_NOTIFIED_WELCOME_PREFIX}${userId || 'guest'}`
    );
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function writeLastNotifiedWelcomeMs(
  userId: string | null | undefined,
  ms: number
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${LAST_NOTIFIED_WELCOME_PREFIX}${userId || 'guest'}`,
      String(ms)
    );
  } catch {
    // Ignore storage restrictions
  }
}

export function readPasserellesNotifPromptDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PASSERELLES_PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPasserellesNotifPrompt(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PASSERELLES_PROMPT_DISMISSED_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

export function readPhoneNotifPromptDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PHONE_PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPhoneNotifPrompt(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PHONE_PROMPT_DISMISSED_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

export function readNativeAutoPromptAttempted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(NATIVE_AUTO_ASKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markNativeAutoPromptAttempted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NATIVE_AUTO_ASKED_KEY, '1');
  } catch {
    // Ignore storage restrictions
  }
}

export interface LisiereNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  onNavigate?: () => void;
}

export async function dispatchBrowserNotification(
  payload: LisiereNotificationPayload
): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const targetUrl = payload.url || '/';

  if (isCapacitorNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashTagToNotificationId(payload.tag),
            title: payload.title,
            body: payload.body,
            schedule: { at: new Date(Date.now() + 120) },
            extra: { url: targetUrl },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (!('Notification' in window) || window.Notification.permission !== 'granted') {
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, {
          body: payload.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: payload.tag,
          data: { url: targetUrl },
        });
        return true;
      }
    }
  } catch {
    // Fall back to Window Notification API below
  }

  try {
    const notification = new window.Notification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      tag: payload.tag,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus restriction
      }
      payload.onNavigate?.();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function requestLisiereNotifications(
  userId?: string | null
): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined') return 'unsupported';

  if (isCapacitorNativePlatform()) {
    try {
      markNativeAutoPromptAttempted();
      const status = await LocalNotifications.requestPermissions();
      const mapped = mapNativeDisplayToPermission(status.display);
      lastKnownNativePermission = mapped;
      const current = readNotificationPreferences(userId);
      if (mapped === 'granted') {
        writeNotificationPreferences(userId, {
          ...current,
          enabled: true,
        });
        void dispatchBrowserNotification({
          title: 'Notifications activées sur Lisière',
          body: 'Vous recevrez les alertes pour vos messages privés, annonces et arrivées de membres.',
          tag: 'lisiere-notif-enabled',
          url: '/',
        });
      } else {
        window.dispatchEvent(new CustomEvent(PREFS_EVENT));
      }
      return mapped;
    } catch {
      return checkLisiereNotificationPermission();
    }
  }

  if (!('Notification' in window)) {
    return 'unsupported';
  }

  try {
    const result = await window.Notification.requestPermission();
    const current = readNotificationPreferences(userId);
    if (result === 'granted') {
      writeNotificationPreferences(userId, {
        ...current,
        enabled: true,
      });
      void dispatchBrowserNotification({
        title: 'Notifications activées sur Lisière',
        body: 'Vous recevrez les alertes pour vos nouveaux messages privés, annonces et arrivées de membres.',
        tag: 'lisiere-notif-enabled',
        url: '/',
      });
    } else {
      window.dispatchEvent(new CustomEvent(PREFS_EVENT));
    }
    return result;
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function useLisiereNotifications(userId?: string | null) {
  const isNative = isCapacitorNativePlatform();
  const [permission, setPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    readNotificationPreferences(userId)
  );
  const [requesting, setRequesting] = useState(false);

  const syncFromEnvironment = useCallback(() => {
    setPrefs(readNotificationPreferences(userId));
    if (isNative) {
      void checkLisiereNotificationPermission().then((next) => {
        setPermission(next);
      });
    } else {
      setPermission(getBrowserNotificationPermission());
    }
  }, [userId, isNative]);

  useEffect(() => {
    syncFromEnvironment();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncFromEnvironment();
      }
    };
    window.addEventListener(PREFS_EVENT, syncFromEnvironment);
    window.addEventListener('focus', syncFromEnvironment);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(PREFS_EVENT, syncFromEnvironment);
      window.removeEventListener('focus', syncFromEnvironment);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncFromEnvironment]);

  const requestPermission = useCallback(async () => {
    setRequesting(true);
    try {
      const next = await requestLisiereNotifications(userId);
      setPermission(next);
      setPrefs(readNotificationPreferences(userId));
      return next;
    } finally {
      setRequesting(false);
    }
  }, [userId]);

  const updatePreferences = useCallback(
    (partial: Partial<NotificationPreferences>) => {
      const next: NotificationPreferences = {
        ...readNotificationPreferences(userId),
        ...partial,
      };
      writeNotificationPreferences(userId, next);
      setPrefs(next);
    },
    [userId]
  );

  const isActive = permission === 'granted' && prefs.enabled;

  return {
    supported: isNative || permission !== 'unsupported',
    isNative,
    permission,
    prefs,
    isActive,
    requesting,
    requestPermission,
    updatePreferences,
  };
}
