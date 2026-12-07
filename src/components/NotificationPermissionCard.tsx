import React from 'react';
import { Bell, BellOff, Check, MessageSquareHeart, Sparkles, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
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
  const {
    supported,
    permission,
    prefs,
    isActive,
    requesting,
    requestPermission,
    updatePreferences,
  } = useLisiereNotifications(user?.uid);

  if (!supported) {
    if (variant === 'compact') return null;
    return (
      <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-1.5">
        <p className="text-xs font-semibold text-stone-800 dark:text-stone-200 inline-flex items-center gap-1.5">
          <BellOff className="w-3.5 h-3.5 text-stone-500" />
          <span>Notifications navigateur indisponibles</span>
        </p>
        <p className="text-xs text-stone-500 dark:text-slate-400">
          Ce navigateur ne prend pas en charge les alertes de notification push locales.
        </p>
      </div>
    );
  }

  if (variant === 'compact') {
    if (permission === 'denied') {
      return (
        <div className="p-3.5 rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <BellOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              Notifications bloquées dans votre navigateur. Réactivez-les dans les paramètres du site pour recevoir{' '}
              {context === 'messages'
                ? 'vos nouveaux messages privés.'
                : 'les annonces et correctifs en temps réel.'}
            </p>
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer"
              className="w-7 h-7 rounded-full text-amber-800/70 dark:text-amber-300/70 hover:bg-amber-900/10 inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    if (isActive) {
      return (
        <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 text-xs text-emerald-900 dark:text-emerald-200">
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
              className="w-7 h-7 rounded-full text-emerald-800/70 dark:text-emerald-300/70 hover:bg-emerald-900/10 inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="p-3.5 rounded-xl border border-[#CBD6E6] dark:border-sky-800/60 bg-[#F3F6FA]/85 dark:bg-sky-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Bell className="w-4 h-4 text-[#1B365D] dark:text-sky-300 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-stone-900 dark:text-slate-100">
              {context === 'messages'
                ? 'Recevoir une notification à chaque nouveau message'
                : 'Recevoir les annonces et bienvenues en direct'}
            </p>
            <p className="text-[11px] text-stone-600 dark:text-slate-400 leading-relaxed mt-0.5">
              {context === 'messages'
                ? 'Soyez prévenu dès qu’un membre vous écrit dans une passerelle, même lorsque Lisière est en arrière-plan.'
                : 'Autorisez les notifications pour être informé des nouveautés, correctifs et nouveaux membres à accueillir.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            className="min-h-[34px] px-3.5 py-1.5 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs font-medium hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>
              {requesting
                ? 'Autorisation…'
                : permission === 'granted'
                  ? 'Réactiver'
                  : 'Autoriser les notifications'}
            </span>
          </button>

          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Plus tard"
              className="w-7 h-7 rounded-full text-stone-500 dark:text-slate-400 hover:bg-stone-900/10 dark:hover:bg-white/10 inline-flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
            <span>Notifications &amp; alertes</span>
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-1 leading-relaxed">
            Recevez une alerte lorsque vous recevez un message privé ou lorsqu’une annonce / un correctif est publié.
          </p>
        </div>

        {permission === 'granted' ? (
          <button
            type="button"
            onClick={() => updatePreferences({ enabled: !prefs.enabled })}
            aria-pressed={prefs.enabled}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors ${
              prefs.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-white dark:bg-stone-800 border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200'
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
          <span className="px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-medium text-amber-900 dark:text-amber-200 whitespace-nowrap shrink-0">
            Bloquées dans le navigateur
          </span>
        ) : (
          <button
            type="button"
            disabled={requesting}
            onClick={() => void requestPermission()}
            className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1B365D] dark:bg-sky-700 text-white text-xs font-medium hover:bg-[#132744] dark:hover:bg-sky-600 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{requesting ? 'Demande en cours…' : 'Autoriser les notifications'}</span>
          </button>
        )}
      </div>

      {permission === 'denied' && (
        <p className="text-[11px] text-amber-900 dark:text-amber-200/90 leading-relaxed">
          Vous avez précédemment refusé les notifications. Ouvrez les autorisations du site dans la barre d’adresse de votre navigateur pour autoriser « Notifications », puis rechargez la page.
        </p>
      )}

      {permission === 'granted' && prefs.enabled && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-stone-200/80 dark:border-stone-800">
          <label className="flex items-start gap-2.5 p-2.5 rounded-md bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.messages}
              onChange={(e) => updatePreferences({ messages: e.target.checked })}
              className="mt-0.5 rounded border-stone-300 text-[#1B365D] focus:ring-[#1B365D]"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-900 dark:text-stone-100 inline-flex items-center gap-1.5">
                <MessageSquareHeart className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
                <span>Messages privés</span>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Alerte dès qu’un nouveau message arrive dans vos passerelles.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-2.5 rounded-md bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.announcements}
              onChange={(e) => updatePreferences({ announcements: e.target.checked })}
              className="mt-0.5 rounded border-stone-300 text-[#1B365D] focus:ring-[#1B365D]"
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-900 dark:text-stone-100 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#1B365D] dark:text-sky-300" />
                <span>Annonces, bienvenues &amp; correctifs</span>
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Alerte lors des nouvelles annonces, bienvenues de membres et correctifs.
              </p>
            </div>
          </label>
        </div>
      )}
    </div>
  );
}
