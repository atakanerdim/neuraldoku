import { expect, test } from '@playwright/test';

test('the lab opens from the menu and an experiment finishes in a real browser', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Lab' }).click();
  await expect(page.getByText(/^Generated examples, not your games/)).toContainText('so far');
  await page.getByRole('button', { name: 'Step too far' }).click();
  await expect(page.getByRole('status')).toContainText('Training blew up', { timeout: 15_000 });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(errors).toEqual([]);
});

test('on a phone, the chart of a player model stays in view while its sliders move', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/#lab');
  const models = page.getByRole('region', { name: /get to know you/ });
  await models.getByRole('button', { name: 'Lucky guess' }).click();
  const chart = models.getByRole('img', { name: /^Expected chance/ });
  const before = await chart.getAttribute('aria-label');
  for (const name of ['Learn', 'Slip', 'Guess', 'Known from the start']) {
    const slider = models.getByRole('slider', { name });
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(chart).toBeInViewport({ ratio: 1 });
    const covered = await slider.evaluate((input) => {
      const { x, y, width, height } = input.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2) !== input;
    });
    expect(covered, `${name} is hidden`).toBe(false);
  }
  expect(await chart.getAttribute('aria-label')).not.toBe(before);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});
