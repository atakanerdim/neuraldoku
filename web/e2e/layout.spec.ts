import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { exampleGames } from '../src/profile/examplePlayer';
import {
  collisions,
  fillByKeyboard,
  onEveryPage,
  overflow,
  placeWithHint,
  saveGames,
} from './helpers';

/** From a phone with large letters over phones, tablets and small laptops to a large screen. */
const WIDTHS = [240, 280, 320, 360, 390, 430, 600, 762, 930, 1024, 1180, 1366, 1920];

async function atEveryWidth(page: Page, where: string) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    // The drawings follow the size of their boxes a moment later.
    await expect
      .poll(async () => [await overflow(page), ...(await collisions(page))], {
        message: `${where}, ${width} pixels wide`,
      })
      .toEqual([0]);
  }
}

test('texts keep apart on every page, whatever its width', async ({ page }) => {
  test.slow();
  // A Thursday. Its week already has three daily puzzles, and each took more than an hour.
  await page.clock.setSystemTime(new Date('2026-12-24T12:00:00Z'));
  const games = exampleGames();
  const slow = games.slice(-3).map((game, i) => ({
    ...game,
    daily: `2026-12-${21 + i}`,
    events: game.events.map((event) => ({ ...event, t: event.t * 10 })),
  }));
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  await atEveryWidth(page, 'the first visit');

  await saveGames(page, [...games.slice(0, -3), ...slow]);
  await page.reload();
  await expect(page.getByRole('region', { name: /^Round/ })).toContainText('is my guess for');
  await atEveryWidth(page, 'the start page');
  await onEveryPage(page, (name) => atEveryWidth(page, name));

  await page.goto('/');
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('grid')).toBeVisible();
  await fillByKeyboard(page, 1);
  await placeWithHint(page);
  await expect(page.getByRole('heading', { level: 1, name: /Doku/ })).toBeVisible();
  await atEveryWidth(page, 'the end of a game');
});
