/**
 * Extends app.json with values that come from the environment.
 *
 * The address map (react-native-maps) uses Google Maps on Android, which needs
 * the Maps SDK key in the Android manifest; prebuild writes it there from
 * `android.config.googleMaps.apiKey`. It is the same key the app uses for
 * Places search (EXPO_PUBLIC_GOOGLE_MAPS_API_KEY in .env.local) — restrict it
 * in Google Cloud to the Maps SDK for Android, Places API (New) and Geocoding
 * API. iPhone uses Apple Maps and needs no key.
 */
const facebookAppId = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID;
const facebookClientToken = process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN;

/**
 * "Continue with Facebook" (react-native-fbsdk-next). Added only when both the
 * App ID and Client Token are set, matching FACEBOOK_AUTH_ENABLED in
 * src/constants/config.ts. Auto-init, automatic app events and advertiser ID
 * collection stay off, and there is no iOS tracking prompt — iPhone uses
 * Facebook's Limited Login, which needs none.
 */
/**
 * App analytics (Firebase Analytics + Meta purchase/install events). Off
 * unless EXPO_PUBLIC_APP_ANALYTICS=1. Switching it on also needs the
 * @react-native-firebase/app and /analytics packages installed and
 * GoogleService-Info.plist (mealhost-dev Firebase project) in the project root.
 * See feature-docs/20-app-analytics.md.
 */
const analyticsOn = process.env.EXPO_PUBLIC_APP_ANALYTICS === "1";
const analyticsPlugins = analyticsOn
  ? [
      "@react-native-firebase/app",
      // The native Firebase iOS SDK needs static frameworks.
      ["expo-build-properties", { ios: { useFrameworks: "static" } }],
    ]
  : [];

const facebookPlugin =
  facebookAppId && facebookClientToken
    ? [
        [
          "react-native-fbsdk-next",
          {
            appID: facebookAppId,
            clientToken: facebookClientToken,
            displayName: "FoodPal",
            scheme: `fb${facebookAppId}`,
            isAutoInitEnabled: false,
            // Installs are counted for install ads only when analytics is on.
            autoLogAppEventsEnabled: analyticsOn,
            advertiserIDCollectionEnabled: false,
          },
        ],
      ]
    : [];

module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins ?? []), ...facebookPlugin, ...analyticsPlugins],
  ios: {
    ...config.ios,
    ...(analyticsOn ? { googleServicesFile: "./GoogleService-Info.plist" } : {}),
  },
  android: {
    ...config.android,
    config: {
      ...(config.android?.config ?? {}),
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? "",
      },
    },
  },
});
