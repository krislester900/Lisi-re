import { useCallback, useEffect, useState } from 'react';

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
const PREFS_EVENT = 'lisiere-notification-prefs-changed';

const DEFAULT_PREFS: NotificationPreferences = {
  enabled: true,
  messages: true,
  announcements: true,
};

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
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
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }

  const targetUrl = payload.url || '/';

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
  if (typeof window === 'undefined' || !('Notification' in window)) {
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
  const [permission, setPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    readNotificationPreferences(userId)
  );
  const [requesting, setRequesting] = useState(false);

  const syncFromEnvironment = useCallback(() => {
    setPermission(getBrowserNotificationPermission());
    setPrefs(readNotificationPreferences(userId));
  }, [userId]);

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
    supported: permission !== 'unsupported',
    permission,
    prefs,
    isActive,
    requesting,
    requestPermission,
    updatePreferences,
  };
}
