import type { CapacitorConfig } from '@capacitor/cli';

/** The Android app: the same pages as the site, inside the APK (`npm run build:android`). */
const config: CapacitorConfig = {
  // Neither can change once people have the app: Android takes another ID for another app, and the
  // records are stored under the address the pages are served from (https://localhost).
  appId: 'app.neuraldoku',
  appName: 'Neuraldoku',
  webDir: 'dist-android',
  plugins: {
    // Keeps the pages clear of the status bar and the gesture bar. The table is dark by day and by
    // night, so the icons on those bars are light.
    SystemBars: { insetsHandling: 'native', style: 'DARK' },
  },
};

export default config;
