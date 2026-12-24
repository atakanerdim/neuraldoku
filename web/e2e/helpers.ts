/** What several of the browser tests do or ask. */
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Rating } from '../src/engine/difficulty';
import { parseGrid } from '../src/engine/grid';
import { solveUnique } from '../src/engine/solver';
import type { GameRecord } from '../src/game/events';
import { newRecord } from '../src/game/state';

export { collisions, namedTwice, overflow, squashed } from './measures';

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

/** Opens a game with this puzzle: 81 characters, with a dot for an empty cell. */
export async function openPuzzle(page: Page, text: string) {
  const givens = parseGrid(text);
  const rating: Rating = { level: 'hard', hardest: 'x-wing', advanced: 1, uses: [] };
  const puzzle = { givens, solution: solveUnique(givens)!, rating, seed: 0 };
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  await saveGames(page, [
    newRecord(puzzle, { id: 'opened', player: 'test', startedAt: new Date() }),
  ]);
  await page.reload();
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(page.getByRole('grid')).toBeVisible();
}

/** The next step here is an X-wing between the first row and the last: many words, no room. */
export const X_WING =
  '..5.8.9..896....72.249.658168.4.3..7.4.7.1..8..78.9.344.....82997...8.....8.9.7..';

/** The way to the next digit leads over a naked triple and a hidden pair, with many notes. */
export const PAIR_AND_TRIPLE =
  '.9.6.52...28.39..6.6...8.7.149.67.2.2...416..8.659214.6...84..2982..6...417..386.';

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
