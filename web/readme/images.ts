/**
 * Draws the pictures of the README and docs/, and the one that a shared link shows, from the running
 * app. `npm run readme:images`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { saveGames } from '../e2e/helpers';
import type { GameRecord } from '../src/game/events';
import { comparisonChart } from './comparison';
import type { Report } from './comparison';
import { LINK_SIZE, linkPicture } from './link';
import { exampleGames } from '../src/profile/examplePlayer';
import { gameBeforeXWing, movesFor } from './player';

const ROOT = join(import.meta.dirname, '../..');
const image = (name: string) => join(ROOT, 'docs/images', name);

/** Opens a page of the app with these games already in the browser's storage. */
async function open(page: Page, address: string, games: GameRecord[] = []) {
  // The pictures show no scroll bar, so there is no need for its room at the right edge.
  await page.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => {
      document.documentElement.style.scrollbarGutter = 'auto';
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  await saveGames(page, games);
  await page.goto(`/${address}`);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
}

/** One part of a page, with some of the table around it. */
async function photo(page: Page, part: Locator, name: string, margin = 32) {
  // Positions are measured from the top of the screen, and a click may have scrolled the page.
  await page.evaluate(() => window.scrollTo(0, 0));
  const { x, y, width, height } = (await part.boundingBox())!;
  const clip = {
    x: x - margin,
    y: y - margin,
    width: width + 2 * margin,
    height: height + 2 * margin,
  };
  await page.screenshot({ path: image(name), clip, fullPage: true });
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

/** What moves by itself, not by the page's clock, comes to rest. */
const settle = (page: Page) => page.waitForTimeout(800);

/** From now on, time on the page passes only with `page.clock.runFor`. */
const stopClock = async (page: Page) =>
  page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

test.describe('in motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('round: it guesses, you play, it learns', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 832 });
    await page.clock.install();
    // The same puzzle every time: the same dice, and none made in advance while the page was open.
    await page.addInitScript(() => {
      localStorage.removeItem('neuraldoku-stock');
      crypto.getRandomValues = (numbers) => {
        if (numbers instanceof Uint32Array) numbers.fill(20);
        return numbers;
      };
    });
    await open(page, '', exampleGames().slice(0, 13));
    const animation = new Animation(page, 'round');
    const guess = page.getByText(/^\d+ min$/);
    await expect(guess).toBeVisible();
    const minutes = parseInt((await guess.textContent())!);
    await stopClock(page);
    await page.clock.runFor(1500);
    await settle(page);
    await animation.frame(3500);

    await page.getByRole('button', { name: /^Play round/ }).click();
    const cells = page.getByRole('gridcell');
    await expect(cells).toHaveCount(81);
    const moves = movesFor((await cells.allTextContents()).map(Number));
    // A close race, with two slips where the model expects none.
    const seconds = moves.reduce((sum, move) => sum + move.seconds, 0);
    const pace = (0.92 * 60_000 * minutes) / seconds;
    const slips = [9, moves.findIndex(({ technique }) => technique === 'locked-candidates')];
    const photos = [0, 12, 26, 40];
    for (const [i, { cell, digit, seconds }] of moves.entries()) {
      if (photos.includes(i)) {
        await settle(page);
        await animation.frame(i === 0 ? 1600 : 1100);
      }
      await cells.nth(cell).click();
      await page.clock.runFor(seconds * pace);
      if (slips.includes(i)) {
        await page.keyboard.press(String((digit % 9) + 1));
        await page.clock.runFor(2000);
      }
      await page.keyboard.press(String(digit));
      await page.clock.runFor(100);
    }

    // The board has lines of its own for screen readers; they are empty and go away with it.
    const words = page.getByRole('status').last();
    while (!/^I said/.test((await words.textContent())!)) await page.clock.runFor(100);
    await settle(page);
    await animation.frame(3200);
    // Its words about a slip stay until those about the next one.
    let said = '';
    for (let slip = 0; slip < slips.length; slip++) {
      const before = said;
      while (said === before || !/missed it/.test(said)) {
        await page.clock.runFor(45);
        said = (await words.textContent())!;
      }
      await settle(page);
      await animation.frame(900);
      // It changes its mind.
      await page.clock.runFor(1000);
      await animation.frame(1700);
    }
    while (!/^I was right/.test((await words.textContent())!)) await page.clock.runFor(45);
    await page.clock.runFor(1500);
    await settle(page);
    await animation.frame(4500);
    animation.save();
  });

  test('lab: four ways down to the lowest spot', async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 744 });
    await page.clock.install();
    await open(page, '#lab');
    const race = page.getByRole('region', { name: 'Is there a faster way down?' });
    const start = race.getByRole('button', { name: 'Send them down' });
    await race.getByRole('slider').fill('1');
    await race.evaluate((section) => window.scrollBy(0, section.getBoundingClientRect().top - 24));
    await start.focus();
    await stopClock(page);
    await settle(page);
    const animation = new Animation(page, 'lab');
    await animation.frame(1500);
    await start.click();
    const arrived = race.getByText(/got there first/);
    while (!(await arrived.isVisible())) {
      await page.clock.runFor(220);
      await animation.frame(220);
    }
    await page.clock.runFor(8000);
    await animation.frame(4000);
    animation.save();
  });
});

test('hint: the game notices a stuck player and explains the next step', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 832 });
  await page.clock.install();
  await open(page, '', [gameBeforeXWing()]);
  await page.getByRole('button', { name: 'Go on' }).click();

  const animation = new Animation(page, 'hint');
  await animation.frame(1500);
  const offer = page.getByRole('button', { name: 'Yes, show a hint' });
  while (!(await offer.isVisible())) await page.clock.runFor(10_000);
  await animation.frame(2500);

  await offer.click();
  const hint = page.getByRole('region', { name: 'Hint', exact: true });
  await expect(hint).toContainText('X-wing');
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
  await page.setViewportSize({ width: 1000, height: 832 });
  await open(page, '#solver');
  await page.getByRole('button', { name: 'Watch it think' }).click();
  const words = page.getByRole('status');
  await expect(words).toHaveText(/^Solved/, { timeout: 50_000 });

  const animation = new Animation(page, 'solver');
  const steps = page.getByRole('region', { name: 'Steps' }).getByRole('button', { name: /^Step/ });
  const count = await steps.count();
  for (let step = 0; step < count; step++) {
    await steps.nth(step).click();
    await settle(page);
    await animation.frame(step === count - 1 ? 3500 : 1300);
  }
  animation.save();
});

test('profile: how the model sees a simulated player', async ({ page }) => {
  await open(page, '#example');
  // The README's captions rest on these two.
  await expect(page.getByText(/^I expected too much of the example player on/)).toContainText(
    'twin-digit moves',
    { timeout: 15_000 },
  );
  const cards = page.getByRole('region', { name: /^Their last round/ });
  const { y, height } = (await cards.boundingBox())!;
  await page.screenshot({
    path: image('profile.png'),
    clip: { x: 0, y: 0, width: 1200, height: y + height + 20 },
    fullPage: true,
  });
  const stuck = page.getByRole('region', { name: /get stuck in/ });
  await expect(stuck, 'The last game should show the player getting stuck').toContainText(
    'hint offered',
  );
  await photo(page, stuck, 'stuck.png');
});

test('comparison: the prediction models on simulated players', async ({ page }) => {
  const path = join(ROOT, 'ml/reports/simulation.json');
  const report = JSON.parse(readFileSync(path, 'utf8')) as Report;
  // Drawn inside the app's page to use its typeface and colors.
  await open(page, '');
  await page.evaluate((svg) => (document.body.innerHTML = svg), comparisonChart(report));
  await page.locator('body > svg').screenshot({ path: image('model-comparison.png') });
});

test('link: what a shared link shows', async ({ page }) => {
  await page.setViewportSize(LINK_SIZE);
  await open(page, '', exampleGames().slice(0, 1));
  // Until it has a guess, Doku has another face.
  await expect(page.getByText('is my guess for you.')).toBeVisible();
  const face = page.getByRole('button', { name: 'Poke Doku' }).locator('svg');
  const picture = linkPicture(await face.evaluate((drawing) => drawing.outerHTML));
  await page.evaluate((html) => (document.body.innerHTML = html), picture);
  await page.screenshot({ path: join(ROOT, 'web/public/link.png'), scale: 'css' });
});
