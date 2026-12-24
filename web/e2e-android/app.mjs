// Tries the test APK on the emulator or phone that adb sees: `node e2e-android/app.mjs`.
// With OLD_APK, a test APK of the first version signed with the same key, it also tries the update.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { _android as android, expect as playwright } from '@playwright/test';

const PACKAGE = 'app.neuraldoku.test';
const APK = 'android/app/build/outputs/apk/debug/app-debug.apk';
const PICTURES = 'test-results/android';

// The emulator draws without a graphics chip, and right after its start it is busy with itself.
const expect = playwright.configure({ timeout: 30_000 });

await mkdir(PICTURES, { recursive: true });
const [device] = await android.devices();
assert(device, 'adb sees no device');
const shell = async (command) => (await device.shell(command)).toString();
const back = () => shell('input keyevent KEYCODE_BACK');
const picture = async (name) => {
  // The emulator's screen runs behind the page.
  await new Promise((resolve) => setTimeout(resolve, 3000));
  await device.screenshot({ path: `${PICTURES}/${name}.png` });
};

/** The app or system window that is in front. */
const inFront = () => shell('dumpsys activity activities | grep -m1 ResumedActivity');

const start = () => shell(`am start -W -n ${PACKAGE}/app.neuraldoku.MainActivity`);

async function open() {
  await start();
  const page = await (await device.webView({ pkg: PACKAGE })).page();
  // Playwright shows every page in the light theme unless told not to.
  await page.emulateMedia({ colorScheme: null });
  await expect(page.getByRole('navigation')).toBeVisible({ timeout: 60_000 });
  // Right after its own start the phone may leave the app without a place on the screen.
  await expect(async () => {
    const seen = `${await inFront()} ${await page.evaluate(() => `height ${globalThis.innerHeight}`)}`;
    if (seen.includes(PACKAGE) && !seen.endsWith('height 0')) return;
    console.log('not on the screen yet:', seen);
    await start();
    throw new Error(`The app is not on the screen: ${seen}`);
  }).toPass({ timeout: 60_000 });
  return page;
}

/** The page of the app since it was last opened. */
let page;

/** Everything the app has recorded. */
const records = () =>
  page.evaluate(async () => {
    const done = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await done(globalThis.indexedDB.open('neuraldoku'));
    const games = await done(db.transaction('games').objectStore('games').getAll());
    db.close();
    return games;
  });

/** Plays a move in the first version, installs this one over it and goes on with the game. */
async function update(oldApk) {
  await device.installApk(oldApk);
  page = await open();
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await page.keyboard.press('1');
  await back();
  await expect
    .poll(async () => (await records())[0]?.events.map((event) => event.type))
    .toEqual(['place', 'pause']);
  const before = await records();
  await shell(`am force-stop ${PACKAGE}`);

  await device.installApk(APK);
  page = await open();
  await expect(page.getByRole('button', { name: 'Go on' })).toBeVisible();
  assert.deepEqual(await records(), before);
  await picture('updated');
  await page.getByRole('button', { name: 'Go on' }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  await picture('updated-game');
  console.log('ok: an update keeps the games of the first version');

  await shell(`pm clear ${PACKAGE}`);
}

async function run() {
  if (process.env.OLD_APK) await update(process.env.OLD_APK);
  await device.installApk(APK);
  const asked = await shell(`dumpsys package ${PACKAGE} | grep android.permission || true`);
  assert.equal(asked.trim(), '', 'the app asks for no Android permission');

  page = await open();
  console.log(await page.evaluate(() => navigator.userAgent));
  await picture('home');

  const tapped = Date.now();
  await page.getByRole('button', { name: /^Easy(?!\+)/ }).click();
  await expect(page.getByRole('gridcell')).toHaveCount(81);
  console.log(`ok: a game starts, ${Date.now() - tapped} ms after the tap`);
  await picture('game');

  await back();
  await expect(page.getByRole('button', { name: /^Expert/ })).toBeVisible();
  assert.match(await inFront(), new RegExp(PACKAGE));
  console.log('ok: back returns to the previous page');

  await back();
  await expect.poll(inFront).not.toContain(PACKAGE);
  console.log('ok: back leaves the app from the first page');

  await shell(`am force-stop ${PACKAGE}`);
  page = await open();
  await expect(page.getByRole('button', { name: 'Go on' })).toBeVisible();
  console.log('ok: the game is kept after the app is closed');

  await page.getByRole('link', { name: 'Watch it solve' }).click();
  await page.getByRole('button', { name: 'Watch it think' }).click();
  await expect(page.getByRole('status')).toHaveText(/^(Solved|Not solved)/, { timeout: 120_000 });
  await picture('solver');
  console.log('ok: the solver network runs');

  await page.getByRole('link', { name: 'You', exact: true }).click();
  await page.getByRole('link', { name: /^Your games/ }).click();
  await page.getByRole('button', { name: 'Download all games' }).click();
  await expect.poll(inFront).toMatch(/Chooser|Resolver/);
  await picture('share');
  await back();
  console.log('ok: the records open in the share sheet');

  const dark = () => expect(page.locator('html')).toHaveCSS('background-color', 'rgb(47, 7, 27)');
  await shell('cmd uimode night yes');
  await shell(`am force-stop ${PACKAGE}`);
  page = await open();
  await dark();
  console.log('ok: the app starts in the dark theme');

  await shell('cmd uimode night no');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(142, 27, 76)');
  await shell('cmd uimode night yes');
  await dark();
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await picture('dark');
  console.log('ok: the open page follows a theme change');
}

try {
  await run();
} catch (error) {
  await picture('failure');
  console.error(await shell('logcat -d -t 200 *:W'));
  console.error('In front:', await inFront());
  console.error('On the page:', await page?.locator('body').innerText());
  throw error;
} finally {
  await device.close();
}
