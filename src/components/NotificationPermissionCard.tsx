import React from 'react';
import { Bell, BellOff, Check, MessageSquareHeart, Smartphone, Sparkles, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLisiereNotifications } from '../lib/notificationsService';

interface NotificationPermissionCardProps {
  variant?: 'full' | 'compact';
  context?: 'general' | 'announcements' | 'messages';
  onDismiss?: () => void;
}

export function NotificationPermissionCard({
  variant = 'full',
  context = 'general',
  onDismiss,
}: NotificationPermissionCardProps) {
  const { user } = useAuth();
  const { isIOS, isInstalled, isNativeApp } = usePWAInstall();
  const {
    supported,
    isNative,
    permission,
    prefs,
    isActive,
    requesting,
    requestPermission,
    updatePreferences,
  } = useLisiereNotifications(user?.uid);

  const needsIOSHomeScreen = isIOS && !isInstalled && !isNativeApp;

  if (!supported) {
    if (variant === 'compact') {
      if (!needsIOSHomeScreen) return null;
      return (
        <div className="p-3.5 rounded-2xl border border-stone-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#10131C]/95 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Smartphone className="w-4 h-4 text-stone-700 dark:text-slate-300 shrink-0 mt-0.5" />
            <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
              Sur iPhone ou iPad, ajoutez Lisière sur l’écran d’accueil (<strong className="font-medium text-stone-900 dark:text-white">Partager → Sur l’écran d’accueil</strong>) pour recevoir les alertes sur votre téléphone.
            </p>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer"
              className="w-8 h-8 rounded-full text-stone-400 dark:text-slate-500 hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="p-4 bg-[#FAF8F5] dark:bg-[#10131C] border border-stone-200/80 dark:border-white/[0.08] rounded-xl space-y-1.5">
        <p className="text-xs font-semibold text-stone-900 dark:text-slate-100 inline-flex items-center gap-1.5">
          {needsIOSHomeScreen ? (
            <Smartphone className="w-3.5 h-3.5 text-stone-600 dark:text-slate-300" />
          ) : (
            <BellOff className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
          )}
          <span>
            {needsIOSHomeScreen
              ? 'Notifications sur iPhone & iPad'
              : 'Notifications navigateur indisponibles'}
          </span>
        </p>
        <p className="text-xs text-stone-600 dark:text-slate-400 leading-relaxed">
          {needsIOSHomeScreen
            ? 'Sur Safari iOS, les notifications s’activent après avoir ajouté Lisière à votre écran d’accueil (Partager → Sur l’écran d’accueil).'
            : 'Ce navigateur ne prend pas en charge les alertes de notification push locales.'}
        </p>
      </div>
    );
  }

  if (variant === 'compact') {
    if (permission === 'denied') {
      return (
        <div className="p-3.5 rounded-2xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/70 dark:bg-amber-950/20 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <BellOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              {isNative
                ? 'Notifications désactivées dans les réglages de votre téléphone. Réactivez-les dans Paramètres → Applications → Lisière pour recevoir '
                : 'Notifications bloquées dans votre navigateur. Réactivez-les dans les paramètres du site pour recevoir '}
              {context === 'messages'
                ? 'vos nouveaux messages privés.'
                : 'les annonces, bienvenues et correctifs en temps réel.'}
            </p>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer"
              className="w-8 h-8 rounded-full text-amber-800/70 dark:text-amber-300/70 hover:bg-amber-900/10 inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    if (isActive) {
      return (
        <div className="px-4 py-2.5 rounded-2xl border border-stone-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#10131C]/95 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 text-xs text-stone-700 dark:text-slate-200">
            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span className="truncate">
              {context === 'messages'
                ? 'Alertes actives : vous êtes prévenu dès qu’un message privé arrive.'
                : 'Notifications activées pour les annonces, nouveautés et arrivées de membres.'}
            </span>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Masquer ce bandeau"
              className="w-7 h-7 rounded-full text-stone-400 dark:text-slate-500 hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="p-3.5 sm:p-4 rounded-2xl border border-stone-200/85 dark:border-white/[0.08] bg-white/95 dark:bg-[#10131C]/95 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-stone-900/[0.05] dark:bg-white/[0.07] flex items-center justify-center shrink-0 mt-0.5">
            <Bell className="w-4 h-4 text-stone-800 dark:text-slate-200" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-stone-900 dark:text-slate-100">
              {context === 'messages'
                ? 'Recevoir une notification sur votre appareil'
                : 'Recevoir les annonces et bienvenues en direct'}
            </p>
            <p className="text-[11px] text-stone-500 dark:text-slate-400 leading-relaxed mt-0.5">
              {context === 'messages'
                ? 'Soyez prévenu dès qu’un membre vous écrit dans une passerelle.'
                : 'Autorisez les notifications pour être informé des nouveautés, correctifs et nouveaux membres à accueillir.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            disabled={requesting}
            onClick={() => {
              if (permission === 'granted') {
                updatePreferences({
                  enabled: true,
                  messages: true,
                  announcements: true,
                });
              } else {
                void requestPermission();
              }
            }}
            className="min-h-[36px] px-4 py-1.5 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {requesting
                ? 'Autorisation…'
                : permission === 'granted'
                  ? 'Réactiver'
                  : 'Autoriser'}
            </span>
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Plus tard"
              className="w-8 h-8 rounded-full text-stone-400 dark:text-slate-500 hover:bg-stone-900/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 bg-[#FAF8F5] dark:bg-[#10131C] border border-stone-200/80 dark:border-white/[0.08] rounded-2xl space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-stone-500 dark:text-slate-400 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-stone-700 dark:text-slate-300" />
            <span>Notifications &amp; alertes téléphone</span>
          </p>
          <p className="text-xs text-stone-600 dark:text-slate-400 mt-1 leading-relaxed">
            Recevez une alerte lorsque vous recevez un message privé ou lorsqu’une annonce / arrivée est publiée.
          </p>
        </div>

        {permission === 'granted' ? (
          <button
            type="button"
            onClick={() => updatePreferences({ enabled: !prefs.enabled })}
            aria-pressed={prefs.enabled}
            className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
              prefs.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300/80 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
                : 'bg-white dark:bg-white/[0.05] border-stone-300 dark:border-white/[0.12] text-stone-700 dark:text-slate-200'
            }`}
          >
            {prefs.enabled ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Notifications actives</span>
              </>
            ) : (
              <>
                <BellOff className="w-3.5 h-3.5" />
                <span>En pause · Réactiver</span>
              </>
            )}
          </button>
        ) : permission === 'denied' ? (
          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0">
            {isNative ? 'Refusées dans Android' : 'Bloquées dans le navigateur'}
          </span>
        ) : (
          <button
            type="button"
            disabled={requesting}
            onClick={() => void requestPermission()}
            className="min-h-[40px] px-4 py-1.5 rounded-full bg-stone-950 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{requesting ? 'Demande en cours…' : 'Autoriser sur cet appareil'}</span>
          </button>
        )}
      </div>

      {permission === 'denied' && (
        <p className="text-[11px] text-amber-900 dark:text-amber-200/90 leading-relaxed">
          {isNative
            ? 'Ouvrez les paramètres système de votre téléphone (Applications → Lisière → Notifications) pour réautoriser les alertes.'
            : 'Vous avez précédemment refusé les notifications. Ouvrez les autorisations du site dans la barre d’adresse de votre navigateur pour autoriser « Notifications », puis rechargez la page.'}
        </p>
      )}

      {permission === 'granted' && prefs.enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-stone-200/70 dark:border-white/[0.06]">
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.messages}
              onChange={(e) => updatePreferences({ messages: e.target.checked })}
              className="mt-0.5 rounded border-stone-300 text-stone-900 focus:ring-stone-500"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                <MessageSquareHeart className="w-3.5 h-3.5 text-stone-700 dark:text-slate-300" />
                <span>Messages privés</span>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Alerte dès qu’un nouveau message arrive dans vos passerelles.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.07] cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.announcements}
              onChange={(e) => updatePreferences({ announcements: e.target.checked })}
              className="mt-0.5 rounded border-stone-300 text-stone-900 focus:ring-stone-500"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-stone-700 dark:text-slate-300" />
                <span>Annonces, bienvenues &amp; correctifs</span>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-slate-400">
                Alerte lors des nouvelles annonces, bienvenues de membres et correctifs.
              </p>
            </div>
          </label>
        </div>
      )}
    </div>
  );
}
