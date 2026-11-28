/**
 * app.config.js — app.json plus the Android Google Maps key.
 *
 * Everything in app.json is preserved (name, slug, version, plugins, updates,
 * runtimeVersion, extra.eas.projectId, experiments, …); only
 * `android.config.googleMaps.apiKey` is added, and only from the environment.
 * The key is never written into this file, never logged and never committed:
 * `.env` (gitignored) holds it locally and an EAS variable holds it for builds.
 *
 * A real EAS build without the key THROWS (config/mapsGuard.js) so an APK that
 * crashes on launch can never be produced again. Local dev and `eas update` are
 * untouched.
 */
const base = require('./app.json');
const { assertMapsKeyForBuild, mapsKeyFromEnv } = require('./config/mapsGuard');

const expo = base.expo || {};
const apiKey = mapsKeyFromEnv(process.env);

// Fail the build, not the phone.
assertMapsKeyForBuild(process.env);

const android = expo.android || {};

/**
 * react-native-maps ships its own Expo config plugin, and THAT is what writes
 * `com.google.android.geo.API_KEY` into AndroidManifest.xml. Without it the
 * Maps SDK has no key at all and the map renders blank (no tiles, no crash).
 * `android.config.googleMaps.apiKey` alone is not enough on this Expo version.
 */
const plugins = Array.isArray(expo.plugins) ? [...expo.plugins] : [];
if (apiKey && !plugins.some((p) => (Array.isArray(p) ? p[0] : p) === 'react-native-maps')) {
  plugins.push(['react-native-maps', { androidGoogleMapsApiKey: apiKey }]);
}

module.exports = {
  ...base,
  expo: {
    ...expo,
    plugins,
    android: {
      ...android,
      config: {
        ...(android.config || {}),
        // Kept out of the object entirely when unset, so `expo config` and a
        // keyless local run stay byte-identical to the old app.json shape.
        ...(apiKey ? { googleMaps: { apiKey } } : {}),
      },
    },
  },
};
