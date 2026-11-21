import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mza.umrahcommittee',
  appName: 'MZA Umrah',
  webDir: 'dist',
  // Load the live site inside the app so every deploy is picked up without
  // having to reinstall the APK. Firebase Auth/Firestore work on this origin.
  server: {
    url: 'https://gen-lang-client-0741560354.web.app',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
