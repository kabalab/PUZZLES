/**
 * How long from tapping Play to a board on screen, in the production build, on fresh profiles.
 *   node scripts/qa/play-latency.mjs [runs] [waitMs]
 * waitMs is how long to wait after load before tapping (the app prepares the first puzzle in
 * the background during that time).
 */
import { launch, sleep } from './lib.mjs';

const runs = Number(process.argv[2] ?? 8);
const waitMs = Number(process.argv[3] ?? 1500);
const browser = await launch();
const times = [];
try {
  for (let i = 0; i < runs; i++) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto('http://127.0.0.1:4173/#/kings', { waitUntil: 'networkidle0' });
    await sleep(waitMs);
    const t0 = Date.now();
    await page.tap('button[aria-label="Play"]');
    await page.waitForSelector('.board .cell', { timeout: 30000 });
    times.push(Date.now() - t0);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Play -> board (ms), ${runs} runs, ${waitMs} ms after load:`, times.join(', '));
