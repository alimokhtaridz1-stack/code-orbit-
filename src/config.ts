export const APP_NAME = 'Code Orbit';
export const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';

/** The made-up project the emulators use. Automated tests never use a real project. */
export const EMULATOR_PROJECT = 'demo-code-orbit';

/**
 * Public Firebase web settings. They are not passwords: access is protected by sign-in and the database rules.
 * A production build reads them from these build variables (for example in a `.env.production.local` file,
 * which Git ignores).
 */
export const FIREBASE_SETTING_NAMES = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const;

export type FirebaseSettings = { apiKey: string; authDomain: string; projectId: string; appId: string };
type Env = Record<string, string | boolean | undefined>;

/** True only when the build or test run asks for the local emulators (VITE_USE_EMULATORS=true). */
export function usesEmulators(env: Env = import.meta.env): boolean {
  return env.VITE_USE_EMULATORS === 'true';
}

/** The names of the public settings that are missing or empty. */
export function missingFirebaseSettings(env: Env): string[] {
  return missingIn(env, Object.values(FIREBASE_SETTING_NAMES));
}

/** The settings for the local emulators: the made-up project `demo-code-orbit` (no real project is ever contacted). */
export function emulatorSettings(): FirebaseSettings {
  return { apiKey: 'demo-api-key', authDomain: `${EMULATOR_PROJECT}.firebaseapp.com`, projectId: EMULATOR_PROJECT, appId: 'demo-app' };
}

/** The public settings of the real project, or a clear error if any is missing. */
export function releaseSettings(env: Env): FirebaseSettings {
  const missing = missingFirebaseSettings(env);
  if (missing.length > 0) {
    throw new Error(`Firebase settings are missing: ${missing.join(', ')}. Add them before building the site, or set VITE_USE_EMULATORS=true to use the local emulators.`);
  }
  const get = (name: string) => String(env[name]).trim();
  return {
    apiKey: get(FIREBASE_SETTING_NAMES.apiKey),
    authDomain: get(FIREBASE_SETTING_NAMES.authDomain),
    projectId: get(FIREBASE_SETTING_NAMES.projectId),
    appId: get(FIREBASE_SETTING_NAMES.appId),
  };
}

/**
 * The settings to start Firebase with: the emulator settings with VITE_USE_EMULATORS=true, otherwise the public
 * settings. Pages use emulatorSettings() and releaseSettings() behind a check of import.meta.env.VITE_USE_EMULATORS
 * instead, so a production build leaves out every emulator address (scripts/check-build.mjs checks this).
 */
export function firebaseSettings(env: Env = import.meta.env): FirebaseSettings {
  return usesEmulators(env) ? emulatorSettings() : releaseSettings(env);
}

/** Shown on the privacy page while any privacy detail is missing. Production builds stop instead. */
export const NOT_READY = 'Not ready for real students.';

/** Privacy details the trainer gives before real use (design section 11). Public: they are shown on the privacy page. */
export const PRIVACY_SETTING_NAMES = {
  contact: 'VITE_PRIVACY_CONTACT',
  location: 'VITE_DATA_LOCATION',
  retention: 'VITE_RETENTION_PERIOD',
} as const;

export type PrivacyDetails = { contact: string; location: string; retention: string };

const missingIn = (env: Env, names: readonly string[]): string[] =>
  names.filter((name) => {
    const v = env[name];
    return typeof v !== 'string' || v.trim() === '';
  });

/** The names of the privacy details that are missing or empty. */
export function missingPrivacySettings(env: Env): string[] {
  return missingIn(env, Object.values(PRIVACY_SETTING_NAMES));
}

/** The privacy details, or null while any is missing. */
export function privacyDetails(env: Env = import.meta.env): PrivacyDetails | null {
  if (missingPrivacySettings(env).length > 0) return null;
  const get = (name: string) => String(env[name]).trim();
  return { contact: get(PRIVACY_SETTING_NAMES.contact), location: get(PRIVACY_SETTING_NAMES.location), retention: get(PRIVACY_SETTING_NAMES.retention) };
}

/** Every build value a release sets (public web settings, quiz server region, privacy details). Tests with the emulators blank them. */
export const RELEASE_SETTING_NAMES: readonly string[] = [
  'VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  'VITE_FUNCTIONS_REGION', 'VITE_PRIVACY_CONTACT', 'VITE_DATA_LOCATION', 'VITE_RETENTION_PERIOD',
];

/** The quiz server's region when none is set. The server (functions/src/index.ts) uses the same default. */
export const DEFAULT_FUNCTIONS_REGION = 'europe-west1';

/** True when VITE_FUNCTIONS_REGION is missing or empty. Production builds need it. */
export function missingFunctionsRegion(env: Env): boolean {
  return missingIn(env, ['VITE_FUNCTIONS_REGION']).length > 0;
}

/** The region of the quiz server (VITE_FUNCTIONS_REGION), next to the Firestore location chosen at setup. */
export function functionsRegion(env: Env = import.meta.env): string {
  const v = env.VITE_FUNCTIONS_REGION;
  return typeof v === 'string' && v.trim() ? v.trim() : DEFAULT_FUNCTIONS_REGION;
}

/** `host:port` of each emulator. Defaults match firebase.json. */
export function emulatorHosts(env: Env = import.meta.env): { firestore: string; auth: string; functions: string } {
  const pick = (name: string, fallback: string) => {
    const v = env[name];
    return typeof v === 'string' && v.trim() ? v.trim() : fallback;
  };
  return {
    firestore: pick('VITE_FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080'),
    auth: pick('VITE_AUTH_EMULATOR_HOST', '127.0.0.1:9099'),
    functions: pick('VITE_FUNCTIONS_EMULATOR_HOST', '127.0.0.1:5001'),
  };
}
