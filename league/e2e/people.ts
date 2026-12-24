/** What a person does on the league's pages, and on Google's, which is played. */
import type { Page } from '@playwright/test';
import type { League } from '../test/league';

/** Google's page, on which the person `sub` has one account. */
export async function google(page: Page, league: League, sub: string) {
  await page.route('https://accounts.google.com/**', async (route) => {
    const back = league.google.choose(route.request().url(), sub);
    const link = `<a href="${back.replaceAll('&', '&amp;')}">Choose ${sub}</a>`;
    await route.fulfill({ contentType: 'text/html', body: link });
  });
}
export const choose = (page: Page, sub: string) =>
  page.getByRole('link', { name: `Choose ${sub}` });

export function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  return errors;
}
