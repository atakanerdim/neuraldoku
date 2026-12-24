import { expect, test } from '@playwright/test';
import { preview } from 'vite';

test('once installed, the whole site works without a server', async ({ page }) => {
  test.setTimeout(100_000);
  // A server of its own, so that it can really be gone: "offline" in the browser may not reach the
  // service worker.
  const server = await preview({
    // Below the root of its host, as on GitHub Pages.
    base: '/neuraldoku/',
    preview: { port: 4174, strictPort: true },
  });
  // A page in a tab cannot be shown as an installed app, so it is told that it is one.
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      matchMedia(query === '(display-mode: standalone)' ? 'all' : query);
  });
  await page.goto(server.resolvedUrls!.local[0]!);
  const kept = () =>
    page.evaluate(async () => {
      let files = 0;
      for (const name of await caches.keys()) {
        const requests = await (await caches.open(name)).keys();
        files += requests.filter(({ url }) => /\.(onnx|wasm)$/.test(url)).length;
      }
      return files;
    });
  await expect.poll(kept, { timeout: 30_000 }).toBe(2);
  await server.close();

  await page.reload();
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await page.getByRole('link', { name: 'Back to the start page' }).click();
  await page.getByRole('link', { name: 'Lab', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inside Doku’s head');
  // On a phone, a tab with the name of the half opens the same room.
  await page
    .getByRole('navigation', { name: 'Lab' })
    .getByRole('link', { name: /^(Watch it solve|Solves sudoku)$/ })
    .click();
  await page.getByRole('button', { name: 'Watch it think' }).click();
  await expect(page.getByRole('status')).toHaveText(/^(Solved|Not solved)/, { timeout: 60_000 });
});

test('Chrome finds nothing that keeps the site from being installed', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Only Chrome can be asked this.');
  await page.goto('/');
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Playwright's pages are incognito, where nothing can be installed.
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
});
