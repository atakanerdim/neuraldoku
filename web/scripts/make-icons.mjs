// Draws the app icons from public/favicon.svg: `npm run icons`, after the mark changes.
// The Android icon is a drawing of its own: android/app/src/main/res/drawable/ic_launcher_foreground.xml
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const PUBLIC = new URL('../public/', import.meta.url);
const GROUND = '#e3e9f8';

// `width`: the part of the icon the mark takes. A maskable icon may lose everything outside a
// circle of 80%, so the mark is smaller there.
const ICONS = [
  { file: 'icon-192.png', size: 192, width: 0.76 },
  { file: 'icon-512.png', size: 512, width: 0.76 },
  { file: 'icon-maskable-512.png', size: 512, width: 0.72 },
  { file: 'apple-touch-icon.png', size: 180, width: 0.72 },
];

const mark = await readFile(new URL('favicon.svg', PUBLIC), 'base64');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();
for (const { file, size, width } of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${GROUND}">
       <img style="width:${width * 100}%" src="data:image/svg+xml;base64,${mark}">`,
  );
  await writeFile(new URL(file, PUBLIC), await page.screenshot());
}
await browser.close();
