/** How the league's pages look: every state, at every width, in light and dark colors. */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collisions, namedTwice, overflow, squashed, WIDTHS } from '../../web/e2e/measures';
import { CONSENT, DAY, League, WEEK } from '../test/league';
import { choose, errorsOf, google } from './people';
import { PORT } from './port';

const LONGEST = 'Wochenendwombat9';

/** Goes on after a finding, so that one run names them all. */
const note = expect.configure({ soft: true });

let league: League;
test.beforeAll(async ({ baseURL }) => {
  league = await League.open(`${baseURL}/`, PORT);
  const begins = Date.now() - 9 * DAY;
  await league.addSeason(1, begins - 4 * WEEK);
  await league.addSeason(2, begins);
  league.now = begins - DAY;
  const owner = await league.player('Ada');
  await league.makeOwner('Ada');
  await league.play(owner, 0);
  league.now = begins + DAY;
  await league.ask('POST /me/consent', { session: owner, body: CONSENT });
  await league.play(owner, 1);
  const { leading } = await league.ask<{ leading: { id: string }[] }>('GET /owner', {
    session: owner,
  });
  await league.ask(`POST /owner/games/${leading[0]!.id}`, {
    session: owner,
    body: { counts: false },
  });

  // Yesterday, in the second week, so that everything that is played now lies in the past.
  league.now = Date.now() - DAY;
  await league.play(owner, 0);
  const slow = await league.player(LONGEST);
  for (const slot of [0, 1, 2]) await league.play(slow, slot, { pace: 4, hints: 30 });
  await league.play(await league.player('Bob'), 0);

  const eve = await league.player('Eve');
  const { id, moves } = await league.begin(eve, 2);
  league.now += moves.length * 4000;
  await league.hand(
    eve,
    id,
    moves.map(([, ...rest], i) => [(i + 1) * 4, ...rest]),
  );
  await league.ask('POST /report', { session: owner, body: { nick: LONGEST } });
  await league.player('Mallory');
  const { id: mallory } = await league.ask<{ id: string }>('POST /owner/find', {
    session: owner,
    body: { nick: 'Mallory' },
  });
  await league.ask(`POST /owner/remove/${mallory}`, { session: owner, body: { removed: true } });
  // For the sign-ins to come: Google's answers are good for an hour.
  league.now = Date.now();
});
test.afterAll(() => league.close());

for (const colorScheme of ['light', 'dark'] as const)
  test(`every state of every page can be read in ${colorScheme} colors`, async ({
    page,
    browserName,
  }) => {
    test.slow();
    const errors = errorsOf(page);
    const main = page.getByRole('main');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const look = async (state: string) => {
      await expect(main).not.toHaveAttribute('aria-busy', 'true');
      for (const width of colorScheme === 'light' ? WIDTHS : [390, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await note
          .poll(
            async () => [
              await overflow(page),
              ...(await collisions(page)),
              ...(await squashed(page)),
              ...(await namedTwice(page)),
            ],
            { message: `${state}, ${width} pixels wide` },
          )
          .toEqual([0]);
      }
      if (browserName !== 'chromium') return;
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const found = violations.flatMap(({ id, nodes }) =>
        nodes.map(({ html }) => `${id}: ${html}`),
      );
      note(found, state).toEqual([]);
    };
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });

    await page.goto('/');
    await expect(main.getByText('Three puzzles a week')).toBeVisible();
    await look('the start page');
    await page.goto('/#league');
    await expect(main.getByRole('cell', { name: LONGEST })).toBeVisible();
    await look('the ranking for a visitor');
    await button('Last season').click();
    await expect(main.getByRole('cell', { name: 'Ada' })).toBeVisible();
    await look('the ranking of the last season');
    await button('Join the league').click();
    await expect(main.getByRole('checkbox')).toHaveCount(3);
    await look('joining');
    for (const text of await main.locator('summary').all()) await text.click();
    await look('joining with both texts open');
    await button('Türkçe').click();
    await look('joining in Turkish');

    const newcomer = `new-${colorScheme}`;
    await google(page, league, newcomer);
    for (const box of (await main.getByRole('checkbox').all()).slice(0, 2)) await box.check();
    await main.locator('button.primary').click();
    await choose(page, newcomer).click();
    await page.getByRole('textbox', { name: 'Nickname' }).fill(`Cem ${colorScheme}`);
    await look('picking a nickname');
    await button('Take this nickname').click();
    await button('Play Easy').click();
    await look('the question before the clock starts');
    await button('Start the clock').click();
    await expect(page.getByRole('grid')).toBeVisible();
    await look('the game');
    await page.goto('/#league');
    await expect(button('Go on')).toBeVisible();
    await look('a game that goes on');
    await button('Give up').click();
    await look('the question before giving up');
    await button('Not now').click();
    await page.getByText('Report a nickname').click();
    await look('reporting a nickname');
    await page.goto('/#league/you');
    await button('Leave the league').click();
    await look('leaving');

    await page.evaluate(() => localStorage.clear());
    await google(page, league, 'google-Ada');
    await page.goto('/');
    await page.goto('/#league');
    await button('I have joined before').click();
    await choose(page, 'google-Ada').click();
    await expect(main.getByText(/^Easy ?.*Solved in/)).toBeVisible();
    await expect(main.getByText('It was turned down')).toBeVisible();
    await look('a player who has solved one, and has a game that does not count');
    await page.getByRole('link', { name: 'Games to look at' }).click();
    await page.getByText('The first five players of week 2').click();
    await page.getByLabel('Nickname of the player').fill(LONGEST);
    await button('Look up').click();
    await expect(button('Remove')).toBeVisible();
    await main.getByRole('listitem').getByRole('button', { name: 'Delete the data' }).click();
    await look('the owner’s page');
    await page.evaluate(() => localStorage.clear());
    await google(page, league, 'google-Mallory');
    await page.goto('/');
    await page.goto('/#league');
    await button('I have joined before').click();
    await choose(page, 'google-Mallory').click();
    await expect(main.getByText('You were removed')).toBeVisible();
    await look('a player who was removed');
    await page.goto('/privacy.html');
    await look('the privacy notice');
    await page.goto('/terms.html');
    await look('the terms');
    expect(errors).toEqual([]);
  });
