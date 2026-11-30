/**
 * Picks the browser engine for the QA scripts:
 *   default                    Microsoft Edge (Chromium) through puppeteer-core
 *   QA_ENGINE=webkit           Playwright's WebKit, the engine iOS uses
 */
const impl = process.env.QA_ENGINE === 'webkit' ? await import('./lib-webkit.mjs') : await import('./lib.mjs');

export const ENGINE = process.env.QA_ENGINE === 'webkit' ? 'webkit' : 'chromium';
export const { DEVICES, OUT_DIR, UA, launch, openApp, setTheme, sleep, shot, tapCell, tapButton, assertNoErrors } = impl;

/** A fresh phone-sized page in its own context (puppeteer and Playwright set this up differently). */
export async function newPhonePage(browser, size) {
  if (impl.newPhonePage) return impl.newPhonePage(browser, size);
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: size.dpr, isMobile: true, hasTouch: true });
  await page.setUserAgent(UA);
  return { page, context };
}
