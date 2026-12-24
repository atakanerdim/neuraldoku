import { test } from '@playwright/test';

test('geometry', async ({ page }) => {
  test.setTimeout(100_000);
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await page.getByRole('grid').waitFor();
  await page.getByRole('link', { name: 'Neuraldoku' }).click();
  const state = () =>
    page.evaluate(() => {
      const r = document.querySelector('.confirm')?.getBoundingClientRect();
      const v = window.visualViewport!;
      return JSON.stringify({
        box: r && [r.top, r.bottom].map(Math.round),
        y: Math.round(scrollY),
        inner: [innerWidth, innerHeight],
        client: document.documentElement.clientHeight,
        visual: [v.width, v.height, v.offsetTop, v.pageTop, v.scale].map(Math.round),
        height: document.documentElement.scrollHeight,
        active: document.activeElement?.className,
      });
    });
  for (const name of [/^Pick for me/, /^Race a ghost/, /^Easy(?!\+)/, /^Easy\+/, /^Medium/, /^Hard/, /^Expert/]) {
    await page.getByRole('button', { name }).click();
    console.log('GEO', String(name), 'at once ', await state());
    await page.waitForTimeout(600);
    console.log('GEO', String(name), 'later   ', await state());
    await page.evaluate(() => document.querySelector('.confirm')?.scrollIntoView({ block: 'nearest' }));
    await page.waitForTimeout(300);
    console.log('GEO', String(name), 'again   ', await state());
    await page.evaluate(() => document.querySelector('.confirm')?.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    console.log('GEO', String(name), 'center  ', await state());
    await page.getByRole('button', { name: 'Cancel' }).click();
  }
});
