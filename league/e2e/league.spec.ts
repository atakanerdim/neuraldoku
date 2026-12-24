/** The league's pages with the real server behind them. Only Google is played. */
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { solveUnique } from '../../web/src/engine/solver';
import { DAY, League } from '../test/league';
import { PORT } from './port';

let league: League;
test.beforeAll(async ({ baseURL }) => {
  league = await League.open(`${baseURL}/`, PORT);
  league.now = Date.now();
  await league.addSeason(1, league.now - DAY);
});
test.afterAll(() => league.close());

/** Google's page, on which the person `sub` has one account. */
async function google(page: Page, sub: string) {
  await page.route('https://accounts.google.com/**', async (route) => {
    const back = league.google.choose(route.request().url(), sub);
    const link = `<a href="${back.replaceAll('&', '&amp;')}">Choose ${sub}</a>`;
    await route.fulfill({ contentType: 'text/html', body: link });
  });
}
const choose = (page: Page, sub: string) => page.getByRole('link', { name: `Choose ${sub}` });

function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}

/** The page is no wider than its place, which is the screen without the scroll bar, once it has loaded. */
const expectToFit = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate<number>(
        'document.documentElement.scrollWidth - document.documentElement.offsetWidth',
      ),
    )
    .toBe(0);

async function solve(page: Page) {
  const cells = page.getByRole('gridcell');
  const givens = (await cells.allTextContents()).map(Number);
  const solution = solveUnique(givens)!;
  for (const [cell, given] of givens.entries()) {
    if (given) continue;
    await cells.nth(cell).click();
    await page.keyboard.press(`Digit${solution[cell]}`);
  }
}

test('joins, plays, comes back on another device and leaves', async ({ page, browser }) => {
  test.slow();
  const errors = errorsOf(page);
  await google(page, 'ada');
  await page.goto('/#league');
  await page.getByRole('button', { name: 'Join the league' }).click();
  const boxes = page.getByRole('group', { name: 'Needed to join' }).getByRole('checkbox');
  await expect(boxes).toHaveCount(5);
  for (const box of await boxes.all()) await box.check();
  await expectToFit(page);
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await choose(page, 'ada').click();
  await page.getByRole('textbox', { name: 'Nickname' }).fill('Ada');
  await page.getByRole('button', { name: 'Take this nickname' }).click();

  await page.getByRole('button', { name: 'Play Easy', exact: true }).click();
  await page.getByRole('button', { name: 'Start the clock' }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await solve(page);
  await expect(page.getByText(/^In the league: .* with no hints/)).toBeVisible();

  const other = await browser.newContext();
  const phone = await other.newPage();
  const phoneErrors = errorsOf(phone);
  await google(phone, 'ada');
  await phone.goto('/#league');
  await phone.getByRole('button', { name: 'I have joined before' }).click();
  await choose(phone, 'ada').click();
  await expect(phone.getByRole('heading', { name: 'This week, Ada' })).toBeVisible();
  await expect(phone.getByText(/^Easy ?Solved in/)).toBeVisible();
  await expectToFit(phone);

  const toData = phone.getByRole('link', { name: 'Your data and signing out' });
  await toData.scrollIntoViewIfNeeded();
  const place = await phone.evaluate('window.scrollY');
  await toData.click();
  await expect(phone.getByRole('heading', { name: 'Your league data' })).toBeVisible();
  await phone.goBack();
  await expect(toData).toBeInViewport();
  expect(await phone.evaluate('window.scrollY')).toBe(place);
  await toData.click();
  const saving = phone.waitForEvent('download');
  await phone.getByRole('button', { name: 'Download my data' }).click();
  const file = await readFile(await (await saving).path(), 'utf8');
  expect(JSON.parse(file)).toMatchObject({ player: { nick: 'Ada' } });

  await phone.getByRole('button', { name: 'Leave the league' }).click();
  await phone.getByRole('button', { name: 'Delete everything and leave' }).click();
  await expect(phone.getByRole('button', { name: 'Join the league' })).toBeVisible();
  expect(await league.all('SELECT * FROM player')).toEqual([]);
  await other.close();
  expect([...errors, ...phoneErrors]).toEqual([]);
});

test('the privacy notice has a page of its own, in both languages', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/privacy.html');
  await expect(page.getByText('person@mail.example').first()).toBeVisible();
  await page.getByRole('button', { name: 'Türkçe' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yarışmanın aydınlatma metni');
  await expectToFit(page);
  expect(errors).toEqual([]);
});
