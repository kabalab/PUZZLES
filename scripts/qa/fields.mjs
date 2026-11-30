/**
 * Fields end-to-end: drives the real interface with touch, like a player.
 *
 *   node scripts/qa/fields.mjs        # against `vite dev` (uses the dev tools to fill in solutions)
 */
import { assertNoErrors, DEVICES, launch, newPhonePage, shot, sleep } from './engine.mjs';

const URL = 'http://127.0.0.1:5173/#/fields';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}

const SAVE = 'fields.save.v1';
const readSave = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), SAVE);
const text = (page, sel) => page.$eval(sel, (el) => el.textContent.trim()).catch(() => null);
const exists = async (page, sel) => !!(await page.$(sel));
const onScreen = (page) => page.evaluate(() => window.__fields.app.current());
const go = async (page, name) => {
  await page.evaluate((n) => window.__fields.app.navigate(n), name);
  await sleep(450);
};
const tapLabel = async (page, label) => {
  await page.tap(`.screen[data-pos="active"] button[aria-label="${label}"]`);
  await sleep(350);
};
const G = '.screen[data-pos="active"]';
const cellClass = (page, i) => page.$eval(`${G} .fld-cell[data-i="${i}"]`, (el) => el.className);

async function open(browser) {
  const { page, context } = await newPhonePage(browser, DEVICES['iphone-15']);
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__fields', { timeout: 20000 });
  await sleep(300);
  return { page, context, errors };
}

const browser = await launch();
try {
  const { page, context, errors } = await open(browser);

  /* ------------------------------------------------------------------ hub */
  await page.goto('http://127.0.0.1:5173/#/', { waitUntil: 'networkidle0' });
  await sleep(300);
  check('hub lists Fields', await exists(page, 'a[href="#/fields"]'));
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__fields');
  await sleep(300);
  check('Fields opens on its home', (await onScreen(page)) === 'home');
  check('home has no variant picker (one style)', !(await exists(page, '.home [data-variant]')));
  await shot(page, 'fields-home');

  /* ---------------------------------------------------------------- level */
  await tapLabel(page, 'Play');
  await page.waitForFunction(() => document.querySelectorAll('.game .fld-cell').length > 0, { timeout: 15000 });
  await sleep(500);
  check('Play starts a puzzle on the game screen', (await onScreen(page)) === 'game');
  const n = await page.$$eval('.game .fld-cell', (c) => c.length);
  check('easy is 5x5', n === 25, String(n));
  const numbers = await page.$$eval(`${G} .fld-cell .clue-num`, (c) => c.filter((x) => x.textContent).length);
  check('the numbers are drawn', numbers >= 4, String(numbers));
  await shot(page, 'fields-easy');

  const free = await page.evaluate(() => {
    const p = window.__fields.store.game.puzzle;
    return p.given.map((g, i) => (g === 0 ? i : -1)).filter((i) => i >= 0);
  });
  const first = free[0];
  await page.tap(`${G} .fld-cell[data-i="${first}"]`);
  await sleep(150);
  check('tap makes a cell light', (await cellClass(page, first)).includes('f-light'));
  await page.tap(`${G} .fld-cell[data-i="${first}"]`);
  await sleep(150);
  check('second tap makes it shadow', (await cellClass(page, first)).includes('f-shadow'));
  await page.tap(`${G} .fld-cell[data-i="${first}"]`);
  await sleep(150);
  const cls3 = await cellClass(page, first);
  check('third tap clears it', !cls3.includes('f-shadow') && !cls3.includes('f-light'));

  // a locked cell cannot be changed
  const lockedCell = await page.evaluate(() => window.__fields.store.game.puzzle.given.findIndex((g) => g !== 0));
  const lockedBefore = await cellClass(page, lockedCell);
  await page.tap(`${G} .fld-cell[data-i="${lockedCell}"]`);
  await sleep(200);
  check('a given cell is locked', (await cellClass(page, lockedCell)).split(' ').filter((c) => c.startsWith('f-')).join() === lockedBefore.split(' ').filter((c) => c.startsWith('f-')).join());

  // a drag paints several cells in one stroke, undone in one step
  const box = async (i) =>
    page.$eval(`${G} .fld-cell[data-i="${i}"]`, (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
  const run = free.slice(0, 3);
  const p0 = await box(run[0]);
  await page.touchscreen.touchStart(p0.x, p0.y);
  for (const i of run.slice(1)) {
    const p = await box(i);
    await page.touchscreen.touchMove(p.x, p.y);
  }
  await page.touchscreen.touchEnd();
  await sleep(250);
  const lit = () => page.$$eval(`${G} .fld-cell.f-light`, (c) => c.length);
  const givenLight = await page.evaluate(() => window.__fields.store.game.puzzle.given.filter((g) => g === 1).length);
  check('a drag paints a run of cells', (await lit()) - givenLight === run.length, `${(await lit()) - givenLight}`);
  const tapUntil = async (label, want) => {
    for (let k = 0; k < 3; k++) {
      await tapLabel(page, label);
      if ((await lit()) === want) return true;
    }
    return false;
  };
  check('undo removes the whole stroke', await tapUntil('Undo', givenLight), `${await lit()}/${givenLight}`);
  check('redo brings it back', await tapUntil('Redo', givenLight + run.length));
  await tapUntil('Undo', givenLight);

  // hint
  await tapLabel(page, 'Hint');
  await sleep(500);
  check('hint shows a card', await page.$eval(`${G} .hint-card`, (el) => !el.hidden && el.textContent.length > 20));
  check('hint dims the other cells and marks a target', (await page.$$eval(`${G} .fld-cell.target`, (c) => c.length)) === 1 && (await page.$$eval(`${G} .fld-cell.dim`, (c) => c.length)) > 3);
  await shot(page, 'fields-hint');
  await page.tap(`${G} .hint-close`);
  await sleep(500);
  check('hint card can be dismissed', await page.$eval(`${G} .hint-card`, (el) => el.hidden));

  // a wrong colour gets a warning
  const wrongCell = free[free.length - 1];
  await page.evaluate(
    (i) => {
      const g = window.__fields.store.game;
      const cells = g.board.cells.slice();
      cells[i] = g.puzzle.solution[i] === 1 ? 2 : 1;
      window.__fields.store.commit({ cells });
    },
    wrongCell,
  );
  await sleep(300);
  await tapLabel(page, 'Hint');
  await sleep(500);
  check('a wrong colour is warned about first', await page.$eval(`${G} .hint-card`, (el) => !el.hidden && /wrong|breaks/i.test(el.textContent)));
  await page.tap(`${G} .hint-close`);
  await sleep(300);
  await page.evaluate(() => window.__fields.store.undo());
  await sleep(200);

  // solve
  await page.evaluate(() => window.__fields.solve());
  await sleep(700);
  check('solving shows the completion card', await exists(page, '.modal h2'));
  check('completion mentions the level', (await text(page, '.modal h2')) === 'Level 1 complete');
  check('completion shows the board picture', await exists(page, '.modal .badge-fields svg'));
  await shot(page, 'fields-complete');
  const save1 = await readSave(page);
  const statsKey = Object.keys(save1.stats)[0];
  check('stats count the level', save1.stats[statsKey].easy.completed === 1, statsKey);
  await page.tap('.modal button[aria-label="Next puzzle"]');
  await page.waitForFunction(() => !document.querySelector('.modal'), { timeout: 15000 });
  await sleep(400);
  check('Next puzzle starts level 2', (await text(page, '.game .title .level')) === 'Level 2');

  // persistence of the level in hand
  const free2 = await page.evaluate(() => {
    const p = window.__fields.store.game.puzzle;
    return p.given.map((g, i) => (g === 0 ? i : -1)).filter((i) => i >= 0);
  });
  await page.tap(`${G} .fld-cell[data-i="${free2[1]}"]`);
  await sleep(500);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__fields');
  await sleep(500);
  const stillThere = await page.evaluate((i) => window.__fields.store.game?.board.cells[i], free2[1]);
  check('the level in hand survives a reload', stillThere === 1);

  /* ------------------------------------------------------- bigger boards */
  for (const [d, size] of [
    ['medium', 6],
    ['hard', 8],
    ['expert', 9],
  ]) {
    await page.evaluate((dd) => window.__fields.start(dd, 4242, 'classic'), d);
    await page.waitForFunction((nn) => document.querySelectorAll('.game .fld-cell').length === nn * nn, { timeout: 25000 }, size);
    await sleep(300);
    check(`${d} is ${size}x${size}`, true);
    if (d === 'expert') await shot(page, 'fields-expert');
  }

  /* ----------------------------------------------------------------- daily */
  await go(page, 'daily');
  check('daily lists four difficulties', (await page.$$eval('.daily [data-difficulty]', (r) => r.length)) === 4);
  await page.tap('.daily [data-difficulty="easy"]');
  await page.waitForFunction(() => window.__fields.app.current() === 'game' && window.__fields.store.game?.mode === 'daily', { timeout: 15000 });
  await sleep(2300);
  const dsub = (await text(page, '.screen[data-pos="active"] .title .sub')) ?? '';
  check('the daily opens with a running clock', /0:0[1-9]|0:[1-5]\d/.test(dsub), dsub);
  await page.evaluate(() => window.__fields.solve());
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
  check('settings has the colours group', groups.includes('Colours'), groups.join(','));
  const before = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fld-shadow').trim());
  await page.tap('.settings button[data-glyph="meadow"]');
  await sleep(400);
  const after = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fld-shadow').trim());
  check('the palette changes the page colours', before !== after, `${before} -> ${after}`);
  // the assist switch exists and works: surround a finished field
  check('the assist switch is named for Fields', (await page.$$eval('.settings .row, .settings label', (r) => r.some((x) => /Surround finished fields/.test(x.textContent)))) === true);

  // delete everything
  await page.tap('.settings button[aria-label="Delete all data"]');
  await sleep(400);
  await page.tap('.sheet button.danger, .sheet .btn-danger, .sheet button[aria-label="Delete everything"]');
  await sleep(800);
  const after2 = await readSave(page);
  check('delete wipes progress', !after2 || Object.values(after2.stats).every((v) => Object.values(v).every((s) => s.completed === 0)));
  check('delete returns to home', (await onScreen(page)) === 'home');

  assertNoErrors(errors, 'fields');
  check('no console errors', true);
  await context.close();
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
