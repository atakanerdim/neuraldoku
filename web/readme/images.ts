/** Draws the pictures of the README and docs/, from the running app. `npm run readme:images`. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { GameRecord } from '../src/game/events';
import { comparisonChart } from './comparison';
import type { Report } from './comparison';
import { gameBeforeXWing, pastGames } from './player';

const ROOT = join(import.meta.dirname, '../..');
const image = (name: string) => join(ROOT, 'docs/images', name);

/** Opens a page of the app with these games already in the browser's storage. */
async function open(page: Page, address: string, games: GameRecord[] = []) {
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  await page.evaluate(
    (records) =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('neuraldoku');
        opening.onerror = () => reject(new Error('The storage did not open'));
        opening.onsuccess = () => {
          const transaction = opening.result.transaction('games', 'readwrite');
          for (const record of records) transaction.objectStore('games').put(record);
          transaction.oncomplete = () => resolve();
        };
      }),
    games,
  );
  await page.goto(`/${address}`);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
}

/** Collects screenshots and joins them into one animation. */
class Animation {
  private readonly frames: { path: string; ms: number }[] = [];
  private readonly page: Page;
  private readonly name: string;

  constructor(page: Page, name: string) {
    this.page = page;
    this.name = name;
  }

  async frame(ms: number) {
    const path = test.info().outputPath(`${this.name}-${this.frames.length}.png`);
    await this.page.screenshot({ path });
    this.frames.push({ path, ms });
  }

  save() {
    const frames = this.frames.map(({ path, ms }) => `${path}:${ms}`);
    const script = join(import.meta.dirname, 'gif.py');
    execFileSync('uv', ['run', script, image(`${this.name}.gif`), ...frames]);
  }
}

test('hint: the game notices a stuck player and explains the next step', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 770 });
  await page.clock.install();
  await open(page, '', [gameBeforeXWing()]);
  await page.getByRole('button', { name: 'Resume' }).click();

  const animation = new Animation(page, 'hint');
  await animation.frame(1500);
  const offer = page.getByRole('button', { name: 'Show a hint' });
  while (!(await offer.isVisible())) await page.clock.runFor(10_000);
  await animation.frame(2500);

  await offer.click();
  await expect(page.getByRole('heading', { name: 'X-wing' })).toBeVisible();
  await animation.frame(4000);
  await page.getByRole('button', { name: 'Why?' }).click();
  await animation.frame(6500);

  const next = page.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
  while (await next.isVisible()) await next.click();
  await animation.frame(4000);
  await page.getByRole('button', { name: /^Place \d$/ }).click();
  await animation.frame(2000);
  animation.save();
});

test('solver: the network revises its answer', async ({ page }) => {
  await open(page, '#solver');
  const board = (await page.getByRole('grid').boundingBox())!;
  await page.setViewportSize({ width: 1000, height: Math.ceil(board.y + board.height) + 12 });
  const animation = new Animation(page, 'solver');
  await animation.frame(1500);
  await page.getByRole('button', { name: 'Start thinking' }).click();
  await expect(page.getByRole('status')).toHaveText(/solved/i, { timeout: 50_000 });

  const slider = page.getByRole('slider', { name: 'Step shown' });
  const steps = Number(await slider.getAttribute('max'));
  for (let step = 1; step <= steps; step++) {
    await slider.fill(String(step));
    await animation.frame(step === steps ? 3500 : 1300);
  }
  animation.save();
});

test('profile: how the model sees a simulated player', async ({ page }) => {
  await open(page, '#profile', pastGames(9));
  // The README's captions rest on these two.
  await expect(page.getByRole('heading', { level: 1 })).toContainText('hidden pair');
  const skills = page.getByRole('region', { name: 'You, technique by technique' });
  const table = (await skills.getByRole('table').boundingBox())!;
  await page.screenshot({
    path: image('profile.png'),
    clip: { x: 0, y: 0, width: 1200, height: table.y + table.height + 8 },
    fullPage: true,
  });
  const stuck = page.getByRole('figure').first();
  await expect(stuck, 'The last game should show the player getting stuck').toContainText(
    'hint offered',
  );
  await stuck.screenshot({ path: image('stuck.png') });
});

test('lab: four optimizers on the same error surface', async ({ page }) => {
  await open(page, '#lab');
  const race = page.getByRole('region', { name: /^1\./ });
  await race.getByRole('button', { name: 'Start the race' }).click();
  await expect(race.getByRole('button', { name: 'Start the race' })).toBeVisible({
    timeout: 50_000,
  });
  // Positions are measured from the top of the screen, and the click has scrolled the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  const { x, y, width, height } = (await race.boundingBox())!;
  await page.screenshot({
    path: image('lab.png'),
    clip: { x: x - 24, y: y - 24, width: width + 48, height: height + 48 },
    fullPage: true,
  });
});

test('comparison: the prediction models on simulated players', async ({ page }) => {
  const path = join(ROOT, 'ml/reports/simulation.json');
  const report = JSON.parse(readFileSync(path, 'utf8')) as Report;
  // Drawn inside the app's page to use its typeface and colors.
  await open(page, '');
  await page.evaluate((svg) => (document.body.innerHTML = svg), comparisonChart(report));
  await page.locator('body > svg').screenshot({ path: image('model-comparison.png') });
});
