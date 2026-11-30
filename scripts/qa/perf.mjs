/**
 * Performance measurements, in a real browser, with the CPU optionally slowed down.
 *   node scripts/qa/perf.mjs
 * Needs `vite dev` (port 5173) for the generation timings and `vite preview` (port 4173) for
 * startup timings of the production bundle.
 *
 * CPU throttling slows the page's main thread, so generation is timed on the main thread
 * (the engine is identical in the worker). A throttle of 4x is a deliberately pessimistic
 * stand-in for slower hardware: current iPhones run JavaScript at least as fast as this PC.
 */
import { resolve } from 'node:path';
import { launch, openApp, sleep } from './lib.mjs';

const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];

const browser = await launch();
try {
  console.log('== Startup of the production bundle (FCP = first paint of content) ==');
  for (const rate of [1, 4]) {
    const fcps = [];
    const loads = [];
    for (let i = 0; i < 5; i++) {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
      const client = await page.createCDPSession();
      await client.send('Emulation.setCPUThrottlingRate', { rate });
      await page.goto('http://127.0.0.1:4173/#/kings', { waitUntil: 'load' });
      await page.waitForSelector('button[aria-label="Play"]');
      const m = await page.evaluate(() => {
        const fcp = performance.getEntriesByType('paint').find((p) => p.name === 'first-contentful-paint');
        const nav = performance.getEntriesByType('navigation')[0];
        return { fcp: fcp ? fcp.startTime : -1, load: nav.loadEventEnd, ready: performance.now() };
      });
      fcps.push(m.fcp);
      loads.push(m.load);
      await context.close();
    }
    console.log(`CPU x${rate}: first paint median ${median(fcps).toFixed(0)} ms, page load median ${median(loads).toFixed(0)} ms`);
  }

  console.log('\n== Tap to screen update (a touch on a 10x10 board: press, handle, redraw, lift) ==');
  {
    const { page } = await openApp(browser, 'iphone-15');
    await page.evaluate(() => window.__kings.start('expert', 2));
    await sleep(600);
    const client = await page.createCDPSession();
    for (const rate of [1, 4]) {
      await client.send('Emulation.setCPUThrottlingRate', { rate });
      const times = await page.evaluate(() => {
        const out = [];
        const cells = [...document.querySelectorAll('.board .cell')];
        // a touch the way the board receives it: pointer down, then up (handler, store, redraw: all synchronous)
        const touch = (c) => {
          const r = c.getBoundingClientRect();
          const init = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 };
          const t0 = performance.now();
          c.dispatchEvent(new PointerEvent('pointerdown', init));
          c.dispatchEvent(new PointerEvent('pointerup', init));
          return performance.now() - t0;
        };
        for (let i = 0; i < 60; i++) out.push(touch(cells[(i * 7) % cells.length])); // 60 different cells: 60 X
        for (let i = 0; i < 30; i++) {
          const c = cells[(i * 3 + 1) % cells.length];
          out.push(touch(c) + touch(c)); // a quick pair on one cell: a king (both taps counted)
        }
        return out;
      });
      console.log(`CPU x${rate}: median ${median(times).toFixed(2)} ms, worst ${Math.max(...times).toFixed(2)} ms over ${times.length} taps (one frame is 16.7 ms)`);
    }
  }

  console.log('\n== Puzzle generation time on the main thread (25 puzzles each, ms) ==');
  const { page } = await openApp(browser, 'iphone-15');
  const client = await page.createCDPSession();
  for (const rate of [1, 4]) {
    await client.send('Emulation.setCPUThrottlingRate', { rate });
    const src = '/@fs/' + resolve('src').replaceAll('\\', '/');
    const result = await page.evaluate(async (src) => {
      const { generatePuzzle } = await import(src + '/games/kings/engine/generator.ts');
      const out = {};
      for (const d of ['easy', 'medium', 'hard', 'expert']) {
        const times = [];
        for (let i = 0; i < 25; i++) {
          const t0 = performance.now();
          generatePuzzle({ difficulty: d, seed: 123000 + i });
          times.push(performance.now() - t0);
        }
        out[d] = times;
      }
      return out;
    }, src);
    for (const d of Object.keys(result)) {
      const t = result[d];
      console.log(`CPU x${rate} ${d.padEnd(6)} median ${median(t).toFixed(0).padStart(4)}  p95 ${q(t, 0.95).toFixed(0).padStart(5)}  worst ${Math.max(...t).toFixed(0).padStart(5)}`);
    }
  }
} finally {
  await browser.close();
}
