import React, { useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  LogIn,
  LogOut,
  UserPlus,
  X,
} from 'lucide-react';
import { RememberedAccount, useAuth } from '../contexts/AuthContext';
import { sanitizeMediaUrl } from '../lib/urlSecurity';

interface AccountSwitcherSectionProps {
  variant: 'full' | 'inline' | 'sidebar';
  compact?: boolean;
  onActionComplete?: () => void;
}

function AccountAvatar({
  photoUrl,
  displayName,
  sizeClass = 'w-8 h-8',
  textSizeClass = 'text-xs',
}: {
  photoUrl?: string | null;
  displayName: string;
  sizeClass?: string;
  textSizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeUrl = sanitizeMediaUrl(photoUrl);

  if (safeUrl && !failed) {
    return (
      <img
        src={safeUrl}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full bg-stone-900/10 dark:bg-white/10 text-stone-800 dark:text-slate-100 font-display ${textSizeClass} flex items-center justify-center shrink-0 border border-stone-200/80 dark:border-white/10`}
    >
      {(displayName || 'A').slice(0, 1).toUpperCase()}
    </span>
  );
}

export function AccountSwitcherSection({
  variant,
  compact = false,
  onActionComplete,
}: AccountSwitcherSectionProps) {
  const {
    user,
    profile,
    rememberedAccounts,
    switchingAccount,
    signInWithGoogle,
    addOrSwitchAccount,
    removeRememberedAccount,
    logOut,
  } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const activeDisplayName =
    profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Auteur';
  const activeAvatarUrl = profile?.avatarUrl || user?.photoURL || '';

  const otherAccounts: RememberedAccount[] = rememberedAccounts.filter(
    (acc) => acc.uid !== user?.uid
  );

  const handleSwitchTo = async (email?: string) => {
    await addOrSwitchAccount(email);
    setDrawerOpen(false);
    onActionComplete?.();
  };

  const handleLogOut = async () => {
    await logOut();
    setDrawerOpen(false);
    onActionComplete?.();
  };

  if (variant === 'sidebar') {
    if (!user) {
      if (compact) {
        return (
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => {
              void signInWithGoogle();
              onActionComplete?.();
            }}
            title="Se connecter avec Google"
            aria-label="Se connecter avec Google"
            className="w-full min-h-[36px] inline-flex items-center justify-center rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 hover:border-stone-400 dark:hover:border-white/20 transition-colors"
          >
            <LogIn className="w-4 h-4" />
          </button>
        );
      }

      return (
        <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.04] p-2 space-y-1.5">
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => {
              void signInWithGoogle();
              onActionComplete?.();
            }}
            className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg bg-stone-900 dark:bg-white text-white dark:text-stone-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" />
            <span>Se connecter</span>
          </button>

          {otherAccounts.length > 0 && (
            <div className="pt-1 border-t border-stone-200/60 dark:border-white/[0.06] space-y-1">
              {otherAccounts.slice(0, 3).map((acc) => (
                <button
                  key={acc.uid}
                  type="button"
                  disabled={switchingAccount}
                  onClick={() => void handleSwitchTo(acc.email)}
                  className="w-full px-1.5 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-white/[0.06] flex items-center gap-2 text-left transition-colors"
                >
                  <AccountAvatar
                    photoUrl={acc.photoURL}
                    displayName={acc.displayName}
                    sizeClass="w-5 h-5"
                    textSizeClass="text-[10px]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-stone-700 dark:text-slate-300">
                    {acc.displayName}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (compact) {
      return (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleSwitchTo()}
            title="Ajouter ou changer de compte"
            aria-label="Ajouter ou changer de compte"
            className="w-full min-h-[36px] inline-flex items-center justify-center rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 hover:border-stone-400 dark:hover:border-white/20 transition-colors disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleLogOut()}
            title="Se déconnecter"
            aria-label="Se déconnecter"
            className="w-full min-h-[36px] inline-flex items-center justify-center rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.04] text-stone-700 dark:text-slate-200 hover:border-red-300 hover:text-red-700 dark:hover:border-red-500/40 dark:hover:text-red-300 transition-colors disabled:opacity-50"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-stone-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.04] p-2 space-y-2">
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          aria-expanded={drawerOpen}
          className="w-full flex items-center justify-between gap-2 text-left rounded-lg px-1 py-0.5 hover:bg-stone-900/[0.03] dark:hover:bg-white/[0.04] transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AccountAvatar
              photoUrl={activeAvatarUrl}
              displayName={activeDisplayName}
              sizeClass="w-7 h-7"
              textSizeClass="text-xs"
            />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-stone-900 dark:text-slate-100 truncate">
                {activeDisplayName}
              </span>
              {user.email && (
                <span className="block text-[10px] text-stone-500 dark:text-slate-400 truncate">
                  {user.email}
                </span>
              )}
            </span>
          </span>
          {otherAccounts.length > 0 &&
            (drawerOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            ))}
        </button>

        {drawerOpen && otherAccounts.length > 0 && (
          <div className="pt-1.5 border-t border-stone-200/60 dark:border-white/[0.06] space-y-1">
            <p className="px-1 text-[10px] uppercase tracking-wider text-stone-400 dark:text-slate-500">
              Autres comptes sur cet appareil
            </p>
            {otherAccounts.map((acc) => (
              <div key={acc.uid} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={switchingAccount}
                  onClick={() => void handleSwitchTo(acc.email)}
                  className="flex-1 min-w-0 px-1.5 py-1 rounded-lg hover:bg-stone-100 dark:hover:bg-white/[0.06] flex items-center gap-2 text-left transition-colors disabled:opacity-50"
                >
                  <AccountAvatar
                    photoUrl={acc.photoURL}
                    displayName={acc.displayName}
                    sizeClass="w-5 h-5"
                    textSizeClass="text-[10px]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-medium text-stone-800 dark:text-slate-200 truncate">
                      {acc.displayName}
                    </span>
                    {acc.email && (
                      <span className="block text-[10px] text-stone-500 dark:text-slate-400 truncate">
                        {acc.email}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removeRememberedAccount(acc.uid)}
                  aria-label={`Oublier ${acc.displayName}`}
                  title="Retirer de cet appareil"
                  className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 rounded"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleSwitchTo()}
            className="min-h-[32px] px-2 py-1 rounded-lg border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-stone-900/70 text-[11px] font-medium text-stone-700 dark:text-slate-200 hover:border-stone-400 dark:hover:border-white/25 inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            <UserPlus className="w-3 h-3 shrink-0" />
            <span>{switchingAccount ? '…' : '+ Compte'}</span>
          </button>
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleLogOut()}
            className="min-h-[32px] px-2 py-1 rounded-lg border border-stone-200/80 dark:border-white/[0.08] bg-white dark:bg-stone-900/70 text-[11px] font-medium text-stone-700 dark:text-slate-200 hover:border-red-300 hover:text-red-700 dark:hover:border-red-500/40 dark:hover:text-red-300 inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50 transition-colors"
          >
            <LogOut className="w-3 h-3 shrink-0" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    );
  }

  if (!user) return null;

  if (variant === 'inline') {
    return (
      <div className="pt-4 border-t border-stone-200/70 dark:border-stone-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-stone-500 dark:text-stone-400 min-w-0 truncate">
            Session active :{' '}
            <span className="font-medium text-stone-700 dark:text-stone-200">
              {user.email || activeDisplayName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {otherAccounts.length > 0 && (
              <button
                type="button"
                onClick={() => setDrawerOpen((prev) => !prev)}
                aria-expanded={drawerOpen}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-stone-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Changer de compte ({otherAccounts.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={switchingAccount}
              onClick={() => void handleSwitchTo()}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-800 dark:text-stone-200 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-[#1B365D] dark:hover:border-sky-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{switchingAccount ? 'Ouverture…' : 'Ajouter un compte'}</span>
            </button>

            <button
              type="button"
              disabled={switchingAccount}
              onClick={() => void handleLogOut()}
              className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-red-300 hover:text-red-700 dark:hover:text-red-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>

        {drawerOpen && otherAccounts.length > 0 && (
          <div className="p-3 rounded-lg border border-stone-200/80 dark:border-stone-800 bg-[#FBF9F5] dark:bg-stone-900/70 space-y-2">
            <p className="text-[11px] uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Basculer vers un autre compte mémorisé
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {otherAccounts.map((acc) => (
                <div
                  key={acc.uid}
                  className="flex items-center justify-between gap-2 p-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AccountAvatar
                      photoUrl={acc.photoURL}
                      displayName={acc.displayName}
                      sizeClass="w-7 h-7"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                        {acc.displayName}
                      </p>
                      {acc.email && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {acc.email}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={switchingAccount}
                      onClick={() => void handleSwitchTo(acc.email)}
                      className="min-h-[30px] px-2.5 py-1 text-[11px] font-medium rounded bg-stone-900 dark:bg-white text-white dark:text-stone-950 hover:opacity-90 whitespace-nowrap disabled:opacity-50"
                    >
                      Basculer
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRememberedAccount(acc.uid)}
                      aria-label={`Oublier ${acc.displayName}`}
                      title="Retirer de cet appareil"
                      className="min-h-[30px] min-w-[30px] inline-flex items-center justify-center rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // variant === 'full' (ProfileSettingsPanel)
  return (
    <div className="p-4 bg-[#FBF9F5] dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-md space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AccountAvatar
            photoUrl={activeAvatarUrl}
            displayName={activeDisplayName}
            sizeClass="w-10 h-10"
            textSizeClass="text-sm"
          />
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-widest text-stone-500 dark:text-stone-400">
              Compte actif &amp; multi-comptes
            </p>
            <p className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
              {activeDisplayName}
              {user.email ? (
                <span className="font-normal text-stone-500 dark:text-stone-400">
                  {' '}
                  · {user.email}
                </span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleSwitchTo()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-medium text-stone-800 dark:text-stone-100 hover:border-[#1B365D] dark:hover:border-sky-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>
              {switchingAccount ? 'Ouverture…' : 'Ajouter un deuxième compte'}
            </span>
          </button>

          <button
            type="button"
            disabled={switchingAccount}
            onClick={() => void handleLogOut()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-medium text-stone-700 dark:text-stone-200 hover:border-red-300 hover:text-red-700 dark:hover:text-red-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </div>

      {otherAccounts.length > 0 && (
        <div className="pt-3 border-t border-stone-200/80 dark:border-stone-800 space-y-2">
          <p className="text-xs font-medium text-stone-600 dark:text-stone-300">
            Basculer rapidement vers un autre compte mémorisé sur cet appareil
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {otherAccounts.map((acc) => (
              <div
                key={acc.uid}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AccountAvatar
                    photoUrl={acc.photoURL}
                    displayName={acc.displayName}
                    sizeClass="w-8 h-8"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-stone-900 dark:text-stone-100 truncate">
                      {acc.displayName}
                    </p>
                    {acc.email && (
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                        {acc.email}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={switchingAccount}
                    onClick={() => void handleSwitchTo(acc.email)}
                    className="min-h-[32px] px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 bg-[#FBF9F5] dark:bg-stone-900 text-xs font-medium text-stone-800 dark:text-stone-100 hover:border-[#1B365D] dark:hover:border-sky-400 inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>Basculer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeRememberedAccount(acc.uid)}
                    aria-label={`Oublier ${acc.displayName}`}
                    title="Retirer de cet appareil"
                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
