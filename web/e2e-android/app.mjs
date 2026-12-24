// Diagnostics only: what the app does from its start to a game.
import assert from 'node:assert/strict';
import { _android as android, expect } from '@playwright/test';
const PACKAGE = 'app.neuraldoku.test';
const [device] = await android.devices();
assert(device, 'adb sees no device');
const shell = async (command) => (await device.shell(command)).toString();
await device.installApk('android/app/build/outputs/apk/debug/app-debug.apk');
for (let i = 0; i < 7; i++) {
  try {
    await shell(`pm clear ${PACKAGE}`);
    const launch = (await shell(`am start -W -n ${PACKAGE}/app.neuraldoku.MainActivity`)).match(/TotalTime: (\d+)/)?.[1];
    const page = await (await device.webView({ pkg: PACKAGE })).page();
    await expect(page.getByRole('navigation')).toBeVisible({ timeout: 60_000 });
    await new Promise((ok) => setTimeout(ok, 5000));
    const seen = await page.evaluate(
      () =>
        new Promise((ok) => {
          const long = [];
          new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true });
          setTimeout(() => {
            const nav = performance.getEntriesByType('navigation')[0];
            const res = performance.getEntriesByType('resource').map((r) => [r.name.split('/').pop().replace(/-[\w-]{8}\./, '.'), Math.round(r.startTime), Math.round(r.responseEnd - r.startTime)]);
            const paint = Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)]));
            ok({ html: Math.round(nav.responseEnd), interactive: Math.round(nav.domInteractive), loaded: Math.round(nav.loadEventEnd), paint, long, files: res.length, last: Math.max(...res.filter(([, s]) => s < 6000).map(([, s, d]) => s + d)), res });
          }, 300);
        }),
    );
    const { res, ...rest } = seen;
    console.log('== start', i, 'activity', launch, JSON.stringify(rest));
    if (i === 3) console.log('== files', JSON.stringify(res));
    const button = page.getByRole('button', { name: /^Easy(?!\+)/ }).first();
    const grid = await button.evaluate((element) => new Promise((ok) => { const from = performance.now(); element.click(); const look = () => (document.querySelectorAll('[role=gridcell]').length === 81 ? requestAnimationFrame(() => ok(Math.round(performance.now() - from))) : performance.now() - from > 20000 ? ok(-1) : setTimeout(look, 5)); look(); }));
    console.log('== tap', i, 'grid after', grid);
  } catch (error) { console.log('== FAILED', i, String(error).split('\n').slice(0, 3).join(' / ')); }
  await shell(`am force-stop ${PACKAGE}`);
}
await device.close();
