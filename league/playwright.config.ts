import { defineConfig, devices } from '@playwright/test';
import { PORT } from './e2e/port';

const url = 'http://localhost:4174';

/** The league's pages in a browser. Needs `npm ci` in web/ too. */
export default defineConfig({
  testDir: './e2e',
  // One server for all.
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: { baseURL: url, trace: 'retain-on-failure' },
  // The same as for the game (web/playwright.config.ts).
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: { executablePath: process.env.CHROMIUM_PATH },
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 13'] } },
  ],
  webServer: {
    // A folder of its own, so that this build is never taken for the site.
    command:
      'npx vite build --outDir ../league/dist/site --emptyOutDir && npx vite preview --outDir ../league/dist/site --port 4174 --strictPort',
    cwd: '../web',
    env: {
      VITE_LEAGUE_URL: `http://127.0.0.1:${PORT}`,
      VITE_LEAGUE_CONTROLLER: 'A Person',
      VITE_LEAGUE_CONTACT: 'person@mail.example',
      VITE_LEAGUE_IN_MENU: '1',
    },
    url,
    reuseExistingServer: false,
  },
});
