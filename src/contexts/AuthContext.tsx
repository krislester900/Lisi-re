import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import {
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  clearOAuthRedirectPending,
  getAuthEnvironmentSnapshot,
  logAuthDiagnostic,
  markOAuthRedirectPending,
} from '../lib/authDiagnostics';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserProfiles,
  subscribeToFavoriteAuthors,
  subscribeToPrivateInfo,
  subscribeToPublicProfile,
  syncUserFollowerLinks,
} from '../lib/storyService';
import { FavoriteAuthor, PrivateUserInfo, PublicProfile, StoryThemeId } from '../types/story';

export interface RememberedAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  lastUsedAt: number;
}

const REMEMBERED_ACCOUNTS_KEY = 'lisiere_remembered_accounts_v1';
const MAX_REMEMBERED_ACCOUNTS = 6;

function safeAccountPhotoUrl(rawUrl: string | null | undefined): string {
  const trimmed = (rawUrl || '').trim();
  return /^https?:\/\/[^\s<>"'`]+$/i.test(trimmed) ? trimmed : '';
}

function loadRememberedAccounts(): RememberedAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REMEMBERED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RememberedAccount =>
          Boolean(item) &&
          typeof item.uid === 'string' &&
          item.uid.length > 0 &&
          typeof item.email === 'string' &&
          typeof item.displayName === 'string'
      )
      .slice(0, MAX_REMEMBERED_ACCOUNTS)
      .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  } catch {
    return [];
  }
}

function persistRememberedAccounts(accounts: RememberedAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      REMEMBERED_ACCOUNTS_KEY,
      JSON.stringify(accounts.slice(0, MAX_REMEMBERED_ACCOUNTS))
    );
  } catch {
    // Ignore storage quota restrictions
  }
}

function upsertRememberedAccount(
  existing: RememberedAccount[],
  next: RememberedAccount
): RememberedAccount[] {
  const filtered = existing.filter((item) => item.uid !== next.uid);
  return [next, ...filtered]
    .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0))
    .slice(0, MAX_REMEMBERED_ACCOUNTS);
}

interface AuthContextValue {
  user: User | null;
  profile: PublicProfile | null;
  privateInfo: PrivateUserInfo | null;
  privateInfoLoaded: boolean;
  viewerAge: number | null;
  favoriteThemes: StoryThemeId[];
  favoriteAuthors: FavoriteAuthor[];
  needsAgeOnboarding: boolean;
  dismissAgeOnboarding: () => void;
  authReady: boolean;
  authError: string | null;
  rememberedAccounts: RememberedAccount[];
  switchingAccount: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  addOrSwitchAccount: (targetEmail?: string) => Promise<void>;
  removeRememberedAccount: (uid: string) => void;
  logOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<PrivateUserInfo | null>(null);
  const [privateInfoLoaded, setPrivateInfoLoaded] = useState(false);
  const [favoriteAuthors, setFavoriteAuthors] = useState<FavoriteAuthor[]>([]);
  const [ageOnboardingDismissed, setAgeOnboardingDismissed] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [rememberedAccounts, setRememberedAccounts] = useState<RememberedAccount[]>(() =>
    loadRememberedAccounts()
  );
  const [switchingAccount, setSwitchingAccount] = useState(false);

  useEffect(() => {
    const env = getAuthEnvironmentSnapshot();
    logAuthDiagnostic('init', 'info', 'Initialisation du flux Firebase Auth', {
      runtimeMode: env.runtimeMode,
      platform: env.platform,
      isStandalonePWA: env.isStandalonePWA,
      serviceWorkerControlled: env.serviceWorkerControlled,
      origin: env.origin,
    });
    logAuthDiagnostic(
      'config',
      env.authDomainMatches ? 'ok' : 'warn',
      env.hasOAuthClientIdInConfig
        ? 'oAuthClientId présent dans firebase-applet-config.json (utilisé sur Android natif ; ignoré par initializeApp côté Web SDK)'
        : 'oAuthClientId absent de firebase-applet-config.json',
      {
        authDomain: env.authDomain,
        sdkAuthDomain: env.sdkAuthDomain,
        authDomainMatches: env.authDomainMatches,
        hasOAuthClientIdInConfig: env.hasOAuthClientIdInConfig,
        webSdkConsumesOAuthClientIdDirectly: env.webSdkConsumesOAuthClientIdDirectly,
      }
    );

    if (!env.isNative) {
      void getRedirectResult(auth)
        .then((result) => {
          if (result?.user) {
            clearOAuthRedirectPending();
            logAuthDiagnostic(
              'redirect-check',
              'ok',
              'Retour de redirection OAuth réussi (getRedirectResult)',
              {
                uid: result.user.uid,
                providerId: result.providerId ?? 'google.com',
                emailVerified: result.user.emailVerified,
              }
            );
          } else if (env.redirectPending) {
            clearOAuthRedirectPending();
            logAuthDiagnostic(
              'redirect-check',
              'warn',
              'Une redirection OAuth était en attente mais getRedirectResult a renvoyé null (sessionStorage/tiers bloqué ou redirection annulée).',
              {
                runtimeMode: env.runtimeMode,
                isStandalonePWA: env.isStandalonePWA,
                redirectInitiatedAt: env.redirectInitiatedAt,
              }
            );
          } else {
            logAuthDiagnostic('redirect-check', 'info', 'Aucune redirection OAuth en attente au démarrage.', {
              runtimeMode: env.runtimeMode,
            });
          }
        })
        .catch((err) => {
          clearOAuthRedirectPending();
          const msg = err instanceof Error ? err.message : String(err);
          logAuthDiagnostic('redirect-check', 'error', `Échec getRedirectResult : ${msg}`, {
            runtimeMode: env.runtimeMode,
            isStandalonePWA: env.isStandalonePWA,
          });
        });
    }

    let isDisposed = false;
    let authRunSeq = 0;
    let unsubProfile: (() => void) | null = null;
    let unsubPrivate: (() => void) | null = null;
    let unsubFavoriteAuthors: (() => void) | null = null;

    const cleanupUserSubs = () => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubPrivate) {
        unsubPrivate();
        unsubPrivate = null;
      }
      if (unsubFavoriteAuthors) {
        unsubFavoriteAuthors();
        unsubFavoriteAuthors = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      const runId = ++authRunSeq;
      cleanupUserSubs();

      logAuthDiagnostic(
        'auth-state',
        currentUser ? 'ok' : 'info',
        currentUser ? 'Session Firebase active détectée' : 'Aucun utilisateur Firebase connecté',
        {
          uid: currentUser?.uid ?? null,
          emailVerified: currentUser?.emailVerified ?? null,
        }
      );

      if (!currentUser) {
        if (isDisposed || runId !== authRunSeq) return;
        setUser(null);
        setProfile(null);
        setPrivateInfo(null);
        setPrivateInfoLoaded(true);
        setFavoriteAuthors([]);
        setAgeOnboardingDismissed(false);
        setAuthReady(true);
        return;
      }

      setPrivateInfo(null);
      setPrivateInfoLoaded(false);
      setFavoriteAuthors([]);

      setRememberedAccounts((prev) => {
        const next = upsertRememberedAccount(prev, {
          uid: currentUser.uid,
          email: currentUser.email || '',
          displayName:
            currentUser.displayName || currentUser.email?.split('@')[0] || 'Auteur',
          photoURL: safeAccountPhotoUrl(currentUser.photoURL),
          lastUsedAt: Date.now(),
        });
        persistRememberedAccounts(next);
        return next;
      });

      try {
        const skipped = sessionStorage.getItem(`lisiere_age_skip_${currentUser.uid}`) === '1';
        setAgeOnboardingDismissed(skipped);
      } catch {
        setAgeOnboardingDismissed(false);
      }

      try {
        await ensureUserProfiles(currentUser);
      } catch (err) {
        console.error('Erreur initialisation profil:', err);
      }

      if (isDisposed || runId !== authRunSeq) return;

      setUser(currentUser);

      unsubProfile = subscribeToPublicProfile(currentUser.uid, (loadedProfile) => {
        setProfile(loadedProfile);
        if (loadedProfile) {
          setRememberedAccounts((prev) => {
            const existing = prev.find((item) => item.uid === currentUser.uid);
            const nextDisplayName =
              loadedProfile.displayName ||
              existing?.displayName ||
              currentUser.displayName ||
              'Auteur';
            const nextPhotoUrl =
              safeAccountPhotoUrl(loadedProfile.avatarUrl) ||
              existing?.photoURL ||
              safeAccountPhotoUrl(currentUser.photoURL);
            if (
              existing &&
              existing.displayName === nextDisplayName &&
              existing.photoURL === nextPhotoUrl
            ) {
              return prev;
            }
            const next = upsertRememberedAccount(prev, {
              uid: currentUser.uid,
              email: currentUser.email || existing?.email || '',
              displayName: nextDisplayName,
              photoURL: nextPhotoUrl,
              lastUsedAt: existing?.lastUsedAt ?? Date.now(),
            });
            persistRememberedAccounts(next);
            return next;
          });
        }
      });
      unsubPrivate = subscribeToPrivateInfo(currentUser.uid, (loadedPrivate) => {
        setPrivateInfo(loadedPrivate);
        setPrivateInfoLoaded(true);
      });
      let followerSyncedForSession = false;
      unsubFavoriteAuthors = subscribeToFavoriteAuthors(currentUser.uid, (authors) => {
        setFavoriteAuthors(authors);
        if (!followerSyncedForSession && currentUser.emailVerified && authors.length > 0) {
          followerSyncedForSession = true;
          void syncUserFollowerLinks(currentUser.uid, authors);
        }
      });

      setAuthReady(true);
    });

    return () => {
      isDisposed = true;
      cleanupUserSubs();
      unsubAuth();
    };
  }, []);

  const formatGoogleAuthError = (
    err: unknown,
    env: ReturnType<typeof getAuthEnvironmentSnapshot>
  ): string => {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const lower = rawMessage.toLowerCase();

    if (
      lower.includes('popup-closed-by-user') ||
      lower.includes('cancel') ||
      lower.includes('dismiss')
    ) {
      return 'La fenêtre de connexion a été fermée avant la fin.';
    }
    if (lower.includes('popup-blocked')) {
      return 'La fenêtre de connexion a été bloquée par le navigateur. Autorisez les popups ou utilisez la redirection OAuth dans le diagnostic.';
    }
    if (lower.includes('unauthorized-domain')) {
      return 'Ce domaine n’est pas autorisé dans Firebase Authentication (Domaines autorisés).';
    }
    if (
      Capacitor.isNativePlatform() &&
      (lower.includes('developer_error') ||
        lower.includes('10:') ||
        lower.includes('12500') ||
        lower.includes('default_web_client_id') ||
        lower.includes('no credentials available'))
    ) {
      return `Erreur Google Android (${rawMessage}) : l’empreinte SHA-1 de signature de cet APK ne correspond pas encore à celle enregistrée pour ${env.androidPackageName} dans Firebase Console, ou le APK provient d’un ancien cache de signature. Vérifiez le fichier apk-fingerprints.txt du build GitHub.`;
    }
    if (rawMessage) {
      return `Connexion Google impossible (${rawMessage}).`;
    }
    return 'Impossible de finaliser la connexion Google pour le moment.';
  };

  const signInWithGoogleRedirect = async (customProvider?: GoogleAuthProvider) => {
    setAuthError(null);
    const env = getAuthEnvironmentSnapshot();
    logAuthDiagnostic('signin-redirect', 'info', 'Démarrage de signInWithRedirect (OAuth Google)', {
      runtimeMode: env.runtimeMode,
      isStandalonePWA: env.isStandalonePWA,
      authDomain: env.authDomain,
    });
    try {
      markOAuthRedirectPending();
      await signInWithRedirect(auth, customProvider ?? googleProvider);
    } catch (err) {
      clearOAuthRedirectPending();
      const rawMessage = err instanceof Error ? err.message : String(err);
      logAuthDiagnostic('signin-error', 'error', `Échec signInWithRedirect : ${rawMessage}`, {
        runtimeMode: env.runtimeMode,
      });
      setAuthError(`Connexion par redirection impossible (${rawMessage}).`);
    }
  };

  const runGoogleSignInFlow = async (options?: {
    forceAccountPicker?: boolean;
    targetEmail?: string;
  }) => {
    setAuthError(null);
    const env = getAuthEnvironmentSnapshot();
    const forceAccountPicker = Boolean(options?.forceAccountPicker);
    const cleanTargetEmail = options?.targetEmail?.trim() || '';

    logAuthDiagnostic('signin-start', 'info', 'Tentative de connexion Google lancée', {
      runtimeMode: env.runtimeMode,
      isNative: env.isNative,
      isStandalonePWA: env.isStandalonePWA,
      isInIframe: env.isInIframe,
      forceAccountPicker,
      hasTargetEmail: Boolean(cleanTargetEmail),
    });

    const provider = forceAccountPicker ? new GoogleAuthProvider() : googleProvider;
    if (forceAccountPicker) {
      const customParams: Record<string, string> = { prompt: 'select_account' };
      if (cleanTargetEmail) {
        customParams.login_hint = cleanTargetEmail;
      }
      provider.setCustomParameters(customParams);
    }

    try {
      if (Capacitor.isNativePlatform()) {
        if (forceAccountPicker) {
          try {
            await FirebaseAuthentication.signOut();
          } catch {
            // Ignore native pre-signOut error so account chooser can proceed
          }
        }
        logAuthDiagnostic('signin-native', 'info', 'Appel natif FirebaseAuthentication.signInWithGoogle', {
          packageName: env.androidPackageName,
          expectedSha1: env.expectedAndroidSha1,
        });
        let nativeResult;
        try {
          nativeResult = await FirebaseAuthentication.signInWithGoogle({
            useCredentialManager: !forceAccountPicker,
            scopes: [],
          });
        } catch (cmErr) {
          const cmMessage = cmErr instanceof Error ? cmErr.message : String(cmErr);
          const isCanceled =
            cmMessage.toLowerCase().includes('cancel') ||
            cmMessage.toLowerCase().includes('dismiss');
          if (isCanceled) {
            throw cmErr;
          }
          logAuthDiagnostic(
            'signin-native',
            'warn',
            `Credential Manager indisponible (${cmMessage}), repli sur GoogleSignInClient`
          );
          nativeResult = await FirebaseAuthentication.signInWithGoogle({
            useCredentialManager: false,
            scopes: [],
          });
        }

        const idToken = nativeResult.credential?.idToken;
        if (!idToken) {
          throw new Error('Aucun jeton Google (idToken) renvoyé par Android.');
        }
        const credential = GoogleAuthProvider.credential(idToken);
        await signInWithCredential(auth, credential);
        logAuthDiagnostic('signin-success', 'ok', 'Connexion Google native Android finalisée');
        return;
      }

      logAuthDiagnostic('signin-popup', 'info', 'Appel signInWithPopup(auth, provider)', {
        authDomain: env.authDomain,
        isStandalonePWA: env.isStandalonePWA,
        forceAccountPicker,
      });
      const result = await signInWithPopup(auth, provider);
      logAuthDiagnostic('signin-success', 'ok', 'Connexion Google via popup réussie', {
        uid: result.user.uid,
        emailVerified: result.user.emailVerified,
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const lower = rawMessage.toLowerCase();

      const canFallbackToRedirect =
        !Capacitor.isNativePlatform() &&
        !env.isInIframe &&
        (env.isStandalonePWA || /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent));

      if (
        canFallbackToRedirect &&
        (lower.includes('popup-blocked') ||
          lower.includes('operation-not-supported-in-this-environment'))
      ) {
        logAuthDiagnostic(
          'signin-popup',
          'warn',
          `Popup bloquée sur appareil mobile/PWA (${rawMessage}), bascule vers signInWithRedirect`
        );
        await signInWithGoogleRedirect(provider);
        return;
      }

      logAuthDiagnostic('signin-error', 'error', `Erreur connexion Google : ${rawMessage}`, {
        runtimeMode: env.runtimeMode,
        isStandalonePWA: env.isStandalonePWA,
      });

      setAuthError(formatGoogleAuthError(err, env));
    }
  };

  const signInWithGoogle = async () => {
    await runGoogleSignInFlow();
  };

  const addOrSwitchAccount = async (targetEmail?: string) => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    try {
      await runGoogleSignInFlow({
        forceAccountPicker: true,
        targetEmail,
      });
    } finally {
      setSwitchingAccount(false);
    }
  };

  const removeRememberedAccount = (uid: string) => {
    setRememberedAccounts((prev) => {
      const next = prev.filter((item) => item.uid !== uid);
      persistRememberedAccounts(next);
      return next;
    });
  };

  const logOut = async () => {
    setAuthError(null);
    clearOAuthRedirectPending();
    logAuthDiagnostic('signout', 'info', 'Déconnexion utilisateur');
    if (Capacitor.isNativePlatform()) {
      try {
        await FirebaseAuthentication.signOut();
      } catch {
        // Ignore native signOut failure and still clear web session
      }
    }
    await signOut(auth);
  };

  const clearAuthError = () => setAuthError(null);

  const dismissAgeOnboarding = () => {
    setAgeOnboardingDismissed(true);
    if (user) {
      try {
        sessionStorage.setItem(`lisiere_age_skip_${user.uid}`, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
  };

  const viewerAge =
    typeof privateInfo?.declaredAge === 'number' && Number.isFinite(privateInfo.declaredAge)
      ? privateInfo.declaredAge
      : null;

  const favoriteThemes = useMemo<StoryThemeId[]>(
    () => (Array.isArray(privateInfo?.favoriteThemes) ? privateInfo.favoriteThemes : []),
    [privateInfo?.favoriteThemes]
  );

  const needsAgeOnboarding = Boolean(
    user && privateInfoLoaded && viewerAge === null && !ageOnboardingDismissed
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        privateInfo,
        privateInfoLoaded,
        viewerAge,
        favoriteThemes,
        favoriteAuthors,
        needsAgeOnboarding,
        dismissAgeOnboarding,
        authReady,
        authError,
        rememberedAccounts,
        switchingAccount,
        signInWithGoogle,
        signInWithGoogleRedirect: () => signInWithGoogleRedirect(),
        addOrSwitchAccount,
        removeRememberedAccount,
        logOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans un AuthProvider');
  }
  return ctx;
}
