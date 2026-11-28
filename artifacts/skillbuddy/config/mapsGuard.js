/**
 * config/mapsGuard.js — build-time guard for the Google Maps Android key.
 *
 * Plain CommonJS (no TypeScript) because `app.config.js` runs inside Expo's
 * config loader before the app bundle exists, and the unit tests require the
 * SAME file — one implementation, no copy.
 *
 * Why a hard failure: the previous Android startup crash happened because
 * react-native-maps was autolinked while NO Maps key was configured, so Google
 * Play Services could not initialise the Maps SDK and the app died before the
 * first screen. A missing key must therefore fail the BUILD, not the phone.
 *
 * The throw is limited to `EAS_BUILD === "true"` (a real EAS build). Local
 * `expo start`, `expo config` and `eas update` must keep working without a key
 * so the search-only fallback can still be developed and shipped as JS.
 */

/** The key exactly as Expo inlines it: trimmed, or ''. Never logged. */
function mapsKeyFromEnv(env) {
  const value = env && env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY;
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Throws when a real EAS build is missing the key.
 * Returns true when the key was present, false when this is not an EAS build —
 * callers only use the return value in diagnostics, never the key itself.
 */
function assertMapsKeyForBuild(env) {
  if (!env || env.EAS_BUILD !== 'true') return false;
  if (mapsKeyFromEnv(env).length === 0) {
    throw new Error(
      'Missing EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY — the Android build needs the Google Maps key (EAS variable). Refusing to build an APK that would crash on launch.'
    );
  }
  return true;
}

module.exports = { mapsKeyFromEnv, assertMapsKeyForBuild };
