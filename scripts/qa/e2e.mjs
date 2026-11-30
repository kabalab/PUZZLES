/**
 * End-to-end gameplay tests. They drive the real interface in a headless browser using touch
 * taps, exactly like a player, and assert on what is on screen and what is stored.
 *
 *   node scripts/qa/e2e.mjs            # against `vite dev` (uses the dev tools for seeded puzzles)
 *   node scripts/qa/e2e.mjs --prod     # against `vite preview` (production bundle, UI only)
 */
import { assertNoErrors, ENGINE, launch, newPhonePage, openApp, sleep, tapButton, tapCell } from './engine.mjs';

const PROD = process.argv.includes('--prod');
const URL = PROD ? 'http://127.0.0.1:4173/#/kings' : 'http://127.0.0.1:5173/#/kings';
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}

/* ------------------------------------------------------------------ helpers */

const SAVE_KEY = 'kings.save.v1';
const readSave = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), SAVE_KEY);

const ACTIVE = '.screen[data-pos="active"]';

/** Solution cells of the puzzle on screen: from the dev tools, or (production) from the saved game. */
async function solutionOf(page) {
  if (!PROD) return page.evaluate(() => window.__kings.solution());
  const save = await readSave(page);
  const { n, solution } = save.game.puzzle;
  return solution.map((c, r) => r * n + c);
}

const cell = (page, i) =>
  page.$eval(`.board .cell[data-i="${i}"]`, (el) => ({
    king: !!el.querySelector('.king'),
    mark: !!el.querySelector('.mark'),
    locked: !!el.querySelector('.lock-badge'),
    cls: el.className,
    label: el.getAttribute('aria-label'),
  }));

const boardSize = (page) => page.$$eval('.board .cell', (cells) => cells.length);
const kingCells = (page) =>
  page.$$eval('.board .cell', (cells) => cells.map((c, i) => (c.querySelector('.king') ? i : -1)).filter((i) => i >= 0));
const text = (page, selector) => page.$eval(selector, (el) => el.textContent.trim());
const exists = async (page, selector) => !!(await page.$(selector));
const visible = (page, selector) =>
  page
    .$eval(selector, (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.hidden;
    })
    .catch(() => false);
const rect = (page, selector) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, top: r.top, bottom: r.bottom };
  });

/** Pick a difficulty on whichever screen is showing its Difficulty control (Home or Custom). */
async function pickSegment(page, value) {
  await page.tap(`${ACTIVE} .segmented[aria-label="Difficulty"] button[data-value="${value}"]`);
  await sleep(350);
}
const SLIDER = `${ACTIVE} input[aria-label="Board size"]`;
/** The board size on the Custom screen is a slider: here, moved by keyboard (Home, then Right). */
async function pickSize(page, n) {
  await page.focus(SLIDER);
  await page.keyboard.press('Home');
  for (let i = 5; i < n; i++) await page.keyboard.press('ArrowRight');
  await sleep(250);
}
const sliderValue = (page) => page.$eval(SLIDER, (el) => Number(el.value));
/** Where the slider's thumb is (centre, in screen pixels) when it shows size `n`; the thumb is 32px wide. */
async function thumbAt(page, n) {
  const r = await rect(page, SLIDER);
  return { x: r.x + 16 + ((n - 5) / 10) * (r.w - 32), y: r.y + r.h / 2 };
}
const selectedSegment = (page, label) =>
  page.$eval(`${ACTIVE} .segmented[aria-label="${label}"] button[aria-checked="true"]`, (b) => b.dataset.value);

/** Start a numbered level. Production has no dev tools, so it picks the difficulty and taps Play. */
async function startGame(page, difficulty = 'easy', seed = 1) {
  if (PROD) {
    if ((await selectedSegment(page, 'Difficulty')) !== difficulty) await pickSegment(page, difficulty);
    await page.tap('button[aria-label="Play"]');
    await page.waitForSelector('.board .cell', { timeout: 30000 });
  } else {
    await page.evaluate((d, s) => window.__kings.start(d, s), difficulty, seed);
    await page.waitForSelector('.board .cell');
  }
  await sleep(550);
}

/** Start a custom puzzle through the real screens (Home > Custom game > choices > Start). */
async function startCustom(page, difficulty, size) {
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  await pickSegment(page, difficulty);
  await pickSize(page, size);
  await page.tap('button[aria-label="Start custom game"]');
  // a plain expression (not a function with arguments) so it means the same in both browser drivers
  await page.waitForFunction(
    `document.querySelectorAll('.board .cell').length === ${size * size} && !!document.querySelector('.screen[data-pos="active"].game')`,
    { timeout: 30000 },
  );
  await sleep(600);
}

/*
 * A tap on a cell followed within a third of a second by another on the same cell is a double
 * tap (a king). So that a test never makes one by accident, `tap` waits until the previous tap
 * on the same cell is old enough, unless it is meant to be the quick second tap.
 */
let lastTap = { cell: -1, at: 0 };
async function tap(page, i, { quick = false } = {}) {
  if (!quick && lastTap.cell === i) await sleep(Math.max(0, 420 - (Date.now() - lastTap.at)));
  await tapCell(page, i);
  lastTap = { cell: i, at: Date.now() };
}

/** Two quick taps: a king. (Back to back, with nothing in between that could slow the second tap.) */
async function doubleTap(page, i) {
  await tap(page, i);
  await tap(page, i, { quick: true });
}

/** Place a king with real taps: two quick ones. If the machine was slow and it did not take, try again. */
async function placeKing(page, i) {
  for (let t = 0; t < 3; t++) {
    const c = await cell(page, i);
    if (c.king) return;
    await doubleTap(page, i);
  }
}

/** Take whatever is on a cell away with a real tap (one tap clears an X or a king). */
async function clearCell(page, i) {
  for (let t = 0; t < 3; t++) {
    const c = await cell(page, i);
    if (!c.king && !c.mark) return;
    await tap(page, i);
    await sleep(400); // a separate tap, never the second half of a double tap
  }
}

/** Where a cell is on screen (its centre). */
const centerOf = (page, i) =>
  page.$eval(`.board .cell[data-i="${i}"]`, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });

/** Press on one cell, slide to another along a straight line, lift (mouse: the same code path as a finger). */
async function dragCells(page, from, to, steps = 14) {
  const a = await centerOf(page, from);
  const b = await centerOf(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps });
  await page.mouse.up();
  await sleep(120);
}

/** What is on every cell, read from the screen: 0 empty, 1 X, 2 king. */
const cellStates = (page) =>
  page.$$eval('.board .cell', (cells) => cells.map((c) => (c.querySelector('.king') ? '2' : c.querySelector('.mark') ? '1' : '0')).join(''));

async function solveWithTaps(page) {
  for (const i of await solutionOf(page)) await placeKing(page, i);
}

async function goHome(page) {
  await tapButton(page, 'Back to home');
  await sleep(500);
}

/** The values on the Home statistics card: [completed, no hints] of the selected difficulty. */
async function statCard(page) {
  return page.$$eval(`${ACTIVE} .stat-card .value`, (els) => els.map((e) => e.textContent.trim()));
}
const statCell = (page, key) => text(page, `${ACTIVE} [data-stat="${key}"]`);
// the visible text (the hidden "In progress" chip is not part of it)
const levelLine = (page) => page.$eval(`${ACTIVE} .level-line`, (el) => el.innerText.trim());
const headerLevel = (page) => text(page, `${ACTIVE} .title .level`);
const headerSub = (page) => text(page, `${ACTIVE} .title .sub`);

/** Text of the top-most open sheet (a confirmation can be stacked over the menu sheet). */
const sheetText = (page) =>
  page.evaluate(() => {
    const sheets = [...document.querySelectorAll('.layer.open .sheet')];
    return sheets.length ? sheets[sheets.length - 1].textContent : '';
  });

const hintShown = (page) => visible(page, '.hint-card.show');
const hintText = (page) => text(page, '.hint-card p');

/* ---------------------------------------------------------------- scenarios */

async function placementAndRemoval(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 21);
  const n = Math.sqrt(await boardSize(page));
  const sol = new Set(await solutionOf(page));
  const c = [...Array(n * n).keys()].find((i) => !sol.has(i));

  // the game screen is only the board and its three buttons
  const buttons = await page.$$eval(`${ACTIVE} .actions button`, (els) => els.map((e) => e.getAttribute('aria-label')));
  check('the buttons are Hint, Reveal and Restart', buttons.join(',') === 'Hint,Reveal,Restart', buttons.join(','));
  check('there is no Check button', !(await exists(page, 'button[aria-label="Check"]')));
  check('there is no hint area while idle', !(await visible(page, '.hint-card')) && !(await visible(page, '.toast')) && !(await exists(page, '.message')));

  let info = await cell(page, c);
  check('a fresh cell is empty', !info.king && !info.mark && /empty/.test(info.label), info.label);

  // one tap: an X
  await tap(page, c);
  info = await cell(page, c);
  check('one tap puts an X', info.mark && !info.king, info.label);
  check('the tapped cell shows a selection ring', /selected/.test(info.cls));
  await sleep(450);
  await tap(page, c);
  info = await cell(page, c);
  check('another, slower tap takes the X away', !info.mark && !info.king);

  // two quick taps: a king, straight from an empty cell
  await sleep(450);
  await doubleTap(page, c);
  info = await cell(page, c);
  check('two quick taps make a king', info.king && !info.mark && /king/.test(info.label), info.label);
  await sleep(450);
  await tap(page, c);
  info = await cell(page, c);
  check('one tap on a king takes it off', !info.king && !info.mark);

  // two quick taps on a cell that already has an X
  await sleep(450);
  await tap(page, c);
  check('(an X to start with)', (await cell(page, c)).mark);
  await sleep(450);
  await doubleTap(page, c);
  info = await cell(page, c);
  check('two quick taps turn an X into a king too', info.king && !info.mark);
  await sleep(450);
  await tap(page, c);

  // two kings on the board, then one taken away
  const d = [...Array(n * n).keys()].filter((i) => !sol.has(i))[5];
  await placeKing(page, c);
  await placeKing(page, d);
  check('two kings can be on the board', (await kingCells(page)).length === 2);
  await sleep(450);
  await tap(page, c);
  check('a king can be taken away again', !(await cell(page, c)).king && (await kingCells(page)).length === 1);
  check('playing never opens a message area', !(await visible(page, '.hint-card')) && !(await visible(page, '.toast')));
  assertNoErrors(errors, 'placement');
}

async function dragging(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 21);
  const n = Math.sqrt(await boardSize(page));
  const row = (r) => (state) => state.slice(r * n, (r + 1) * n);
  const row0 = row(0);

  // press an empty cell and drag along the first row: X on every cell it crosses
  await dragCells(page, 0, n - 1);
  check('dragging from an empty cell puts an X on every cell it crosses', row0(await cellStates(page)) === '1'.repeat(n), row0(await cellStates(page)));
  check('and nothing outside the row', (await cellStates(page)).slice(n) === '0'.repeat(n * n - n));
  check('a drag opens no message', !(await visible(page, '.hint-card')) && !(await visible(page, '.toast')));

  // a king in the middle of the row survives a drag in either direction
  await sleep(450);
  const mid = Math.floor(n / 2);
  await placeKing(page, mid);
  check('(a king in the middle of the row)', (await cell(page, mid)).king);
  await sleep(450);
  await dragCells(page, n - 1, 0); // from an X at the far end, back across the row: clears X
  let state = row0(await cellStates(page));
  check('dragging from an X clears the X it crosses', state.replace('2', '') === '0'.repeat(n - 1), state);
  check('and leaves the king where it is', state[mid] === '2', state);

  // from an empty cell across the king: X around it, the king untouched
  await sleep(450);
  await dragCells(page, 0, n - 1);
  state = row0(await cellStates(page));
  check('dragging over a king puts X around it and leaves it alone', state[mid] === '2' && state.replace('2', '') === '1'.repeat(n - 1), state);

  // a drag that starts on the king does nothing at all
  await sleep(450);
  const before = await cellStates(page);
  await dragCells(page, mid, mid + 1 < n ? mid + 1 : mid - 1);
  check('a drag that starts on a king changes nothing, not even the king', (await cellStates(page)) === before, `${before} -> ${await cellStates(page)}`);

  // a vertical drag crosses the right cells too
  await sleep(450);
  await dragCells(page, n * 2, n * (n - 1)); // down the first column, from row 3 to the last row
  state = await cellStates(page);
  const column = Array.from({ length: n }, (_, r) => state[r * n]).join('');
  check('a vertical drag marks the cells straight down the column', column.slice(2) === '1'.repeat(n - 2), column);

  // an X placed by dragging is a real X: it survives closing the app
  await sleep(400);
  const marked = await cellStates(page);
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  await page.tap('button[aria-label="Play"]');
  await page.waitForSelector('.board .cell');
  await sleep(600);
  check('what a drag did is saved, and comes back after reopening', (await cellStates(page)) === marked, `${marked} -> ${await cellStates(page)}`);

  // a real touch, not only a mouse (the browser's touch driver can drag in Chromium)
  if (ENGINE === 'chromium') {
    await sleep(450);
    const a = await centerOf(page, n); // the second row, which nothing has touched yet
    const b = await centerOf(page, 2 * n - 1);
    await page.touchscreen.touchStart(a.x, a.y);
    for (let i = 1; i <= 12; i++) await page.touchscreen.touchMove(a.x + ((b.x - a.x) * i) / 12, a.y);
    await page.touchscreen.touchEnd();
    await sleep(150);
    const second = row(1)(await cellStates(page));
    check('a finger (touch) drags the same way', second === '1'.repeat(n), second);
  }
  assertNoErrors(errors, 'dragging');
}

async function conflictsAreLive(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'medium', 5);
  const n = Math.sqrt(await boardSize(page));
  const at = (r, c) => r * n + c;

  // same row: outlined as soon as it happens, without any button
  await placeKing(page, at(2, 0));
  await placeKing(page, at(2, 4));
  check('two kings in a row are flagged as conflicts', /conflict/.test((await cell(page, at(2, 0))).cls) && /conflict/.test((await cell(page, at(2, 4))).cls));
  check('nothing pops up by itself', !(await visible(page, '.hint-card')) && !(await visible(page, '.toast')));
  await tapButton(page, 'Hint');
  await sleep(450);
  const tone = await page.$eval('.hint-card', (m) => m.dataset.tone);
  check('the Hint button names the broken rule', tone === 'warn' && /has 2 kings/.test(await hintText(page)), await hintText(page));
  await page.tap('.hint-card'); // dismiss (the card covers the buttons while it shows)
  await sleep(500);
  check('tapping the card dismisses it', !(await visible(page, '.hint-card')));
  await clearCell(page, at(2, 4));
  check('removing the offender clears the conflict', !/conflict/.test((await cell(page, at(2, 0))).cls));
  await clearCell(page, at(2, 0));

  // touching diagonally
  await placeKing(page, at(0, 0));
  await placeKing(page, at(1, 1));
  check('diagonal neighbours are flagged', /conflict/.test((await cell(page, at(0, 0))).cls) && /conflict/.test((await cell(page, at(1, 1))).cls));
  await page.tap('button[aria-label="Restart"]');
  await sleep(350);
  await page.tap('.layer.open .btn-danger');
  await sleep(450);
  check('Restart (after confirming) clears the board', (await kingCells(page)).length === 0);

  // same column
  await placeKing(page, at(0, 3));
  await placeKing(page, at(4, 3));
  check('two kings in a column are flagged', /conflict/.test((await cell(page, at(0, 3))).cls));
  assertNoErrors(errors, 'conflicts');
}

async function completionAndStats(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });

  // the Home card shows only the numbers of the selected difficulty, not which difficulty it is
  const labels = await page.$$eval(`${ACTIVE} .stat-card .label`, (els) => els.map((e) => e.textContent.trim()));
  check('the Home card has two columns: Completed and No hints', labels.join('|') === 'Completed|No hints', labels.join('|'));
  check('and no longer names the difficulty', !/difficulty/i.test(await text(page, `${ACTIVE} .stat-card`)));

  await startGame(page, 'easy', 33);
  check('the level counter starts at 1', (await headerLevel(page)) === 'Level 1');
  await solveWithTaps(page);
  await sleep(700);
  check('solving shows the completion card', await visible(page, '.modal'));
  check('the card names the level', /Level 1 complete/.test(await text(page, '.modal')));
  check('a hint-free solve says so', /No hints used/.test(await text(page, '.modal')));
  await page.tap('.modal .btn-quiet');
  await sleep(550);
  let stats = await statCard(page);
  check('Home shows 1 completed and 1 without hints', stats[0] === '1' && stats[1] === '1', stats.join(' / '));
  check('Home shows the next level', /Level 2/.test(await levelLine(page)));

  // second level, solved after a hint
  await tapButton(page, 'Play');
  await page.waitForSelector('.board .cell');
  await sleep(600);
  check('Play after a win starts level 2', (await headerLevel(page)) === 'Level 2');
  await tapButton(page, 'Hint');
  await sleep(400);
  await solveWithTaps(page);
  await sleep(700);
  check('a hinted solve says so', /little help/.test(await text(page, '.modal')));
  await page.tap('.modal .btn-primary'); // Next level
  await sleep(900);
  check('Next level starts level 3 immediately', (await headerLevel(page)) === 'Level 3');
  await goHome(page);
  stats = await statCard(page);
  check('Home now shows 2 completed and 1 without hints', stats[0] === '2' && stats[1] === '1', stats.join(' / '));
  await page.tap('.stat-card');
  await sleep(550);
  check('the Statistics screen lists Easy: 2 completed, 1 without hints', (await statCell(page, 'easy-completed')) === '2' && (await statCell(page, 'easy-no-hints')) === '1');
  const others = [];
  for (const d of ['medium', 'hard', 'expert']) others.push(await statCell(page, `${d}-completed`), await statCell(page, `${d}-no-hints`));
  check('the other difficulties are still at zero', others.every((v) => v === '0'), others.join(','));
  check('the Total row adds them up', (await statCell(page, 'total-completed')) === '2' && (await statCell(page, 'total-no-hints')) === '1');
  assertNoErrors(errors, 'completion');
}

async function perDifficultyCounters(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });

  await startGame(page, 'easy', 52);
  await solveWithTaps(page);
  await sleep(700);
  await page.tap('.modal .btn-quiet'); // Home
  await sleep(550);
  let stats = await statCard(page);
  check('Easy: 1 completed, 1 without hints', stats.join('/') === '1/1', stats.join('/'));

  // Hard keeps its own count, starting from zero and from level 1
  await pickSegment(page, 'hard');
  stats = await statCard(page);
  check('selecting Hard shows Hard\'s own counters: 0 and 0', stats.join('/') === '0/0', stats.join('/'));
  check('and Hard\'s own level number', /Level 1/.test(await levelLine(page)) && /Hard/.test(await levelLine(page)), await levelLine(page));

  await startGame(page, 'hard', 53);
  check('the Hard level is Level 1', (await headerLevel(page)) === 'Level 1' && /Hard/.test(await headerSub(page)));
  await tapButton(page, 'Hint');
  await sleep(450);
  await solveWithTaps(page);
  await sleep(700);
  check('a hinted Hard solve says so', /little help/.test(await text(page, '.modal')));
  await page.tap('.modal .btn-primary'); // Next level
  await sleep(1400);
  check('Next level is Hard level 2', (await headerLevel(page)) === 'Level 2' && /Hard/.test(await headerSub(page)), `${await headerLevel(page)} / ${await headerSub(page)}`);
  await goHome(page);
  stats = await statCard(page);
  check('Hard: 1 completed, 0 without hints', stats.join('/') === '1/0', stats.join('/'));

  await pickSegment(page, 'easy');
  stats = await statCard(page);
  check('Easy still has its own 1 and 1', stats.join('/') === '1/1', stats.join('/'));
  check('and its own next level, Level 2', /Level 2/.test(await levelLine(page)), await levelLine(page));
  await pickSegment(page, 'medium');
  stats = await statCard(page);
  check('Medium is untouched: 0 and 0, Level 1', stats.join('/') === '0/0' && /Level 1/.test(await levelLine(page)), `${stats.join('/')} ${await levelLine(page)}`);

  const grid = async () => {
    const out = [];
    for (const d of ['easy', 'medium', 'hard', 'expert']) out.push(`${d}:${await statCell(page, `${d}-completed`)}/${await statCell(page, `${d}-no-hints`)}`);
    out.push(`total:${await statCell(page, 'total-completed')}/${await statCell(page, 'total-no-hints')}`);
    return out.join(' ');
  };
  await page.tap('.stat-card');
  await sleep(550);
  const expected = 'easy:1/1 medium:0/0 hard:1/0 expert:0/0 total:2/1';
  check('the Statistics screen shows each difficulty separately', (await grid()) === expected, await grid());

  // all of it is stored, per difficulty
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  const save = await readSave(page);
  const stored = ['easy', 'medium', 'hard', 'expert'].map((d) => `${d}:${save.stats[d].completed}/${save.stats[d].noHints}`).join(' ');
  check('the counters are saved per difficulty', stored === 'easy:1/1 medium:0/0 hard:1/0 expert:0/0', stored);
  await page.tap('.stat-card');
  await sleep(550);
  check('and survive closing and reopening', (await grid()) === expected, await grid());
  assertNoErrors(errors, 'per-difficulty counters');
}

async function hintsBehaviour(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'hard', 4);
  const sol = new Set(await solutionOf(page));
  check('no hint area is shown before asking for a hint', !(await visible(page, '.hint-card')));
  const boardBefore = await rect(page, `${ACTIVE} .board-frame`);

  await tapButton(page, 'Hint');
  await sleep(500);
  const msg = await hintText(page);
  check('the logical hint explains something', (await hintShown(page)) && msg.length > 30, msg.slice(0, 80));
  const boardAfter = await rect(page, `${ACTIVE} .board-frame`);
  const moved = Math.max(Math.abs(boardAfter.x - boardBefore.x), Math.abs(boardAfter.y - boardBefore.y), Math.abs(boardAfter.w - boardBefore.w), Math.abs(boardAfter.h - boardBefore.h));
  check('the board does not move when the hint appears', moved < 0.5, `moved ${moved.toFixed(2)} px`);
  const card = await rect(page, '.hint-card');
  check('the hint card does not cover any cell', card.top >= boardAfter.bottom - 0.5, `card top ${card.top.toFixed(1)}, board bottom ${boardAfter.bottom.toFixed(1)}`);
  check('the board focuses on the hint', await exists(page, '.board.has-hint'));
  const targets = await page.$$eval('.board .cell.target', (els) => els.map((e) => Number(e.dataset.i)));
  check('hint targets are never real kings', targets.every((t) => !sol.has(t)), `targets ${targets}`);
  check('the hint does not place a king', (await kingCells(page)).length === 0);
  const nonDimmed = await page.$$eval('.board .cell:not(.dim)', (els) => els.length);
  const total = await boardSize(page);
  check('the hint highlights some cells and fades the rest', nonDimmed > 0 && nonDimmed < total, `${nonDimmed}/${total} highlighted`);

  // three ways to dismiss it
  await page.tap('.hint-card p');
  await sleep(550);
  check('tapping the card dismisses it', !(await visible(page, '.hint-card')) && !(await exists(page, '.board.has-hint')));
  await tapButton(page, 'Hint');
  await sleep(450);
  await tapButton(page, 'Dismiss hint');
  await sleep(550);
  check('the x dismisses it too', !(await visible(page, '.hint-card')) && !(await exists(page, '.board.has-hint')));
  await tapButton(page, 'Hint');
  await sleep(450);
  await tap(page, [...Array(total).keys()].find((i) => !sol.has(i)));
  await sleep(500);
  check('the hint clears when the player acts', !(await visible(page, '.hint-card')) && !(await exists(page, '.board.has-hint')));
  check('and the buttons are back', await visible(page, 'button[aria-label="Reveal"]'));

  // Reveal King
  const before = await kingCells(page);
  await tapButton(page, 'Reveal');
  await sleep(500);
  const after = await kingCells(page);
  const added = after.filter((i) => !before.includes(i));
  check('Reveal adds exactly one king', added.length === 1, `added ${added}`);
  check('the revealed king is a correct one', added.length === 1 && sol.has(added[0]));
  check('Reveal does not open a message area either', !(await visible(page, '.hint-card')));
  const k = added[0];
  check('the revealed king is marked as locked', (await cell(page, k)).locked);
  await tap(page, k);
  await tap(page, k);
  await tap(page, k);
  check('a revealed king cannot be removed or changed', (await cell(page, k)).king && (await cell(page, k)).locked);
  await tapButton(page, 'Reveal');
  await sleep(450);
  const again = (await kingCells(page)).filter((i) => !after.includes(i));
  check('revealing again gives a different correct king', again.length === 1 && sol.has(again[0]) && again[0] !== k);
  assertNoErrors(errors, 'hints');
}

async function revealRemovesBlockers(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 9);
  const n = Math.sqrt(await boardSize(page));
  const sol = await solutionOf(page);
  // a wrong king in every row, so whatever Reveal picks has something in its way
  for (let r = 0; r < n; r++) {
    const col = sol[r] % n;
    await placeKing(page, r * n + ((col + 1) % n));
  }
  check('there are wrong kings on the board', (await kingCells(page)).length === n);
  await tapButton(page, 'Reveal');
  await sleep(550);
  const toast = await text(page, '.toast');
  check('Reveal says which king it took off', await visible(page, '.toast.show'), toast);
  check('and says it in plain words', /^Took off your king at row \d+, column \d+( and another)?: it was in the way\.$/.test(toast), toast);
  check('the note does not use the hint card', !(await visible(page, '.hint-card')));
  const pointerEvents = await page.$eval('.toast', (el) => getComputedStyle(el).pointerEvents);
  check('the note never blocks a tap', pointerEvents === 'none', pointerEvents);
  const toastBox = await rect(page, '.toast');
  const board = await rect(page, `${ACTIVE} .board-frame`);
  check('the note sits above the board', toastBox.bottom <= board.top + 0.5, `note bottom ${toastBox.bottom.toFixed(1)}, board top ${board.top.toFixed(1)}`);
  await sleep(5200);
  check('and goes away by itself', !(await visible(page, '.toast')));
  assertNoErrors(errors, 'reveal blockers');
}

async function revealSetting(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 8);
  check('Reveal is visible by default', await visible(page, 'button[aria-label="Reveal"]'));
  await goHome(page);
  await page.tap('button[aria-label="Settings"]');
  await sleep(550);
  await page.tap(`${ACTIVE} button[role="switch"][aria-label="Reveal King button"]`);
  await sleep(250);
  await page.tap('button[aria-label="Close settings"]');
  await sleep(550);
  await tapButton(page, 'Play');
  await sleep(500);
  check('turning the setting off hides Reveal King', !(await visible(page, 'button[aria-label="Reveal"]')));
  check('the logical Hint stays available', await visible(page, 'button[aria-label="Hint"]'));
  await tapButton(page, 'Hint');
  await sleep(450);
  check('and it still works', (await hintText(page)).length > 30);
  assertNoErrors(errors, 'reveal setting');
}

async function difficultySwitching(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await pickSegment(page, 'hard');
  check('selecting Hard on Home updates the difficulty', (await selectedSegment(page, 'Difficulty')) === 'hard' && /Hard/.test(await levelLine(page)));
  await startGame(page, 'hard', 6);
  check('the game is a Hard puzzle', /Hard/.test(await headerSub(page)));

  await tapButton(page, 'Puzzle menu');
  await sleep(450);
  await page.tap('.layer.open .segmented button[data-value="expert"]');
  await sleep(1200);
  check('switching difficulty in-game gives an Expert puzzle', /Expert/.test(await headerSub(page)));
  check('and starts that difficulty at its own level 1', (await headerLevel(page)) === 'Level 1');

  // with progress on the board, the switch asks first
  const sol = await solutionOf(page);
  await placeKing(page, sol[0]);
  await tapButton(page, 'Puzzle menu');
  await sleep(450);
  await page.tap('.layer.open .segmented button[data-value="easy"]');
  await sleep(600);
  check('switching with progress asks for confirmation', /Switch to Easy/.test(await sheetText(page)));
  await page.tap('.layer.open:last-of-type .btn-quiet'); // cancel
  await sleep(500);
  check('cancelling keeps the Expert puzzle and its king', /Expert/.test(await headerSub(page)) && (await kingCells(page)).length >= 1);
  await page.keyboard.press('Escape');
  await sleep(450);

  await tapButton(page, 'Puzzle menu');
  await sleep(450);
  await page.tap('.layer.open .segmented button[data-value="easy"]');
  await sleep(600);
  await page.tap('.layer.open:last-of-type .btn-danger'); // confirm
  await sleep(1200);
  check('confirming switches to the new difficulty', /Easy/.test(await headerSub(page)));
  check('the new puzzle starts empty', (await kingCells(page)).length === 0);
  assertNoErrors(errors, 'difficulty');
}

async function customMode(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });

  // the way in
  check('Home has a Custom game entry', await visible(page, 'button[aria-label="Custom game"]'));
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  check('it opens the Custom game screen', await visible(page, `${ACTIVE}.custom`));
  check('which has a difficulty and a board size to choose', (await selectedSegment(page, 'Difficulty')) === 'medium' && (await sliderValue(page)) === 8);
  const caption = async () => (await text(page, `${ACTIVE} [data-caption="size"]`)).replace(/\s/g, '');
  const previewCells = () => page.$$eval(`${ACTIVE} .size-preview span`, (els) => els.length);
  check('the board size is shown as a size', (await caption()) === '8\u00d78');

  // the size is a slider, not a row of buttons
  const range = await page.$eval(SLIDER, (el) => ({ type: el.type, min: el.min, max: el.max, step: el.step, h: el.getBoundingClientRect().height }));
  check('the board size is a slider from 5 to 15 in steps of 1', range.type === 'range' && range.min === '5' && range.max === '15' && range.step === '1', JSON.stringify(range));
  check('and no longer a row of buttons', !(await exists(page, `${ACTIVE} .segmented[aria-label="Board size"]`)));
  check('the slider is a full-size touch target', range.h >= 44, `${range.h}px`);
  const labels = await page.$$eval(`${ACTIVE} .ticks span`, (els) => els.map((e) => e.textContent));
  check('every size is labelled under it', labels.join(',') === '5,6,7,8,9,10,11,12,13,14,15', labels.join(','));
  check('and the preview shows the current board', (await previewCells()) === 64, String(await previewCells()));

  // drag the thumb: the size, the picture and the saved choice follow while it moves
  const from = await thumbAt(page, 8);
  const to = await thumbAt(page, 6);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, to.y, { steps: 6 });
  const mid = await sliderValue(page);
  check('sliding changes the size while the thumb is still moving', mid === 7 || mid === 6, String(mid));
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await sleep(150);
  check('dragging the thumb to 6 gives a 6 x 6 board', (await sliderValue(page)) === 6 && (await caption()) === '6\u00d76', `${await sliderValue(page)} ${await caption()}`);
  check('the preview redraws to match', (await previewCells()) === 36, String(await previewCells()));
  check('the choice is saved as soon as it is made', (await readSave(page)).custom.size === 6);

  // tap the track to jump there
  const nine = await thumbAt(page, 9);
  await page.mouse.click(nine.x, nine.y);
  await sleep(150);
  check('tapping the track jumps to that size', (await sliderValue(page)) === 9 && (await caption()) === '9\u00d79', `${await sliderValue(page)} ${await caption()}`);

  // the ends hold: going past them does nothing
  await page.focus(SLIDER);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  check('15 is the largest', (await sliderValue(page)) === 15);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  check('5 is the smallest', (await sliderValue(page)) === 5);
  check('a keyboard can move it too', (await caption()) === '5\u00d75');

  // a finger, in browsers whose driver can do touch drags
  if (ENGINE === 'chromium') {
    const a = await thumbAt(page, 5);
    const b = await thumbAt(page, 15);
    await page.touchscreen.touchStart(a.x, a.y);
    for (let i = 1; i <= 10; i++) await page.touchscreen.touchMove(a.x + ((b.x - a.x) * i) / 10, a.y);
    await page.touchscreen.touchEnd();
    await sleep(150);
    check('a finger can drag the thumb across the whole range', (await sliderValue(page)) === 15, String(await sliderValue(page)));
  }
  await pickSize(page, 8); // back to the default for the rest
  await page.tap('button[aria-label="Close custom game"]');
  await sleep(550);
  check('closing it returns to Home', await visible(page, `${ACTIVE}.home`));

  // a Hard 6x6 puzzle
  await startCustom(page, 'hard', 6);
  check('the board has the chosen size', (await boardSize(page)) === 36, String(await boardSize(page)));
  check('the header says Custom, with no level number', (await headerLevel(page)) === 'Custom', await headerLevel(page));
  check('and the chosen difficulty and size', /Hard/.test(await headerSub(page)) && /6.6/.test(await headerSub(page)), await headerSub(page));
  let save = await readSave(page);
  check('the choices are remembered', save.custom.difficulty === 'hard' && save.custom.size === 6, JSON.stringify(save.custom));
  check('the saved game is a custom game with no level', save.game.mode === 'custom' && save.game.level === 0, `${save.game.mode} ${save.game.level}`);
  check('and a numbered level is not affected', save.difficulty === 'easy');

  // finishing it counts for nothing
  await solveWithTaps(page);
  await sleep(800);
  check('solving shows Puzzle complete, not a level', /Puzzle complete/.test(await text(page, '.modal')) && !/Level/.test(await text(page, '.modal')));
  check('it offers a New puzzle rather than a Next level', (await exists(page, '.modal button[aria-label="New puzzle"]')) && !(await exists(page, '.modal button[aria-label="Next level"]')));
  await page.tap('.modal .btn-quiet'); // Home
  await sleep(600);
  save = await readSave(page);
  const zero = ['easy', 'medium', 'hard', 'expert'].every((d) => save.stats[d].completed === 0 && save.stats[d].noHints === 0);
  check('no counter moved, in any difficulty', zero, JSON.stringify(save.stats));
  check('Home still shows 0 and 0', (await statCard(page)).join('/') === '0/0');
  check('and Level 1', /Level 1/.test(await levelLine(page)));
  check('a finished custom puzzle is not "in progress"', !(await visible(page, `${ACTIVE} button[aria-label="Custom game"] .chip`)));
  await page.tap('.stat-card');
  await sleep(550);
  check('the Statistics total is still 0 and 0', (await statCell(page, 'total-completed')) === '0' && (await statCell(page, 'total-no-hints')) === '0');
  await page.tap('button[aria-label="Close statistics"]');
  await sleep(550);

  // another puzzle with the same settings, left half played
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  check('the screen remembers Hard and 6', (await selectedSegment(page, 'Difficulty')) === 'hard' && (await sliderValue(page)) === 6);
  check('and has nothing to resume', !(await visible(page, `${ACTIVE} button[aria-label="Resume custom game"]`)));
  await page.tap('button[aria-label="Start custom game"]');
  await page.waitForSelector(`${ACTIVE}.game`);
  await sleep(700);
  check('Start gives a fresh custom puzzle', (await boardSize(page)) === 36 && (await kingCells(page)).length === 0);
  const sol = await solutionOf(page);
  await placeKing(page, sol[0]);
  await placeKing(page, sol[3]);
  await sleep(300);
  await goHome(page);
  check('Home marks the custom game as in progress', await visible(page, `${ACTIVE} button[aria-label="Custom game"] .chip`));
  check('without marking the numbered level', !(await visible(page, `${ACTIVE} .level-line .chip`)));

  // closing and reopening the app keeps it
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  check('the custom game survives closing the app', await visible(page, `${ACTIVE} button[aria-label="Custom game"] .chip`));
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  check('the screen offers to resume it', await visible(page, `${ACTIVE} button[aria-label="Resume custom game"]`));
  check('naming its difficulty and size', /Hard.*6.6/.test(await text(page, `${ACTIVE} button[aria-label="Resume custom game"]`)), await text(page, `${ACTIVE} button[aria-label="Resume custom game"]`));
  await page.tap('button[aria-label="Resume custom game"]');
  await sleep(700);
  const kings = await kingCells(page);
  check('the board comes back exactly as left', kings.length === 2 && kings.includes(sol[0]) && kings.includes(sol[3]), `kings ${kings}`);
  check('still headed Custom', (await headerLevel(page)) === 'Custom');

  // the menu of a custom puzzle
  await tapButton(page, 'Puzzle menu');
  await sleep(450);
  const menu = await sheetText(page);
  check('its menu offers a new puzzle and a way to change the settings', /New puzzle, same settings/.test(menu) && /Change size or difficulty/.test(menu), menu);
  check('and no difficulty switch for numbered levels', !(await exists(page, '.layer.open .segmented')));
  await page.tap('.layer.open .btn-quiet:last-of-type'); // Change size or difficulty
  await sleep(700);
  check('Change size or difficulty opens the Custom screen', await visible(page, `${ACTIVE}.custom`));
  await page.tap('button[aria-label="Close custom game"]');
  await sleep(600);
  check('closing it returns to the puzzle, not to Home', await visible(page, `${ACTIVE}.game`) && (await kingCells(page)).length === 2);

  // Play (numbered levels) asks before replacing a custom puzzle that has been played on
  await goHome(page);
  await tapButton(page, 'Play');
  await sleep(500);
  check('Play asks before replacing a custom puzzle in progress', /Start a level\?/.test(await sheetText(page)), await sheetText(page));
  await page.tap('.layer.open .btn-quiet'); // cancel
  await sleep(500);
  check('cancelling keeps the custom puzzle', await visible(page, `${ACTIVE} button[aria-label="Custom game"] .chip`));
  await tapButton(page, 'Play');
  await sleep(500);
  await page.tap('.layer.open .btn-danger'); // start a level
  await page.waitForSelector(`${ACTIVE}.game`);
  await sleep(900);
  check('confirming starts a numbered level', (await headerLevel(page)) === 'Level 1' && /Easy/.test(await headerSub(page)), `${await headerLevel(page)} / ${await headerSub(page)}`);
  await goHome(page);

  // the extremes of the range
  await startCustom(page, 'easy', 10);
  check('a 10 x 10 board is made and fits', (await boardSize(page)) === 100 && (await rect(page, `${ACTIVE} .board-frame`)).w <= 393);
  check('as an Easy custom puzzle', /Easy/.test(await headerSub(page)) && /10.10/.test(await headerSub(page)), await headerSub(page));
  await goHome(page);
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  await pickSegment(page, 'expert');
  await pickSize(page, 5);
  await page.tap('button[aria-label="Start custom game"]');
  await page.waitForSelector(`${ACTIVE}.game`);
  await sleep(500);
  const confirm = await sheetText(page);
  if (/Start a new puzzle\?/.test(confirm)) {
    check('replacing a puzzle in progress asks first', true);
    await page.tap('.layer.open .btn-danger');
    await sleep(900);
  }
  await page.waitForFunction(() => document.querySelectorAll('.board .cell').length === 25, { timeout: 30000 });
  check('an Expert 5 x 5 puzzle is made too', /Expert/.test(await headerSub(page)) && /5.5/.test(await headerSub(page)), await headerSub(page));
  assertNoErrors(errors, 'custom mode');
}

async function restartKeepsHintFlags(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 12);
  const sol = await solutionOf(page);
  await tapButton(page, 'Hint');
  await sleep(450);
  await placeKing(page, sol[0]); // tapping the board dismisses the hint
  await placeKing(page, sol[1]);
  await tapButton(page, 'Restart');
  await sleep(450);
  check('Restart asks before clearing real progress', /Restart this puzzle/.test(await sheetText(page)));
  await page.tap('.layer.open .btn-danger');
  await sleep(500);
  check('the board is empty after restarting', (await kingCells(page)).length === 0);
  await solveWithTaps(page);
  await sleep(700);
  check('restarting did not turn a hinted level into a hint-free one', /little help/.test(await text(page, '.modal')));
  await page.tap('.modal .btn-quiet');
  await sleep(500);
  const stats = await statCard(page);
  check('so it counts as completed but not as hint-free', stats[0] === '1' && stats[1] === '0', stats.join(' / '));
  assertNoErrors(errors, 'restart');
}

async function persistence(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  await startGame(page, 'easy', 41);
  await solveWithTaps(page);
  await sleep(700);
  await page.tap('.modal .btn-primary'); // Next level
  await sleep(900);
  const sol = await solutionOf(page);
  await placeKing(page, sol[0]);
  await placeKing(page, sol[2]);
  await tapButton(page, 'Hint');
  await sleep(450);
  await page.tap('.hint-card p'); // dismiss; the hint is still remembered as used
  await sleep(500);
  await goHome(page);
  await sleep(250);

  // close and reopen the app: a full reload keeps everything on disk
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(500);
  const stats = await statCard(page);
  check('statistics survive closing and reopening', stats[0] === '1' && stats[1] === '1', stats.join(' / '));
  check('the unfinished puzzle is offered as "In progress"', await visible(page, `${ACTIVE} .level-line .chip`));
  await tapButton(page, 'Play');
  await sleep(700);
  const kings = await kingCells(page);
  check('the board comes back exactly as left', kings.length === 2 && kings.includes(sol[0]) && kings.includes(sol[2]), `kings ${kings}`);
  check('the level number is unchanged', (await headerLevel(page)) === 'Level 2');
  check('and no hint area is left over from before', !(await visible(page, '.hint-card')));

  // the hint flag survived too: finishing must not count as hint-free
  await solveWithTaps(page);
  await sleep(700);
  check('the "hint used" flag also survived', /little help/.test(await text(page, '.modal')));
  assertNoErrors(errors, 'persistence');
}

async function themeSetting(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase());
  check('dark mode is the default', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark' && (await bg()) === '#0e1014');
  await page.tap('button[aria-label="Settings"]');
  await sleep(550);
  await page.tap(`${ACTIVE} .segmented[aria-label="Theme"] button[data-value="light"]`);
  await sleep(350);
  check('switching to Light applies it', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light' && (await bg()) === '#f4f5f8');
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(400);
  check('the theme persists after reopening', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await page.tap('button[aria-label="Settings"]');
  await sleep(550);
  await page.tap(`${ACTIVE} .segmented[aria-label="Theme"] button[data-value="dark"]`);
  await sleep(350);
  check('and can be switched back to Dark', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  assertNoErrors(errors, 'theme');
}

/**
 * The completion card appears at the instant the last king goes down. The click the browser
 * sends when the finger lifts must not land on a button of that card, even when the finger is
 * right over it: it would start the next level or leave the puzzle without the player asking.
 */
async function noGhostClickOnCompletion(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  /** The middle of where two rectangles overlap (at least 6px each way), or null. */
  const overlap = (a, b) => {
    const x1 = Math.max(a.x, b.x);
    const y1 = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.w, b.x + b.w);
    const y2 = Math.min(a.y + a.h, b.y + b.h);
    return x2 - x1 >= 6 && y2 - y1 >= 6 ? { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } : null;
  };

  // learn where the card's buttons are, finishing one puzzle with the keyboard (no finger involved)
  await startGame(page, 'easy', 31);
  let sol = await solutionOf(page);
  for (const c of sol.slice(0, -1)) await placeKing(page, c);
  await page.focus(`.board .cell[data-i="${sol[sol.length - 1]}"]`);
  await page.keyboard.press('Enter'); // X
  await page.keyboard.press('Enter'); // king
  await sleep(700);
  check('the keyboard can place a king too (Enter, Enter) and finish a puzzle', await visible(page, '.modal'));
  const next = await rect(page, '.modal .btn-primary');
  const home = await rect(page, '.modal .btn-quiet');
  await page.tap('.modal .btn-quiet'); // Home
  await sleep(550);

  for (const [name, button, selector] of [
    ['Next level', next, '.modal .btn-primary'],
    ['Home', home, '.modal .btn-quiet'],
  ]) {
    await startGame(page, 'easy', name === 'Home' ? 33 : 32);
    sol = await solutionOf(page);
    // a king whose cell overlaps the button: tap exactly where they overlap
    let last = -1;
    let point = null;
    for (const c of sol) {
      point = overlap(await rect(page, `.board .cell[data-i="${c}"]`), button);
      if (point) {
        last = c;
        break;
      }
    }
    check(`(a king sits where the ${name} button will be)`, last >= 0, `board ${Math.sqrt(await boardSize(page))}x`);
    if (last < 0 || !point) continue;
    for (const c of sol) if (c !== last) await placeKing(page, c);
    const level = await headerLevel(page);
    await sleep(450);
    await page.touchscreen.tap(point.x, point.y); // two quick taps, the second one completes the puzzle,
    await page.touchscreen.tap(point.x, point.y); // with the finger right over the button
    await sleep(900);
    check(`the last king, put down over ${name}, does not press it`, (await visible(page, '.modal')) && /complete/.test(await text(page, '.modal')) && (await visible(page, `${ACTIVE}.game`)), `${await sheetText(page)}`.slice(0, 40));
    check(`and the level did not move on (${level})`, !(await exists(page, `${selector}.busy`)));
    await page.tap('.modal .btn-quiet'); // Home, deliberately
    await sleep(550);
  }
  assertNoErrors(errors, 'completion ghost click');
}

async function deleteData(browser) {
  const { page, errors } = await openApp(browser, 'iphone-15', { url: URL });
  const STORED = 'kings.save.v1';
  const stored = () => page.evaluate((k) => localStorage.getItem(k), STORED);
  const themeHint = () => page.evaluate(() => localStorage.getItem('kings.theme'));
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const openSettings = async () => {
    await page.tap('button[aria-label="Settings"]');
    await sleep(550);
  };

  // a well-used app: a finished level, Light theme, Reveal off, custom choices and a custom game under way
  await startGame(page, 'easy', 61);
  await solveWithTaps(page);
  await sleep(700);
  await page.tap('.modal .btn-quiet'); // Home
  await sleep(550);
  await openSettings();
  await page.tap(`${ACTIVE} .segmented[aria-label="Theme"] button[data-value="light"]`);
  await sleep(300);
  await page.tap(`${ACTIVE} button[role="switch"][aria-label="Reveal King button"]`); // Reveal King off
  await sleep(250);
  check('Settings has a Delete all data button', await visible(page, 'button[aria-label="Delete all data"]'));
  await page.tap('button[aria-label="Close settings"]');
  await sleep(550);
  await startCustom(page, 'hard', 6);
  const sol = await solutionOf(page);
  await placeKing(page, sol[0]);
  await sleep(300);
  await goHome(page);
  check('(there is saved data, a theme choice and a custom game to lose)', (await stored()) !== null && (await themeHint()) === 'light' && (await statCard(page))[0] === '1');

  // asking, then changing your mind, loses nothing
  await openSettings();
  await page.tap('button[aria-label="Delete all data"]');
  await sleep(500);
  const ask = await sheetText(page);
  check('it asks first, and says what goes', /Delete all .*data\?/.test(ask) && /cannot be undone/.test(ask) && /statistics/.test(ask) && /settings/.test(ask), ask);
  await page.tap('.layer.open .btn-quiet'); // Cancel
  await sleep(500);
  check('cancelling deletes nothing', (await stored()) !== null && (await theme()) === 'light');
  await page.tap('button[aria-label="Close settings"]');
  await sleep(550);
  check('(the level count is still there)', (await statCard(page))[0] === '1' && /Level 2/.test(await levelLine(page)));

  // really delete
  await openSettings();
  await page.tap('button[aria-label="Delete all data"]');
  await sleep(500);
  await page.tap('.layer.open .btn-danger'); // Delete everything
  await sleep(900);
  check('afterwards you are back on Home', await visible(page, `${ACTIVE}.home`));
  check('with no levels and no counters', (await statCard(page)).join('/') === '0/0' && /Level 1/.test(await levelLine(page)), `${(await statCard(page)).join('/')} ${await levelLine(page)}`);
  check('and nothing marked "In progress"', !(await visible(page, `${ACTIVE} .level-line .chip`)) && !(await visible(page, `${ACTIVE} button[aria-label="Custom game"] .chip`)));
  check('the saved data is gone from the device', (await stored()) === null, String(await stored()));
  check('and so is the theme reminder', (await themeHint()) === null, String(await themeHint()));
  check('the theme is back to Dark', (await theme()) === 'dark');

  await openSettings();
  check(
    'Settings show the defaults again',
    (await selectedSegment(page, 'Theme')) === 'dark' &&
      (await page.$eval(`${ACTIVE} button[role="switch"][aria-label="Hint button"]`, (el) => el.getAttribute('aria-checked'))) === 'true' &&
      (await page.$eval(`${ACTIVE} button[role="switch"][aria-label="Reveal King button"]`, (el) => el.getAttribute('aria-checked'))) === 'true',
  );
  await page.tap('button[aria-label="Close settings"]');
  await sleep(550);
  await page.tap('.stat-card');
  await sleep(550);
  check('Statistics are all zero', (await statCell(page, 'total-completed')) === '0' && (await statCell(page, 'easy-completed')) === '0' && (await statCell(page, 'hard-completed')) === '0');
  await page.tap('button[aria-label="Close statistics"]');
  await sleep(550);
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  check('the custom choices are back to Medium and 8', (await selectedSegment(page, 'Difficulty')) === 'medium' && (await sliderValue(page)) === 8);
  check('with no custom puzzle to resume', !(await visible(page, `${ACTIVE} button[aria-label="Resume custom game"]`)));
  await page.tap('button[aria-label="Close custom game"]');
  await sleep(550);

  // it stays deleted after closing and reopening the app
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(600);
  check('closing and reopening finds nothing saved', (await stored()) === null && (await statCard(page)).join('/') === '0/0');

  // and the app carries on working
  await startGame(page, 'easy', 62);
  check('a new level starts at level 1', (await headerLevel(page)) === 'Level 1');
  await sleep(400);
  check('and is saved again', (await stored()) !== null);
  assertNoErrors(errors, 'delete data');
}

async function productionWorker(browser) {
  const { page } = await newPhonePage(browser, { width: 393, height: 852, dpr: 2 });
  const workerRequests = [];
  const outside = [];
  const errors = [];
  page.on('request', (r) => {
    const u = r.url();
    if (/worker/i.test(u)) workerRequests.push(u);
    if (!u.startsWith(URL) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u);
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await sleep(1500);
  check('a background Web Worker was started for generation', workerRequests.length > 0, workerRequests[0] ?? 'none');
  const t0 = Date.now();
  await page.tap('button[aria-label="Play"]');
  await page.waitForSelector('.board .cell', { timeout: 20000 });
  check('Play starts a puzzle in the production build', true, `${Date.now() - t0} ms after tapping`);

  // completely offline: cut the network, then make a puzzle of every difficulty, and a custom one
  await page.setOfflineMode(true);
  await goHome(page);
  for (const d of ['expert', 'hard', 'medium', 'easy']) {
    await pickSegment(page, d);
    await page.tap('button[aria-label="Play"]');
    await page.waitForSelector('.board .cell', { timeout: 20000 });
    await sleep(500);
    const sub = await headerSub(page);
    check(`with the network off, a ${d} puzzle is generated and shown`, new RegExp(d, 'i').test(sub), sub);
    await goHome(page);
  }
  await startCustom(page, 'medium', 9);
  check('with the network off, a custom 9 x 9 puzzle is generated too', (await boardSize(page)) === 81 && /Medium/.test(await headerSub(page)), await headerSub(page));
  check('the app made no request outside its own files', outside.length === 0, outside.join(', '));
  check('no script errors in the production build', errors.length === 0, errors.join('; '));
}

/* --------------------------------------------------------------------- main */

const scenarios = PROD
  ? [productionWorker, dragging, noGhostClickOnCompletion, completionAndStats, perDifficultyCounters, hintsBehaviour, customMode, persistence, themeSetting, deleteData]
  : [
      placementAndRemoval,
      dragging,
      noGhostClickOnCompletion,
      conflictsAreLive,
      completionAndStats,
      perDifficultyCounters,
      hintsBehaviour,
      revealRemovesBlockers,
      revealSetting,
      difficultySwitching,
      customMode,
      restartKeepsHintFlags,
      persistence,
      themeSetting,
      deleteData,
    ];

// `--only=custom` runs just the scenarios whose name contains "custom"
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).toLowerCase();
const selected = only ? scenarios.filter((s) => s.name.toLowerCase().includes(only)) : scenarios;

const browser = await launch();
try {
  for (const scenario of selected) {
    console.log(`\n--- ${scenario.name} ---`);
    try {
      await scenario(browser);
    } catch (error) {
      check(`${scenario.name} ran to the end`, false, error.message.split('\n')[0]);
    }
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${PROD ? ' (production build)' : ''} [${ENGINE}]`);
if (failed.length) {
  console.log('FAILED:\n' + failed.map((f) => ` - ${f.name}`).join('\n'));
  process.exit(1);
}
