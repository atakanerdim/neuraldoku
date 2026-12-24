/** What several of the browser tests do or ask. */
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { solveUnique } from '../src/engine/solver';
import type { GameRecord } from '../src/game/events';

/** Collects everything that goes wrong on the page from now on. */
export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  const keep = (text: string) => {
    // Not from the page: Playwright's own script in Firefox, when a page with a worker is left.
    if (!text.includes('chrome://juggler/')) errors.push(text);
  };
  page.on('pageerror', (error) => keep(error.message));
  page.on('console', (message) => message.type() === 'error' && keep(message.text()));
  return errors;
}

const PAGES = {
  daily: 'Today’s puzzle',
  learn: 'Sudoku in a minute',
  profile: /^(Who are you\?|What I know about you)$/,
  records: 'Your games',
};
const ROOMS = {
  lab: 'Inside Doku’s head',
  models: /^Who knows (you|them) best\?$/,
  training: 'Train your own rookie',
  solver: 'Now it is Doku’s turn',
  break: 'Can you break it?',
  arena: 'The arena',
};

/** Goes to every page that has an address, one after the other, and does something on each. */
export async function onEveryPage(page: Page, look: (name: string) => Promise<void>) {
  const main = page.getByRole('main');
  for (const [name, title] of Object.entries({ ...PAGES, ...ROOMS })) {
    await page.goto(`/#${name}`);
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(title);
    // The last part of every room. It comes with the room's games, after the title.
    if (name in ROOMS)
      await expect(main.getByRole('heading', { name: 'More to see in the lab' })).toBeVisible();
    await look(name);
  }
}

/** For `toBeInViewport`: all of it. Measured shares end in rounding errors, such as 0.999997. */
export const WHOLE = { ratio: 0.999 };

/** By how many pixels the page is wider than the screen. */
export const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Drawings on the page that take up next to no room, by the text that they stand in. */
export const squashed = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('svg')]
      .filter((drawing) => {
        const { width, height } = drawing.getBoundingClientRect();
        return drawing.checkVisibility() && (width < 12 || height < 6);
      })
      .map((drawing) => drawing.closest('li, p, a, button, section, main')?.textContent),
  );

/**
 * Names that more than one part of the page has for the move to the next page. The browser then
 * leaves the whole motion out.
 */
export const namedTwice = (page: Page) =>
  page.evaluate(() => {
    const names = [...document.querySelectorAll('*')]
      .filter((part) => part.checkVisibility())
      .map((part) => getComputedStyle(part).getPropertyValue('view-transition-name'))
      .filter((name) => name && name !== 'none');
    return names.filter((name, i) => names.indexOf(name) !== i);
  });

/** Puts games into the browser's storage. The app reads it when the page is loaded again. */
export const saveGames = (page: Page, games: readonly GameRecord[]) =>
  page.evaluate(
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

/** Opens a hint, reads it to its end and places its digit. */
export async function placeWithHint(page: Page) {
  const next = page.getByRole('button', { name: /^(Why\?|Next step|Show the digit)$/ });
  const place = page.getByRole('button', { name: /^Place \d$/ });
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  while (await next.isVisible()) await next.click();
  await place.click();
  // Whoever reads the board next has to find the digit there.
  await place.waitFor({ state: 'hidden' });
}

/** Fills the board with the keyboard alone until `rest` cells are empty. */
export async function fillByKeyboard(page: Page, rest = 0) {
  const cells = page.getByRole('gridcell');
  const digits = (await cells.allTextContents()).map((text) => Number(text));
  const solution = solveUnique(digits)!;
  let left = digits.filter((digit) => digit === 0).length;
  await cells.first().click();
  for (let cell = 0; cell < digits.length && left > rest; cell++) {
    if (digits[cell] === 0) {
      await page.keyboard.press(`Digit${solution[cell]}`);
      left--;
    }
    // At the end of a row the arrow leads back to its start.
    await page.keyboard.press('ArrowRight');
    if (cell % 9 === 8) await page.keyboard.press('ArrowDown');
  }
}
