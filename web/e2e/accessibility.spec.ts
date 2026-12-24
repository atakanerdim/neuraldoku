import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { exampleGames } from '../src/profile/examplePlayer';
import {
  fillByKeyboard,
  onEveryPage,
  openPuzzle,
  PAIR_AND_TRIPLE,
  placeWithHint,
  saveGames,
} from './helpers';

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'The rules look at the page, not at the browser',
);

for (const colorScheme of ['light', 'dark'] as const)
  test(`no screen breaks an accessibility rule in ${colorScheme} colors`, async ({ page }) => {
    test.slow();
    const check = async (screen: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const found = violations.flatMap(({ id, nodes }) =>
        nodes.map(({ html }) => `${id}: ${html}`),
      );
      expect(found, screen).toEqual([]);
    };

    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Round 1' })).toContainText('is my guess for');
    await check('the first visit');

    await saveGames(page, exampleGames());
    await page.reload();
    await expect(page.getByRole('region', { name: /^Round/ })).toContainText('is my guess for');
    await check('the start page');
    await onEveryPage(page, check);

    await page.goto('/#profile');
    await page.getByRole('button', { name: /Twin digits/ }).click();
    await check('a card about the player');

    await page.goto('/');
    await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    await check('a hint');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await fillByKeyboard(page, 1);
    await check('the game');
    await placeWithHint(page);
    await expect(page.getByRole('heading', { level: 1, name: /Doku/ })).toBeVisible();
    await check('the end of a game');

    await openPuzzle(page, PAIR_AND_TRIPLE);
    await page.getByRole('button', { name: 'Hint', exact: true }).click();
    const next = page.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
    for (let screen = 2; await next.isVisible(); screen++) {
      await next.click();
      await check(`screen ${screen} of a long hint`);
    }
  });
