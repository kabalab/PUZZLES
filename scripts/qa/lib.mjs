/**
 * Shared helpers for the browser QA scripts. They drive the installed Microsoft Edge in
 * headless mode through puppeteer-core (a dev-only dependency; nothing here ships in the app).
 */
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

export const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

export const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

/** @deprecated use UA_MOBILE; kept for webkit adapter imports */
export const UA = UA_MOBILE;

/** Viewports for layout QA (phones keep safe-area padding; desktop is a normal browser window). */
export const DEVICES = {
  'iphone-se': { name: 'iPhone SE (3rd gen)', width: 375, height: 667, dpr: 2, safeTop: 20, safeBottom: 0, desktop: false },
  'iphone-12-mini': { name: 'iPhone 12 mini', width: 375, height: 812, dpr: 3, safeTop: 50, safeBottom: 34, desktop: false },
  'iphone-15': { name: 'iPhone 15', width: 393, height: 852, dpr: 3, safeTop: 59, safeBottom: 34, desktop: false },
  'iphone-16-pro-max': { name: 'iPhone 16 Pro Max', width: 440, height: 956, dpr: 3, safeTop: 62, safeBottom: 34, desktop: false },
  'iphone-18-pro': { name: 'iPhone 18 Pro', width: 402, height: 874, dpr: 3, safeTop: 62, safeBottom: 34, desktop: false },
  desktop: { name: 'Desktop 1280x800', width: 1280, height: 800, dpr: 1, safeTop: 0, safeBottom: 0, desktop: true },
};

export const OUT_DIR = path.resolve('qa-output');

export async function launch() {
  const executablePath = EDGE_PATHS.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('No Edge or Chrome found');
  return puppeteer.launch({ executablePath, headless: true, args: ['--hide-scrollbars', '--force-prefers-reduced-motion=0'] });
}

/** Open the app on a fresh profile for the given device key. */
export async function openApp(browser, deviceKey, { url = 'http://127.0.0.1:5173/#/kings', theme = 'dark' } = {}) {
  const device = DEVICES[deviceKey];
  if (!device) throw new Error(`unknown device ${deviceKey}`);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const isDesktop = !!device.desktop;
  await page.setViewport({
    width: device.width,
    height: device.height,
    deviceScaleFactor: device.dpr,
    isMobile: !isDesktop,
    hasTouch: !isDesktop,
  });
  await page.setUserAgent(isDesktop ? UA_DESKTOP : UA_MOBILE);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: `:root{--safe-top:${device.safeTop}px;--safe-bottom:${device.safeBottom}px}` });
  if (url.includes('127.0.0.1:5173')) await page.waitForFunction('window.__kings', { timeout: 15000 });
  if (theme === 'light') await setTheme(page, 'light');
  return { page, context, device, errors };
}

export async function setTheme(page, theme) {
  await page.evaluate((t) => window.__kings.store.setTheme(t), theme);
  await sleep(120);
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function shot(page, name) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

/** Tap a board cell (0-based index) the way a finger would. */
export async function tapCell(page, index) {
  await page.tap(`.board .cell[data-i="${index}"]`);
}

export async function tapButton(page, label) {
  await page.tap(`button[aria-label="${label}"]`);
}

export function assertNoErrors(errors, where) {
  if (errors.length) throw new Error(`browser errors at ${where}:\n${errors.join('\n')}`);
}
