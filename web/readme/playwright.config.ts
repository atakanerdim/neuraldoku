import { defineConfig } from '@playwright/test';
import base from '../playwright.config';

/** Not a test run: `npm run readme:images` redraws the pictures in docs/images. */
export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'images.ts',
  fullyParallel: true,
  timeout: 60_000,
  use: {
    ...base.use,
    viewport: { width: 1200, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'light',
    // Frames are single moments: marks that would fade stay visible.
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  projects: [{ name: 'chromium' }],
  webServer: { ...base.webServer, cwd: '..' } as typeof base.webServer,
});
