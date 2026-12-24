import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page, Worker } from '@playwright/test';
import { completeAt } from '../src/engine/grid';
import { solveUnique } from '../src/engine/solver';
import type { LogExport } from '../src/game/events';
import {
  errorsOf,
  fillByKeyboard,
  namedTwice,
  onEveryPage,
  overflow,
  placeWithHint,
  squashed,
  WHOLE,
} from './helpers';

let errors: string[];
/** The workers that make puzzles. */
let makers: Worker[];

test.beforeEach(async ({ page }) => {
  errors = errorsOf(page);
  makers = [];
  page.on('worker', (worker) => worker.url().includes('generator') && makers.push(worker));
  await page.goto('/');
});
test.afterEach(() => expect(errors).toEqual([]));

/** How many puzzles are made in the workers there are, from now on. */
async function countMade() {
  type Counting = typeof self & { made: number };
  for (const maker of makers)
    await maker.evaluate(() => {
      Object.assign(self, { made: 0 });
      self.addEventListener('message', () => void (self as Counting).made++);
    });
  return async () => {
    const made = makers.map((maker) => maker.evaluate(() => (self as Counting).made));
    return (await Promise.all(made)).reduce((sum, each) => sum + each, 0);
  };
}

async function exportLog(page: Page): Promise<LogExport> {
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await page.getByRole('link', { name: /^Your games/ }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download all games' }).click();
  const file = await (await downloading).path();
  return JSON.parse(await readFile(file, 'utf8')) as LogExport;
}

test('a game survives a reload, is finished with keys and hints, and its record downloads', async ({
  page,
}) => {
  await page.getByRole('button', { name: /^Medium/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);

  await placeWithHint(page);
  const filled = page.getByRole('gridcell', { name: /column \d, \d/ });
  const before = await filled.count();
  await page.reload();
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(filled).toHaveCount(before);

  await fillByKeyboard(page, 1);
  await placeWithHint(page);
  // The board has its moment; then the cards turn over.
  await expect(page.getByRole('heading', { level: 1, name: /^You beat Doku by/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Watch again' })).toBeVisible({ timeout: 20_000 });

  // A look into the lab, and back to the same place of the same page.
  const link = page.getByRole('link', { name: 'See how it works that out' });
  await link.click();
  await expect(page.getByRole('heading', { name: 'Inside Doku’s head' })).toBeInViewport();
  await page.goBack();
  await expect(link).toBeInViewport();

  const { games } = await exportLog(page);
  expect(games).toHaveLength(1);
  expect(games[0]!.events.at(-1)!.type).toBe('complete');
});

test('one worker makes the round on the slip and the puzzle of a level', async ({ page }) => {
  const slip = page.getByRole('region', { name: 'Round 1' });
  await expect(slip).toContainText('is my guess for', { timeout: 20_000 });
  const made = await countMade();
  await page.getByRole('button', { name: /^Hard/ }).click();
  await expect(page.getByRole('grid')).toBeVisible({ timeout: 20_000 });
  expect(await made()).toBe(1);
  expect(makers).toHaveLength(1);
});

test('the round on the slip is the one that is played, and its record says what it rests on', async ({
  page,
}) => {
  const slip = page.getByRole('region', { name: 'Round 1' });
  await expect(slip).toContainText('is my guess for', { timeout: 20_000 });
  const guess = await slip.getByText(/^\d+ min$/).textContent();
  const made = await countMade();
  await slip.getByRole('button', { name: 'Play round 1' }).click();
  await expect(page.getByText(`I say ${guess}.`)).toBeVisible();
  // It was ready before anybody asked for it.
  expect(await made()).toBe(0);

  await page.getByRole('link', { name: 'Back to the start page' }).click();
  const { games } = await exportLog(page);
  expect(games[0]!.choice).toMatchObject({ model: 'vote', target: 0.85 });
});

test('the tiles that a digit fills up hop, and no others', async ({ page }) => {
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await fillByKeyboard(page, 2);
  const read = async () => (await page.getByRole('gridcell').allTextContents()).map(Number);
  const before = await read();
  const cell = before.indexOf(0);
  await page.getByRole('gridcell').nth(cell).click();
  const digits = page.getByRole('group', { name: 'Digits' }).getByRole('button');
  const digit = digits.nth(solveUnique(before)![cell]! - 1);
  const hopped = await digit.evaluate(async (button: HTMLElement) => {
    const earlier = new Set(document.getAnimations());
    button.click();
    // React has drawn the digit by then. On a slow machine, the first hops end before the next frame.
    await Promise.resolve();
    const now = document.getAnimations().filter((motion) => !earlier.has(motion));
    return now.flatMap(({ effect }) => {
      const { target } = effect as KeyframeEffect;
      return target?.matches('.cell') ? [Number(target.getAttribute('data-cell'))] : [];
    });
  });
  const after = await read();
  const full = completeAt(after, cell).flatMap(({ cells }) => cells);
  const alike = after.flatMap((d, other) => (d === after[cell] ? [other] : []));
  expect(new Set(hopped)).toEqual(new Set([...full, ...(alike.length === 9 ? alike : [])]));
});

test('the pictures on the start page play when someone gets to them', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const wrong = page.getByText('I was wrong here!');
  await expect(wrong).toHaveCSS('opacity', '0');
  await page.getByRole('heading', { name: 'It learns' }).scrollIntoViewIfNeeded();
  await expect(wrong).toHaveCSS('opacity', '1', { timeout: 15_000 });

  // The small network ends with a box that has every digit once.
  const solver = page.locator('section', { hasText: 'It solves sudoku, too' });
  await expect(solver).not.toContainText('784159362');
  await page.getByRole('link', { name: 'Code on GitHub' }).scrollIntoViewIfNeeded();
  await expect(solver).toContainText('784159362', { timeout: 15_000 });
});

test('a button that moves under the pointer does not slip away from it', async ({
  page,
  hasTouch,
}) => {
  test.skip(hasTouch, 'A finger does not hover');
  // Without the short transition, a button that slips away starts over with every frame.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const play = page.getByRole('button', { name: /^Play/ });
  const race = page.getByRole('button', { name: /^Race Doku/ });
  const easy = page.getByRole('button', { name: /^Easy(?!\+)/ });
  for (const button of [play, race, easy]) {
    await button.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await button.boundingBox())!;
    await page.mouse.move(x + 0.9 * width, y + height - 1);
    const lost = await button.evaluate(async (element) => {
      let frames = 0;
      for (let i = 0; i < 20; i++) {
        await new Promise(requestAnimationFrame);
        if (!element.matches(':hover')) frames++;
      }
      return frames;
    });
    expect(lost, `frames without the pointer on “${await button.textContent()}”`).toBe(0);
  }

  // A pressed button shrinks, most of all at its sides.
  const { x, y, height } = (await easy.boundingBox())!;
  await page.mouse.click(x + 1, y + height / 2, { delay: 100 });
  await expect(page.getByRole('grid')).toBeVisible();
});

test('every page fits a narrow screen, with all its drawings', async ({ page }) => {
  // A folded phone, or a larger one whose owner has made the page bigger.
  await page.setViewportSize({ width: 280, height: 640 });
  const fits = async (where: string) => {
    expect(await overflow(page), `${where} is too wide`).toBe(0);
    expect(await squashed(page), `drawings squashed on ${where}`).toEqual([]);
    expect(await namedTwice(page), `named twice on ${where}`).toEqual([]);
  };
  await fits('the start page');
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await fits('the game');
  await onEveryPage(page, fits);
});

test('a shared link shows a picture, as large as the page says', async ({ page }) => {
  const said = (property: string) =>
    page.locator(`meta[property="og:${property}"]`).getAttribute('content');
  // Other sites need the whole address; here, only the file can be asked for.
  const file = new URL((await said('image'))!).pathname.split('/').at(-1)!;
  const size = await page.evaluate(async (src) => {
    const picture = Object.assign(new Image(), { src });
    await picture.decode();
    return [picture.naturalWidth, picture.naturalHeight];
  }, file);
  expect(size.map(String)).toEqual([await said('image:width'), await said('image:height')]);
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`leaving a game is asked in view at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    // Playwright's iPhone keeps the old height of the page until it is loaded again.
    await page.reload();
    await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
    await expect(page.getByRole('grid')).toBeVisible();
    await page.getByRole('link', { name: 'Back to the start page' }).click();

    const leave = page.getByRole('button', { name: 'Leave it and start' });
    const cancel = page.getByRole('button', { name: 'Cancel' });
    for (const name of [
      /^Deal me a new round/,
      /^Daily puzzle/,
      /^Race Doku/,
      /^Easy(?!\+)/,
      /^Easy\+/,
      /^Medium/,
      /^Hard/,
      /^Expert/,
    ]) {
      const choice = page.getByRole('button', { name });
      await choice.click();
      await expect(leave).toBeInViewport(WHOLE);
      await expect(cancel).toBeInViewport(WHOLE);
      await cancel.click();
      await expect(leave).toBeHidden();
      await expect(choice).toBeFocused();
    }
  });
}
