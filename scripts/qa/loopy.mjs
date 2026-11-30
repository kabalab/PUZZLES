/**
 * Loopy River end-to-end: drives the real interface with touch, like a player.
 *
 *   node scripts/qa/loopy.mjs        # against `vite dev` (uses the dev tools to fill in solutions)
 */
import { assertNoErrors, DEVICES, launch, newPhonePage, shot, sleep } from './engine.mjs';

const URL = 'http://127.0.0.1:5173/#/loopy';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}

const SAVE = 'loopy.save.v1';
const readSave = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), SAVE);
const text = (page, sel) => page.$eval(sel, (el) => el.textContent.trim()).catch(() => null);
const exists = async (page, sel) => !!(await page.$(sel));
const onScreen = (page) => page.evaluate(() => window.__loopy.app.current());
const go = async (page, name) => {
  await page.evaluate((n) => window.__loopy.app.navigate(n), name);
  await sleep(450);
};
const tapLabel = async (page, label) => {
  await page.tap(`.screen[data-pos="active"] button[aria-label="${label}"]`);
  await sleep(350);
};
const G = '.screen[data-pos="active"]';
const lines = (page) => page.evaluate(() => window.__loopy.store.game.board.edges.filter((v) => v === 1).length);
const crosses = (page) => page.evaluate(() => window.__loopy.store.game.board.edges.filter((v) => v === 2).length);

async function open(browser) {
  const { page, context } = await newPhonePage(browser, DEVICES['iphone-15']);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__loopy', { timeout: 20000 });
  await sleep(300);
  return { page, context, errors };
}

/** The centre of a cell in page pixels. */
const centre = (page, i) =>
  page.$eval(`${G} rect[data-i="${i}"]`, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  });

/** The cells along the solution loop, starting from the first open cell. */
const loopPath = (page, count) =>
  page.evaluate((k) => {
    const p = window.__loopy.store.game.puzzle;
    const n = p.n;
    const edgesOf = (cell) => {
      const out = [];
      const r = Math.floor(cell / n);
      const c = cell % n;
      if (c < n - 1) out.push([r * (n - 1) + c, cell + 1]);
      if (c > 0) out.push([r * (n - 1) + c - 1, cell - 1]);
      if (r < n - 1) out.push([n * (n - 1) + r * n + c, cell + n]);
      if (r > 0) out.push([n * (n - 1) + (r - 1) * n + c, cell - n]);
      return out;
    };
    let cell = p.blocked.findIndex((b) => b === 0);
    const path = [cell];
    let prev = -1;
    for (let s = 0; s < k; s++) {
      const next = edgesOf(cell).find(([e, to]) => p.solution[e] === 1 && to !== prev);
      prev = cell;
      cell = next[1];
      path.push(cell);
    }
    return path;
  }, count);

async function dragThrough(page, cells) {
  const first = await centre(page, cells[0]);
  await page.touchscreen.touchStart(first.x, first.y);
  for (const c of cells.slice(1)) {
    const p = await centre(page, c);
    await page.touchscreen.touchMove(p.x, p.y);
  }
  return async () => {
    await page.touchscreen.touchEnd();
    await sleep(250);
  };
}

const browser = await launch();
try {
  const { page, context, errors } = await open(browser);

  /* ------------------------------------------------------------------ hub */
  await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle0' });
  await sleep(300);
  check('hub lists Loopy River', await exists(page, 'a[href="#/loopy"]'));
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__loopy');
  await sleep(300);
  check('Loopy River opens on its home', (await onScreen(page)) === 'home');
  await shot(page, 'loopy-home');

  /* ---------------------------------------------------------------- level */
  await tapLabel(page, 'Play');
  await page.waitForFunction(() => document.querySelectorAll('.game rect[data-i]').length > 0, { timeout: 15000 });
  await sleep(500);
  check('Play starts a puzzle on the game screen', (await onScreen(page)) === 'game');
  const n = await page.$$eval('.game rect[data-i]', (c) => c.length);
  check('easy is 5x5', n === 25, String(n));
  check('walls and blocked cells are drawn', (await page.$$eval(`${G} .lp-wall`, (w) => w.length)) >= 3 && (await page.$$eval(`${G} .lp-block`, (w) => w.length)) >= 1);
  await shot(page, 'loopy-easy');

  // a drag draws a run of lines in one stroke, undone in one step
  const path = await loopPath(page, 4);
  const end = await dragThrough(page, path);
  await end();
  check('a drag draws a river along the cells', (await lines(page)) === 4, String(await lines(page)));
  check('the river is drawn on the board', (await page.$$eval(`${G} .lp-river`, (p) => p.length)) >= 1);
  await shot(page, 'loopy-drawn');
  const undoUntil = async (label, want) => {
    for (let k = 0; k < 3; k++) {
      await tapLabel(page, label);
      if ((await lines(page)) === want) return true;
    }
    return false;
  };
  check('undo removes the whole stroke', await undoUntil('Undo', 0), String(await lines(page)));
  check('redo brings it back', await undoUntil('Redo', 4));
  await undoUntil('Undo', 0);

  // dragging back over a line takes it away
  const out2 = await dragThrough(page, [path[0], path[1], path[2], path[1]]);
  await out2();
  check('dragging back erases the last edge', (await lines(page)) === 1, String(await lines(page)));
  await undoUntil('Undo', 0);

  // a tap beside a cell crosses an edge; a tap in the middle does nothing
  const c0 = await centre(page, path[0]);
  const next = await centre(page, path[1]);
  const towards = { x: Math.sign(next.x - c0.x), y: Math.sign(next.y - c0.y) };
  await page.touchscreen.tap(c0.x, c0.y);
  await sleep(250);
  check('a tap in the middle of a cell does nothing', (await crosses(page)) === 0 && (await lines(page)) === 0);
  await page.touchscreen.tap(c0.x + towards.x * c0.w * 0.4, c0.y + towards.y * c0.w * 0.4);
  await sleep(250);
  check('a tap beside a cell crosses that edge', (await crosses(page)) === 1, String(await crosses(page)));
  await page.touchscreen.tap(c0.x + towards.x * c0.w * 0.4, c0.y + towards.y * c0.w * 0.4);
  await sleep(250);
  check('tapping the cross again clears it', (await crosses(page)) === 0);
  await undoUntil('Undo', 0);

  // hint
  await page.evaluate(() => window.__loopy.store.commit({ edges: new Array(window.__loopy.store.game.board.edges.length).fill(0) }));
  await tapLabel(page, 'Hint');
  await sleep(500);
  check('hint shows a card', await page.$eval(`${G} .hint-card`, (el) => !el.hidden && el.textContent.length > 20));
  check('hint marks one target edge and dims the rest', (await page.$$eval(`${G} .lp-target, ${G} .lp-ring.target`, (c) => c.length)) >= 1 && (await page.$$eval(`${G} .lp-dim`, (c) => c.length)) > 3);
  await shot(page, 'loopy-hint');
  await page.tap(`${G} .hint-close`);
  await sleep(500);
  check('hint card can be dismissed', await page.$eval(`${G} .hint-card`, (el) => el.hidden));

  // a wrong line gets a warning
  await page.evaluate(() => {
    const g = window.__loopy.store.game;
    const p = g.puzzle;
    const e = p.solution.findIndex((v, k) => v === 0 && p.walls[k] === 0);
    const edges = g.board.edges.slice();
    edges[e] = 1;
    window.__loopy.store.commit({ edges });
  });
  await sleep(300);
  await tapLabel(page, 'Hint');
  await sleep(500);
  check('a wrong mark is warned about first', await page.$eval(`${G} .hint-card`, (el) => !el.hidden && /wrong|breaks/i.test(el.textContent)));
  await page.tap(`${G} .hint-close`);
  await sleep(300);
  await page.evaluate(() => window.__loopy.store.undo());
  await sleep(200);

  // solve
  await page.evaluate(() => window.__loopy.solve());
  await sleep(700);
  check('solving shows the completion card', await exists(page, '.modal h2'));
  check('completion mentions the level', (await text(page, '.modal h2')) === 'Level 1 complete');
  check('completion shows the loop picture', await exists(page, '.modal .badge-loopy svg'));
  await shot(page, 'loopy-complete');
  const save1 = await readSave(page);
  const statsKey = Object.keys(save1.stats)[0];
  check('stats count the level', save1.stats[statsKey].easy.completed === 1, statsKey);
  await page.tap('.modal button[aria-label="Next puzzle"]');
  await page.waitForFunction(() => !document.querySelector('.modal'), { timeout: 15000 });
  await sleep(400);
  check('Next puzzle starts level 2', (await text(page, '.game .title .level')) === 'Level 2');

  // persistence of the level in hand
  const p2 = await loopPath(page, 2);
  const end3 = await dragThrough(page, p2);
  await end3();
  const drawn = await lines(page);
  await sleep(500);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__loopy');
  await sleep(500);
  check('the level in hand survives a reload', (await page.evaluate(() => window.__loopy.store.game?.board.edges.filter((v) => v === 1).length)) === drawn && drawn === 2, String(drawn));

  /* ------------------------------------------------------- bigger boards */
  for (const [d, size] of [
    ['medium', 6],
    ['hard', 8],
    ['expert', 10],
  ]) {
    await page.evaluate((dd) => window.__loopy.start(dd, 4242, 'classic'), d);
    await page.waitForFunction((nn) => document.querySelectorAll('.game rect[data-i]').length === nn * nn, { timeout: 25000 }, size);
    await sleep(300);
    check(`${d} is ${size}x${size}`, true);
    if (d === 'expert') await shot(page, 'loopy-expert');
  }

  /* ----------------------------------------------------------------- daily */
  await go(page, 'daily');
  check('daily lists four difficulties', (await page.$$eval('.daily [data-difficulty]', (r) => r.length)) === 4);
  await page.tap('.daily [data-difficulty="easy"]');
  await page.waitForFunction(() => window.__loopy.app.current() === 'game' && window.__loopy.store.game?.mode === 'daily', { timeout: 15000 });
  await sleep(2300);
  const dsub = (await text(page, '.screen[data-pos="active"] .title .sub')) ?? '';
  check('the daily opens with a running clock', /0:0[1-9]|0:[1-5]\d/.test(dsub), dsub);
  await page.evaluate(() => window.__loopy.solve());
  await sleep(600);
  check('daily completion card', (await text(page, '.modal h2')) === 'Daily complete');
  await page.tap('.modal button[aria-label="Daily puzzles"]');
  await sleep(500);
  check('the daily list shows it solved', (await page.$eval('.daily [data-difficulty="easy"]', (el) => el.textContent)).includes('0:'));
  const save2 = await readSave(page);
  check('the daily is stored', Object.values(save2.dailies).some((d) => d.status === 'done'));
  check('the daily is not a level', save2.stats[Object.keys(save2.stats)[0]].easy.completed === 1);

  /* -------------------------------------------------------------- settings */
  await go(page, 'settings');
  const groups = await page.$$eval('.settings .group-label', (g) => g.map((x) => x.textContent));
  check('settings has the shared groups', ['Appearance', 'Hints', 'Playing', 'Help', 'Data'].every((g) => groups.includes(g)), groups.join(','));
  check('settings has the river group', groups.includes('River'), groups.join(','));
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--lp-river').trim());
  await page.tap('.settings button[data-glyph="jade"]');
  await sleep(400);
  const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--lp-river').trim());
  check('the palette changes the page colours', before !== after, `${before} -> ${after}`);
  check('the assist switch is named for Loopy River', (await page.$$eval('.settings .row, .settings label', (r) => r.some((x) => /Cross finished cells/.test(x.textContent)))) === true);

  // delete everything
  await page.tap('.settings button[aria-label="Delete all data"]');
  await sleep(400);
  await page.tap('.sheet button.danger, .sheet .btn-danger, .sheet button[aria-label="Delete everything"]');
  await sleep(800);
  const after2 = await readSave(page);
  check('delete wipes progress', !after2 || Object.values(after2.stats).every((v) => Object.values(v).every((s) => s.completed === 0)));
  check('delete returns to home', (await onScreen(page)) === 'home');

  assertNoErrors(errors, 'loopy');
  check('no console errors', true);
  await context.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
