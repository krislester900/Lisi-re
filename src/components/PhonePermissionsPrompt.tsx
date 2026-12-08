import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Share, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  dismissPhoneNotifPrompt,
  markNativeAutoPromptAttempted,
  readNativeAutoPromptAttempted,
  readPhoneNotifPromptDismissed,
  useLisiereNotifications,
} from '../lib/notificationsService';

interface PhonePermissionsPromptProps {
  introActive?: boolean;
  hasBlockingModal?: boolean;
  onOpenMobileGuide?: () => void;
}

export function PhonePermissionsPrompt({
  introActive = false,
  hasBlockingModal = false,
  onOpenMobileGuide,
}: PhonePermissionsPromptProps) {
  const { user } = useAuth();
  const { isIOS, isAndroid, isMobileViewport, isInstalled, isNativeApp } = usePWAInstall();
  const { supported, permission, isActive, requesting, requestPermission } =
    useLisiereNotifications(user?.uid);

  const [dismissed, setDismissed] = useState<boolean>(() => readPhoneNotifPromptDismissed());
  const [dwellReady, setDwellReady] = useState(false);
  const [justGranted, setJustGranted] = useState(false);
  const nativeAttemptedRef = useRef(false);

  const needsIOSHomeScreen = isIOS && !isInstalled && !isNativeApp;
  const isPhoneEnvironment = isNativeApp || isMobileViewport || isIOS || isAndroid;

  // On native APK (Android / iOS Capacitor), trigger the OS runtime notification dialog once
  // shortly after sign-in so the user gets the genuine system permission popup automatically.
  useEffect(() => {
    if (!user?.uid || introActive || hasBlockingModal) return;
    if (!isNativeApp) return;
    if (permission !== 'default') return;
    if (nativeAttemptedRef.current || readNativeAutoPromptAttempted()) return;

    const timer = window.setTimeout(() => {
      nativeAttemptedRef.current = true;
      markNativeAutoPromptAttempted();
      void requestPermission();
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [user?.uid, introActive, hasBlockingModal, isNativeApp, permission, requestPermission]);

  // On mobile web / PWA (and as a gentle fallback on native if dismissed initially),
  // wait 10s of dwell time before showing a soft bottom floating prompt.
  useEffect(() => {
    if (!user?.uid || introActive || !isPhoneEnvironment || dismissed || isActive) {
      setDwellReady(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setDwellReady(true);
    }, 10000);

    return () => window.clearTimeout(timer);
  }, [user?.uid, introActive, isPhoneEnvironment, dismissed, isActive]);

  const handleDismiss = () => {
    dismissPhoneNotifPrompt();
    setDismissed(true);
  };

  const handleAuthorize = async () => {
    const result = await requestPermission();
    if (result === 'granted') {
      setJustGranted(true);
      window.setTimeout(() => {
        setJustGranted(false);
        dismissPhoneNotifPrompt();
        setDismissed(true);
      }, 2200);
    } else if (result === 'denied') {
      dismissPhoneNotifPrompt();
      setDismissed(true);
    }
  };

  if (!user || introActive || hasBlockingModal || !isPhoneEnvironment) {
    return null;
  }

  if (justGranted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-[76px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-[360px] z-40 rounded-2xl border border-emerald-200/80 dark:border-emerald-400/20 bg-[#FAF8F5]/95 dark:bg-[#10131C]/95 backdrop-blur-xl px-4 py-3 shadow-lg flex items-center gap-3"
      >
        <div className="w-8 h-8 rounded-full bg-emerald-100/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-stone-950 dark:text-white">
            Notifications activées
          </p>
          <p className="text-[11px] text-stone-500 dark:text-slate-400 leading-snug mt-0.5">
            Vos messages privés et annonces apparaîtront sur ce téléphone.
          </p>
        </div>
      </div>
    );
  }

  if (dismissed || !dwellReady || isActive || permission === 'denied') {
    return null;
  }

  if (!supported && !needsIOSHomeScreen) {
    return null;
  }

  return (
    <aside
      aria-label="Autorisation des notifications sur téléphone"
      className="fixed bottom-[76px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-[368px] z-40 rounded-2xl border border-stone-200/85 dark:border-white/[0.1] bg-[#FAF8F5]/95 dark:bg-[#10131C]/95 backdrop-blur-xl px-4 py-3.5 shadow-[0_14px_34px_-12px_rgba(28,25,23,0.16)] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)]"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-full bg-stone-200/75 dark:bg-white/[0.08] text-stone-800 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
          {needsIOSHomeScreen ? (
            <Share className="w-4 h-4" />
          ) : (
            <Bell className="w-4 h-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-stone-950 dark:text-white leading-snug">
              {needsIOSHomeScreen
                ? 'Notifications sur iPhone'
                : 'Rester prévenu sur ce téléphone'}
            </p>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Fermer la proposition de notifications"
              className="-mt-1 -mr-1 w-7 h-7 rounded-full text-stone-400 dark:text-slate-500 hover:text-stone-700 dark:hover:text-slate-200 inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-[11px] text-stone-600 dark:text-slate-400 leading-relaxed mt-1">
            {needsIOSHomeScreen
              ? 'Ajoutez Lisière à l’écran d’accueil (Partager → Sur l’écran d’accueil) pour recevoir les alertes.'
              : 'Autorisez les notifications pour vos messages privés, annonces et arrivées de membres.'}
          </p>

          <div className="mt-2.5 flex items-center gap-2">
            {needsIOSHomeScreen ? (
              <>
                {onOpenMobileGuide && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDismiss();
                      onOpenMobileGuide();
                    }}
                    className="whitespace-nowrap shrink-0 min-h-[32px] px-3.5 py-1.5 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 text-[11px] font-medium hover:opacity-90 transition-opacity"
                  >
                    Voir comment faire
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="whitespace-nowrap shrink-0 min-h-[32px] px-3 py-1.5 rounded-full text-[11px] font-medium text-stone-600 dark:text-slate-300 hover:text-stone-950 dark:hover:text-white transition-colors"
                >
                  Plus tard
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={requesting}
                  onClick={() => void handleAuthorize()}
                  className="whitespace-nowrap shrink-0 min-h-[32px] px-3.5 py-1.5 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 text-[11px] font-medium hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  {requesting ? 'Demande…' : 'Autoriser'}
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="whitespace-nowrap shrink-0 min-h-[32px] px-3 py-1.5 rounded-full text-[11px] font-medium text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white transition-colors"
                >
                  Plus tard
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
