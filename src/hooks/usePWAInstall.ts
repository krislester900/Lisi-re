import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const INSTALLED_HINT_KEY = 'lisiere_pwa_installed';

function readInstalledHint(): boolean {
  try {
    return window.localStorage.getItem(INSTALLED_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeInstalledHint(installed: boolean): void {
  try {
    if (installed) {
      window.localStorage.setItem(INSTALLED_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(INSTALLED_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const checkCapacitorNative = (): boolean => {
      try {
        const cap = (window as unknown as {
          Capacitor?: { isNativePlatform?: () => boolean };
        }).Capacitor;
        return Boolean(cap?.isNativePlatform?.());
      } catch {
        return false;
      }
    };

    const checkStandalone = (): boolean => {
      const standalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
        document.referrer.startsWith('android-app://');
      return standalone;
    };

    const native = checkCapacitorNative();
    setIsNativeApp(native);

    const standalone = checkStandalone();
    if (standalone || native) {
      writeInstalledHint(true);
      setIsInstalled(true);
    } else if (readInstalledHint()) {
      setIsInstalled(true);
    }

    const nav = window.navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; id?: string }>>;
    };
    if (!standalone && !native && typeof nav.getInstalledRelatedApps === 'function') {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) {
            writeInstalledHint(true);
            setIsInstalled(true);
            setDeferredPrompt(null);
          }
        })
        .catch(() => {});
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));
    setIsMobileViewport(/android|iphone|ipad|ipod|mobile/.test(userAgent));
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      const active = checkStandalone() || checkCapacitorNative();
      if (active) {
        writeInstalledHint(true);
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };
    mediaQuery.addEventListener?.('change', handleDisplayModeChange);

    const handleBeforeInstallPrompt = async (e: Event) => {
      e.preventDefault();
      // If we are already inside standalone/native, never expose an install prompt
      if (checkStandalone() || checkCapacitorNative()) {
        setDeferredPrompt(null);
        setIsInstalled(true);
        return;
      }

      // Check whether Chromium still reports an installed related app
      if (typeof nav.getInstalledRelatedApps === 'function') {
        try {
          const apps = await nav.getInstalledRelatedApps();
          if (Array.isArray(apps) && apps.length > 0) {
            writeInstalledHint(true);
            setIsInstalled(true);
            setDeferredPrompt(null);
            return;
          }
        } catch {
          // Proceed normally if getInstalledRelatedApps fails
        }
      }

      // User uninstalled or hasn't installed yet in this browser profile
      writeInstalledHint(false);
      setIsInstalled(false);
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      writeInstalledHint(true);
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      writeInstalledHint(true);
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt) && !isInstalled && !isNativeApp,
    isInstalled,
    isNativeApp,
    isIOS,
    isAndroid,
    isMobileViewport,
    isInIframe,
    install,
  };
}
