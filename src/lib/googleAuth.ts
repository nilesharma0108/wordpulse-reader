import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
} from 'firebase/auth';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const SCOPES = [DRIVE_APPDATA_SCOPE];

export type AuthProviderKind = 'capacitor' | 'gis' | 'firebase';

export interface GoogleAccountInfo {
  email: string;
  name?: string | null;
  provider: AuthProviderKind;
}

// Strict in-memory OAuth token storage — NEVER persisted to localStorage or sessionStorage.
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt: number | null = null;
let cachedAccount: GoogleAccountInfo | null = null;
let capacitorInitialized = false;
let isSigningIn = false;

interface FirebaseAppletConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId?: string;
}

// Optional Firebase web config provisioned in AI Studio preview environments.
// Using import.meta.glob guarantees builds succeed cleanly in external repos where this file is absent.
const firebaseConfigModules = import.meta.glob<FirebaseAppletConfig>(
  '../../firebase-applet-config.json',
  { eager: true, import: 'default' },
);

function getFirebaseAppletConfig(): FirebaseAppletConfig | null {
  const values = Object.values(firebaseConfigModules);
  const cfg = values[0];
  if (cfg && typeof cfg.apiKey === 'string' && typeof cfg.authDomain === 'string') {
    return cfg;
  }
  return null;
}

function getWebClientId(): string {
  return (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID ?? '').trim();
}

let cachedFirebaseAuth: Auth | null = null;

function getOrInitFirebaseAuth(): Auth | null {
  if (cachedFirebaseAuth) return cachedFirebaseAuth;
  const cfg = getFirebaseAppletConfig();
  if (!cfg) return null;
  const app: FirebaseApp = getApps()[0] ?? initializeApp(cfg);
  cachedFirebaseAuth = getAuth(app);
  return cachedFirebaseAuth;
}

export function getActiveAuthProvider(): AuthProviderKind | null {
  if (Capacitor.isNativePlatform()) {
    return getWebClientId() ? 'capacitor' : null;
  }
  if (getWebClientId()) {
    return 'gis';
  }
  if (getFirebaseAppletConfig()) {
    return 'firebase';
  }
  return null;
}

export function isGoogleAuthConfigured(): boolean {
  return getActiveAuthProvider() !== null;
}

export function getCachedGoogleAccount(): GoogleAccountInfo | null {
  return cachedAccount;
}

export function getInMemoryAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (cachedTokenExpiresAt && Date.now() >= cachedTokenExpiresAt - 30_000) {
    return null;
  }
  return cachedAccessToken;
}

export function clearInMemoryAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = null;
}

/**
 * Subscribes to Firebase auth state when running in the Firebase web auth path
 * so in-memory tokens are cleared automatically on sign-out.
 */
export function initGoogleAuthListener(
  onAccountChanged: (account: GoogleAccountInfo | null) => void,
): () => void {
  if (Capacitor.isNativePlatform() || getWebClientId()) {
    onAccountChanged(cachedAccount);
    return () => {};
  }

  const auth = getOrInitFirebaseAuth();
  if (!auth) {
    onAccountChanged(null);
    return () => {};
  }

  return onAuthStateChanged(auth, (user) => {
    if (user && user.email) {
      if (cachedAccessToken) {
        cachedAccount = {
          email: user.email,
          name: user.displayName,
          provider: 'firebase',
        };
        onAccountChanged(cachedAccount);
      } else if (!isSigningIn) {
        // User has a Firebase session but Drive OAuth access token is not in memory yet
        cachedAccount = null;
        onAccountChanged(null);
      }
    } else {
      clearInMemoryAccessToken();
      cachedAccount = null;
      onAccountChanged(null);
    }
  });
}

// --- Google Identity Services (Web) dynamic loader ---
interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke?: (accessToken: string, done?: () => void) => void;
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In requires a browser environment.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisScriptPromise = null;
          reject(new Error('Could not load Google Identity Services. Check your internet connection.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Could not load Google Identity Services. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

async function fetchGoogleUserEmail(accessToken: string): Promise<{ email: string; name?: string | null }> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return { email: 'Google Account' };
    }
    const data = (await res.json()) as { email?: string; name?: string };
    return {
      email: data.email || 'Google Account',
      name: data.name ?? null,
    };
  } catch {
    return { email: 'Google Account' };
  }
}

async function signInWithCapacitorNative(): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  const webClientId = getWebClientId();
  if (!webClientId) {
    throw new Error(
      'Missing VITE_GOOGLE_WEB_CLIENT_ID. Add your Google OAuth Web Client ID in .env before building Android.',
    );
  }

  if (!capacitorInitialized) {
    await SocialLogin.initialize({
      google: {
        webClientId,
        mode: 'online',
      },
    });
    capacitorInitialized = true;
  }

  const response = await SocialLogin.login({
    provider: 'google',
    options: {
      scopes: ['email', 'profile', DRIVE_APPDATA_SCOPE],
      forceRefreshToken: true,
    },
  });

  if (response.result.responseType !== 'online') {
    throw new Error('Native Google Sign-In returned an offline auth code instead of an online access token.');
  }

  const token = response.result.accessToken?.token;
  if (!token) {
    throw new Error(
      'Google Sign-In did not return a Drive access token. Verify your Android OAuth client SHA-1 and Drive API setup.',
    );
  }

  cachedAccessToken = token;
  cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;

  let email = response.result.profile?.email ?? null;
  let name = response.result.profile?.name ?? null;
  if (!email) {
    const info = await fetchGoogleUserEmail(token);
    email = info.email;
    name = name ?? info.name ?? null;
  }

  const account: GoogleAccountInfo = {
    email,
    name,
    provider: 'capacitor',
  };
  cachedAccount = account;
  return { account, accessToken: token };
}

async function signInWithWebGis(): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  const webClientId = getWebClientId();
  if (!webClientId) {
    throw new Error('Missing VITE_GOOGLE_WEB_CLIENT_ID.');
  }

  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  const tokenRes = await new Promise<GisTokenResponse>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: webClientId,
      scope: `openid email profile ${DRIVE_APPDATA_SCOPE}`,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || `Google Sign-In failed (${resp.error}).`));
          return;
        }
        resolve(resp);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Sign-in was cancelled.'));
          return;
        }
        reject(new Error(err.message || 'Google Sign-In popup could not be opened.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });

  if (!tokenRes.access_token) {
    throw new Error('Google did not return an access token.');
  }

  const expiresInMs = (tokenRes.expires_in ?? 3500) * 1000;
  cachedAccessToken = tokenRes.access_token;
  cachedTokenExpiresAt = Date.now() + expiresInMs;

  const info = await fetchGoogleUserEmail(tokenRes.access_token);
  const account: GoogleAccountInfo = {
    email: info.email,
    name: info.name,
    provider: 'gis',
  };
  cachedAccount = account;
  return { account, accessToken: tokenRes.access_token };
}

async function signInWithFirebasePopup(): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  const auth = getOrInitFirebaseAuth();
  if (!auth) {
    throw new Error(
      'Google Sign-In is not configured yet. Set VITE_GOOGLE_WEB_CLIENT_ID in your .env file (see README.md).',
    );
  }

  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive access token from sign-in.');
    }

    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + 50 * 60 * 1000;

    const account: GoogleAccountInfo = {
      email: result.user.email || 'Google Account',
      name: result.user.displayName,
      provider: 'firebase',
    };
    cachedAccount = account;
    return { account, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
}

/**
 * Initiates Google Sign-In with Google Drive appDataFolder permission using
 * native Capacitor Sign-In on Android, Google Identity Services on standalone web,
 * or provisioned Firebase Google Auth in AI Studio preview.
 */
export async function signInWithGoogle(): Promise<{ account: GoogleAccountInfo; accessToken: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('You are currently offline. Connect to the internet to sign in with Google.');
  }

  const provider = getActiveAuthProvider();
  if (provider === 'capacitor') {
    return signInWithCapacitorNative();
  }
  if (provider === 'gis') {
    return signInWithWebGis();
  }
  if (provider === 'firebase') {
    return signInWithFirebasePopup();
  }

  throw new Error(
    'Google Sign-In is not configured yet. Add VITE_GOOGLE_WEB_CLIENT_ID to your .env file (see README.md).',
  );
}

/**
 * Signs out the current Google account and clears all in-memory access tokens.
 */
export async function signOutFromGoogle(): Promise<void> {
  const activeProvider = cachedAccount?.provider ?? getActiveAuthProvider();
  const prevToken = cachedAccessToken;

  clearInMemoryAccessToken();
  cachedAccount = null;

  try {
    if (activeProvider === 'capacitor') {
      await SocialLogin.logout({ provider: 'google' });
    } else if (activeProvider === 'gis' && prevToken && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(prevToken);
    } else if (activeProvider === 'firebase') {
      const auth = getOrInitFirebaseAuth();
      if (auth) {
        await firebaseSignOut(auth);
      }
    }
  } catch {
    // Local session is already cleared even if remote revoke fails offline
  }
}
