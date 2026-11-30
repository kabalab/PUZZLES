/**
 * The same helpers as lib.mjs, but driving Playwright's WebKit build.
 * A thin adapter makes a Playwright page behave like the puppeteer pages the QA scripts expect.
 */
import fs from 'node:fs';
import path from 'node:path';
import { webkit } from 'playwright-core';
import { DEVICES, OUT_DIR, UA, UA_DESKTOP, UA_MOBILE } from './lib.mjs';

export { DEVICES, OUT_DIR, UA };

const mapWait = (opts) => {
  if (!opts || !opts.waitUntil) return opts;
  return { ...opts, waitUntil: opts.waitUntil === 'networkidle0' || opts.waitUntil === 'networkidle2' ? 'networkidle' : opts.waitUntil };
};

/** Make a Playwright page look like a puppeteer page for the calls the QA scripts make. */
function adapt(page, context) {
  return new Proxy(page, {
    get(target, prop) {
      switch (prop) {
        case 'evaluate':
          return (fn, ...args) =>
            args.length <= 1
              ? target.evaluate(fn, args[0])
              : target.evaluate(({ src, list }) => new Function(`return (${src})`)()(...list), { src: fn.toString(), list: args });
        case 'goto':
          return (url, opts) => target.goto(url, mapWait(opts));
        case 'reload':
          return (opts) => target.reload(mapWait(opts));
        case 'waitForFunction':
          return (fn, opts) => target.waitForFunction(fn, undefined, opts);
        case 'setOfflineMode':
          return (offline) => context.setOffline(offline);
        default: {
          const value = target[prop];
          return typeof value === 'function' ? value.bind(target) : value;
        }
      }
    },
  });
}

export async function launch() {
  const browser = await webkit.launch();
  return browser;
}

export async function newDevicePage(browser, device) {
  const isDesktop = !!device.desktop;
  const context = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.dpr,
    isMobile: !isDesktop,
    hasTouch: !isDesktop,
    userAgent: isDesktop ? UA_DESKTOP : UA_MOBILE,
  });
  const page = adapt(await context.newPage(), context);
  return { page, context };
}

export async function openApp(browser, deviceKey, { url = 'http://127.0.0.1:5173/#/kings', theme = 'dark' } = {}) {
  const device = DEVICES[deviceKey];
  if (!device) throw new Error(`unknown device ${deviceKey}`);
  const { page, context } = await newDevicePage(browser, device);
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
  const file = path.join(OUT_DIR, `webkit-${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

export async function tapCell(page, index) {
  await page.tap(`.board .cell[data-i="${index}"]`);
}

export async function tapButton(page, label) {
  await page.tap(`button[aria-label="${label}"]`);
}

export function assertNoErrors(errors, where) {
  if (errors.length) throw new Error(`browser errors at ${where}:\n${errors.join('\n')}`);
}
