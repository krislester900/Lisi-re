import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

declare const __LISIERE_BUILD_ID__: string | undefined;

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'downloading'
  | 'ready'
  | 'updating';

export interface AppUpdateState {
  status: AppUpdateStatus;
  hasUpdate: boolean;
  lastCheckedAt: number | null;
  currentVersion: string;
  latestVersion: string | null;
  isStandalone: boolean;
  isNativeApp: boolean;
  autoReloadBlockedByActivity: boolean;
}

const UPDATE_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const MIN_BACKGROUND_CHECK_GAP_MS = 25 * 1000;
const RELOAD_GUARD_KEY = 'lisiere_last_sw_reload_ts';
const RELOAD_GUARD_WINDOW_MS = 20 * 1000;

const CURRENT_BUILD_ID =
  typeof __LISIERE_BUILD_ID__ === 'string' && __LISIERE_BUILD_ID__
    ? __LISIERE_BUILD_ID__
    : 'dev';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      document.referrer.startsWith('android-app://')
    );
  } catch {
    return false;
  }
}

function detectCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    }).Capacitor;
    return Boolean(cap?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function isUserActivelyBusy(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (active) {
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
      return true;
    }
  }
  const audios = document.querySelectorAll('audio');
  for (let i = 0; i < audios.length; i++) {
    const audio = audios[i];
    if (!audio.paused && !audio.ended) {
      return true;
    }
  }
  return false;
}

function canSafelyAutoReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (raw) {
      const last = Number(raw);
      if (Number.isFinite(last) && Date.now() - last < RELOAD_GUARD_WINDOW_MS) {
        return false;
      }
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
  return !isUserActivelyBusy();
}

function markReloadTimestamp(): void {
  try {
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    // Ignore sessionStorage restrictions
  }
}

let state: AppUpdateState = {
  status: 'idle',
  hasUpdate: false,
  lastCheckedAt: null,
  currentVersion: CURRENT_BUILD_ID,
  latestVersion: null,
  isStandalone: detectStandalone(),
  isNativeApp: detectCapacitorNative(),
  autoReloadBlockedByActivity: false,
};

const listeners = new Set<(next: AppUpdateState) => void>();
let initialized = false;
let swRegistration: ServiceWorkerRegistration | undefined;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | undefined;
let lastCheckStartedAt = 0;
let hadInitialController = false;
let checkInFlight: Promise<boolean> | null = null;

function setState(partial: Partial<AppUpdateState>): void {
  state = { ...state, ...partial };
  for (const listener of listeners) {
    listener(state);
  }
}

async function fetchRemoteBuildVersion(): Promise<string | null> {
  if (typeof window === 'undefined' || state.isNativeApp) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const resp = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const data = (await resp.json()) as { version?: unknown };
    return typeof data.version === 'string' && data.version.trim()
      ? data.version.trim()
      : null;
  } catch {
    return null;
  }
}

export async function applyPendingAppUpdate(): Promise<void> {
  setState({ status: 'updating' });
  markReloadTimestamp();
  try {
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    if (updateSWFn) {
      await updateSWFn(true);
    }
  } catch {
    // Fall back to hard reload below
  }
  window.setTimeout(() => {
    window.location.reload();
  }, 250);
}

export async function checkForAppUpdates(manual = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return state.hasUpdate;
  }

  const now = Date.now();
  if (!manual && now - lastCheckStartedAt < MIN_BACKGROUND_CHECK_GAP_MS) {
    return state.hasUpdate;
  }
  if (checkInFlight) {
    return checkInFlight;
  }

  lastCheckStartedAt = now;
  setState({ status: 'checking' });

  checkInFlight = (async () => {
    try {
      const remoteVersion = await fetchRemoteBuildVersion();
      if (remoteVersion) {
        setState({ latestVersion: remoteVersion });
      }

      if (swRegistration) {
        await swRegistration.update().catch(() => {});
      }

      const waitingWorker = swRegistration?.waiting;
      const versionChanged = Boolean(
        remoteVersion &&
          CURRENT_BUILD_ID !== 'dev' &&
          remoteVersion !== CURRENT_BUILD_ID
      );

      if (waitingWorker) {
        if (!manual && canSafelyAutoReload()) {
          await applyPendingAppUpdate();
          return true;
        }
        setState({
          status: 'ready',
          hasUpdate: true,
          lastCheckedAt: Date.now(),
          autoReloadBlockedByActivity: isUserActivelyBusy(),
        });
        return true;
      }

      if (versionChanged && swRegistration) {
        // Trigger another SW update cycle if version.json changed ahead of SW check
        await swRegistration.update().catch(() => {});
        if (swRegistration.installing) {
          setState({
            status: 'downloading',
            lastCheckedAt: Date.now(),
          });
          return true;
        }
      }

      setState({
        status: state.hasUpdate ? 'ready' : 'up-to-date',
        lastCheckedAt: Date.now(),
      });
      return state.hasUpdate;
    } finally {
      checkInFlight = null;
    }
  })();

  return checkInFlight;
}

export function initAppUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (import.meta.env.DEV) {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
        .catch(() => {});
    }
    return;
  }

  hadInitialController = Boolean(navigator.serviceWorker?.controller);
  setState({
    isStandalone: detectStandalone(),
    isNativeApp: detectCapacitorNative(),
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadInitialController) {
        hadInitialController = true;
        return;
      }
      if (state.status === 'updating') return;
      if (canSafelyAutoReload()) {
        markReloadTimestamp();
        setState({ status: 'updating', hasUpdate: false });
        window.location.reload();
      } else {
        setState({
          status: 'ready',
          hasUpdate: true,
          autoReloadBlockedByActivity: true,
        });
      }
    });
  }

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (canSafelyAutoReload()) {
        void applyPendingAppUpdate();
      } else {
        setState({
          status: 'ready',
          hasUpdate: true,
          autoReloadBlockedByActivity: true,
        });
      }
    },
    onRegisteredSW(_swUrl, registration) {
      swRegistration = registration;
      if (!registration) return;

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        setState({ status: 'downloading' });
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            if (canSafelyAutoReload()) {
              void applyPendingAppUpdate();
            } else {
              setState({
                status: 'ready',
                hasUpdate: true,
                autoReloadBlockedByActivity: true,
              });
            }
          }
        });
      });

      window.setTimeout(() => {
        void checkForAppUpdates(false);
      }, 2500);
    },
  });

  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdates(false);
    }
  }, UPDATE_CHECK_INTERVAL_MS);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForAppUpdates(false);
    }
  });

  window.addEventListener('focus', () => {
    void checkForAppUpdates(false);
  });

  window.addEventListener('online', () => {
    void checkForAppUpdates(false);
  });
}

export function useAppUpdater() {
  const [snapshot, setSnapshot] = useState<AppUpdateState>(state);

  useEffect(() => {
    listeners.add(setSnapshot);
    setSnapshot(state);
    return () => {
      listeners.delete(setSnapshot);
    };
  }, []);

  return {
    ...snapshot,
    isChecking: snapshot.status === 'checking' || snapshot.status === 'downloading',
    checkForUpdates: () => checkForAppUpdates(true),
    applyUpdate: () => applyPendingAppUpdate(),
  };
}
