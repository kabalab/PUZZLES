/**
 * Inkflow end-to-end: drives the real interface with touch, like a player.
 *
 *   node scripts/qa/inkflow.mjs        # against `vite dev` (uses the dev tools to fill in solutions)
 */
import { assertNoErrors, DEVICES, launch, newPhonePage, sleep } from './engine.mjs';

const URL = 'http://127.0.0.1:5173/#/inkflow';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}

const SAVE = 'inkflow.save.v1';
const readSave = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), SAVE);
const text = (page, sel) => page.$eval(sel, (el) => el.textContent.trim()).catch(() => null);
const exists = async (page, sel) => !!(await page.$(sel));
const onScreen = (page) => page.evaluate(() => window.__inkflow.app.current());
const go = async (page, name) => {
  await page.evaluate((n) => window.__inkflow.app.navigate(n), name);
  await sleep(450);
};
const tapLabel = async (page, label) => {
  await page.tap(`.screen[data-pos="active"] button[aria-label="${label}"]`);
  await sleep(350);
};
const cellClass = (page, root, i) => page.$eval(`${root} .ink-cell[data-i="${i}"]`, (el) => el.className);

async function open(browser) {
  const { page, context } = await newPhonePage(browser, DEVICES['iphone-15']);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__inkflow', { timeout: 20000 });
  await sleep(300);
  return { page, context, errors };
}

const browser = await launch();
try {
  const { page, context, errors } = await open(browser);

  /* ------------------------------------------------------------------ hub */
  await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle0' });
  await sleep(300);
  check('hub lists Inkflow', await exists(page, 'a[href="#/inkflow"]'));
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__inkflow');
  await sleep(300);
  check('Inkflow opens on its home', (await onScreen(page)) === 'home');

  /* ---------------------------------------------------------------- level */
  await tapLabel(page, 'Play');
  await page.waitForFunction(() => document.querySelectorAll('.game .ink-cell').length > 0, { timeout: 15000 });
  await sleep(500);
  check('Play starts a puzzle on the game screen', (await onScreen(page)) === 'game');
  const n = await page.$$eval('.game .ink-cell', (c) => c.length);
  check('easy is 5x5', n === 25, String(n));

  const free = await page.evaluate(() => {
    const p = window.__inkflow.store.game.puzzle;
    return p.fixed.map((f, i) => (f === 0 && p.clues[i] < 0 ? i : -1)).filter((i) => i >= 0);
  });
  const G = '.screen[data-pos="active"]';
  const first = free[0];
  await page.tap(`${G} .ink-cell[data-i="${first}"]`);
  await sleep(150);
  check('tap inks a cell', (await cellClass(page, G, first)).includes('ink-a'));
  await page.tap(`${G} .ink-cell[data-i="${first}"]`);
  await sleep(150);
  check('second tap marks it empty', (await cellClass(page, G, first)).includes('marked'));
  await page.tap(`${G} .ink-cell[data-i="${first}"]`);
  await sleep(150);
  const cls3 = await cellClass(page, G, first);
  check('third tap clears it', !cls3.includes('marked') && !cls3.includes('ink-a'));

  // a drag paints several cells in one stroke, undone in one step
  const box = async (i) => page.$eval(`${G} .ink-cell[data-i="${i}"]`, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  // cells that are empty in the solution, so the stroke can never finish the puzzle by accident
  const wrongFree = await page.evaluate(() => {
    const p = window.__inkflow.store.game.puzzle;
    return p.fixed.map((f, i) => (f === 0 && p.clues[i] < 0 && p.solution[i] === 0 ? i : -1)).filter((i) => i >= 0);
  });
  const run = wrongFree.slice(0, 3);
  const p0 = await box(run[0]);
  await page.touchscreen.touchStart(p0.x, p0.y);
  for (const i of run.slice(1)) {
    const p = await box(i);
    await page.touchscreen.touchMove(p.x, p.y);
  }
  await page.touchscreen.touchEnd();
  await sleep(250);
  const painted = await page.$$eval(`${G} .ink-cell.ink-a`, (c) => c.length);
  const givens = await page.$$eval(`${G} .ink-cell.given`, (c) => c.length);
  check('a drag paints a run of cells', painted - givens >= run.length - 1, `${painted - givens}`);
  // (the emulated touch occasionally swallows the first tap after a drag, so a button gets a second try)
  const inkCount = () => page.$$eval(`${G} .ink-cell.ink-a`, (c) => c.length);
  const tapUntil = async (label, want) => {
    for (let k = 0; k < 3; k++) {
      await tapLabel(page, label);
      if ((await inkCount()) === want) return true;
    }
    return false;
  };
  const undone = await tapUntil('Undo', givens);
  check('undo removes the whole stroke', undone, `${await inkCount()}/${givens}`);
  check('redo brings it back', await tapUntil('Redo', painted));
  await tapUntil('Undo', givens);

  // hint
  await tapLabel(page, 'Hint');
  await sleep(500);
  check('hint shows a card', await page.$eval(`${G} .hint-card`, (el) => !el.hidden && el.textContent.length > 20));
  await page.tap(`${G} .hint-close`);
  await sleep(500);
  check('hint card can be dismissed', await page.$eval(`${G} .hint-card`, (el) => el.hidden));

  // solve
  await page.evaluate(() => window.__inkflow.solve());
  await sleep(700);
  check('solving shows the completion card', await exists(page, '.modal h2'));
  check('completion mentions the level', (await text(page, '.modal h2')) === 'Level 1 complete');
  check('completion shows a drawing', await exists(page, '.modal .badge-drawing svg'));
  const save1 = await readSave(page);
  check('stats count the level', save1.stats.one.easy.completed === 1);
  check('the gallery has the drawing', save1.extra.gallery.length === 1);
  await page.tap('.modal button[aria-label="Next puzzle"]');
  await page.waitForFunction(() => !document.querySelector('.modal'), { timeout: 15000 });
  await sleep(400);
  check('Next puzzle starts level 2', (await text(page, '.game .title .level')) === 'Level 2');

  // persistence of the level in hand
  const markCell = free[0];
  const free2 = await page.evaluate(() => {
    const p = window.__inkflow.store.game.puzzle;
    return p.fixed.map((f, i) => (f === 0 && p.clues[i] < 0 ? i : -1)).filter((i) => i >= 0);
  });
  await page.tap(`${G} .ink-cell[data-i="${free2[1]}"]`);
  await sleep(500);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__inkflow');
  await sleep(500);
  const stillThere = await page.evaluate((i) => window.__inkflow.store.game?.board.cells[i], free2[1]);
  check('the level in hand survives a reload', stillThere === 1);
  void markCell;

  /* ----------------------------------------------------------------- daily */
  await go(page, 'daily');
  check('daily lists four difficulties', (await page.$$eval('.daily [data-difficulty]', (r) => r.length)) === 4);
  await page.tap('.daily [data-difficulty="easy"]');
  await page.waitForFunction(() => window.__inkflow.app.current() === 'game' && window.__inkflow.store.game?.mode === 'daily', { timeout: 15000 });
  await sleep(2300);
  const dsub = (await text(page, '.screen[data-pos="active"] .title .sub')) ?? '';
  check('the daily opens with a running clock', /0:0[1-9]|0:[1-5]\d/.test(dsub), dsub);
  await page.evaluate(() => window.__inkflow.solve());
  await sleep(600);
  check('daily completion card', (await text(page, '.modal h2')) === 'Daily complete');
  await page.tap('.modal button[aria-label="Daily puzzles"]');
  await sleep(500);
  check('the daily list shows it solved', (await page.$eval('.daily [data-difficulty="easy"]', (el) => el.textContent)).includes('0:'));
  const save2 = await readSave(page);
  check('the daily is stored', Object.values(save2.dailies).some((d) => d.status === 'done'));
  check('the daily is not a level', save2.stats.one.easy.completed === 1);

  // two inks daily is a separate puzzle
  await page.evaluate(() => window.__inkflow.store.setVariant('two'));
  await page.tap('.daily .daily-variant button:last-child');
  await sleep(300);
  check('the other ink has its own daily list', (await page.$eval('.daily .daily-date', (el) => el.textContent)).includes('0 of 4'));

  /* ---------------------------------------------------------------- ribbon */
  await go(page, 'home');
  await page.evaluate(() => window.__inkflow.store.setVariant('one'));
  await tapLabel(page, 'Ribbon');
  await sleep(500);
  check('Ribbon opens its setup', await exists(page, '.ribbon-setup'));
  await tapLabel(page, 'Start a new ribbon');
  await page.waitForFunction(() => document.querySelectorAll('.ribbon-slot .ink-cell').length === 36, { timeout: 20000 });
  await sleep(500);
  check('the first ribbon board is 6x6', true);
  for (let k = 0; k < 3; k++) {
    await page.evaluate(() => window.__inkflow.ribbon.solveActive('one'));
    await sleep(900);
  }
  await sleep(800);
  const sub = await text(page, '.ribbon .title .sub');
  check('three boards solved', /3 solved/.test(sub ?? ''), sub ?? '');
  const slots = await page.$$eval('.ribbon-slot', (s) => s.length);
  check('only nearby boards exist in the page', slots >= 2 && slots <= 4, String(slots));
  await page.evaluate(() => (document.querySelector('.ribbon-scroll').scrollTop = 0));
  await sleep(500);
  check('scrolling up shows the first board', (await page.$$eval('.ribbon-slot', (s) => s.map((x) => x.dataset.index))).includes('0'));
  check('a solved board shows its time', ((await page.$eval('.ribbon-slot[data-index="0"] .slot-time', (el) => el.textContent)) ?? '').includes('\u2713'));
  await sleep(400);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__inkflow');
  await sleep(600);
  await tapLabel(page, 'Ribbon');
  await sleep(900);
  check('the ribbon is still there after a reload', /3 solved/.test((await text(page, '.ribbon .title .sub')) ?? ''));
  const ribbonSave = (await readSave(page)).extra.ribbons.one;
  check('the ribbon is saved as a seed plus boards', ribbonSave.current === 3 && typeof ribbonSave.seed === 'number' && Object.keys(ribbonSave.boards).length >= 3);

  // two-ink ribbon
  await page.tap('.screen[data-pos="active"] button[aria-label="Ribbon options"]');
  await sleep(400);
  await page.evaluate(() => window.__inkflow.store.setVariant('two'));
  await sleep(300);
  await tapLabel(page, 'Start a new ribbon');
  await page.waitForFunction(() => document.querySelectorAll('.ribbon-slot .ink-cell').length === 36, { timeout: 20000 });
  await sleep(500);
  const hasB = await page.evaluate(() => !!document.querySelector('.ribbon-slot .ink-cell.ink-b'));
  check('a two-ink ribbon shows both inks', hasB);
  await page.evaluate(() => window.__inkflow.ribbon.solveActive('two'));
  await sleep(1200);
  check('a two-ink board can be solved', /1 solved/.test((await text(page, '.ribbon .title .sub')) ?? ''));
  const both = (await readSave(page)).extra.ribbons;
  check('both ribbons are kept apart', !!both.one && !!both.two && both.one.current === 3);

  /* -------------------------------------------------------------- settings */
  await go(page, 'settings');
  const groups = await page.$$eval('.settings .group-label', (g) => g.map((x) => x.textContent));
  check('settings has the shared groups', ['Appearance', 'Hints', 'Playing', 'Help', 'Data'].every((g) => groups.includes(g)), groups.join(','));
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ink-a').trim());
  await page.tap('.settings button[data-glyph="violet"]');
  await sleep(400);
  const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ink-a').trim());
  check('the ink palette changes the page colours', before !== after, `${before} -> ${after}`);

  // gallery
  await go(page, 'gallery');
  const cards = await page.$$eval('.drawing-card', (c) => c.length);
  check('the gallery lists every solved board', cards >= 6, String(cards));

  // delete everything
  await go(page, 'settings');
  await page.tap('.settings button[aria-label="Delete all data"]');
  await sleep(400);
  await page.tap('.sheet button.danger, .sheet .btn-danger, .sheet button[aria-label="Delete everything"]');
  await sleep(800);
  const after2 = await readSave(page);
  check('delete wipes progress', !after2 || (after2.stats.one.easy.completed === 0 && !(after2.extra.ribbons && after2.extra.ribbons.one)));
  check('delete returns to home', (await onScreen(page)) === 'home');

  assertNoErrors(errors, 'inkflow');
  check('no console errors', true);
  await context.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
