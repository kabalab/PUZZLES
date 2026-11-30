/**
 * Interface QA across phone and desktop sizes and both themes.
 *
 * For every device x theme x puzzle (numbered levels and custom boards from 5x5 to 10x10) it
 * measures the real rendered layout in three states of the game screen (idle, hint showing,
 * note showing) and checks:
 *   - nothing overflows the screen horizontally or vertically,
 *   - the board is square, fully on screen, and placed relative to the action chrome
 *     (below the header / above the bottom bar on phones; beside the sidebar on desktop),
 *   - while idle there is no hint area at all,
 *   - a hint never moves the board and never covers a cell; the note stays above the board,
 *   - every button is a comfortable target (>= 44 x 44 CSS px),
 *   - cells are big enough to tap accurately,
 *   - the rendered region colours are all different and the crown reads on each of them,
 *   - text is readable (WCAG AA contrast) on the actual rendered backgrounds.
 * It also measures Home, Custom game, Statistics and Settings on each device and theme, and
 * saves a screenshot of each combination into qa-output/.
 *
 *   node scripts/qa/layout.mjs
 */
import { resolve } from 'node:path';
import { DEVICES, launch, openApp, shot, sleep, tapButton } from './engine.mjs';

/** The dev server serves files outside its root under /@fs/, so tell the page where src/ is. */
const SRC = '/@fs/' + resolve('src').replaceAll('\\', '/');
const exposeSrc = (page) => page.evaluate((s) => { window.__src = s; }, SRC);

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  if (!ok || process.argv.includes('--verbose')) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
}

const GAMES = [
  { label: 'easy', kind: 'standard', difficulty: 'easy', seed: 3 },
  { label: 'hard', kind: 'standard', difficulty: 'hard', seed: 9 },
  { label: 'expert', kind: 'standard', difficulty: 'expert', seed: 2 },
  { label: 'custom-5x5', kind: 'custom', difficulty: 'expert', size: 5, seed: 4 },
  { label: 'custom-10x10', kind: 'custom', difficulty: 'easy', size: 10, seed: 5 },
];

const NOTE = 'Took off your king at row 10, column 10 and another: it was in the way.';

/** Everything is measured inside the page, using the app's own colour maths. */
async function measureGame(page) {
  await exposeSrc(page);
  return page.evaluate(async () => {
    const color = await import(window.__src + '/games/kings/theme/color.ts');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom };
    };
    const shown = (el) => !!el && !el.hidden && el.getBoundingClientRect().width > 0 && getComputedStyle(el).opacity !== '0';
    const rgb = (css) => {
      const m = css.match(/rgba?\(([^)]+)\)/);
      return m ? m[1].split(',').slice(0, 3).map((v) => Math.round(Number(v))) : [0, 0, 0];
    };
    const hexToRgbCss = (hex) => {
      const h = hex.replace('#', '');
      const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
      return `rgb(${parseInt(v.slice(0, 2), 16)}, ${parseInt(v.slice(2, 4), 16)}, ${parseInt(v.slice(4, 6), 16)})`;
    };
    const active = '.screen[data-pos="active"]';
    const screen = document.querySelector(active);
    const board = document.querySelector(`${active} .board`);
    const frame = document.querySelector(`${active} .board-frame`);
    const hintCard = document.querySelector(`${active} .hint-card`);
    const toast = document.querySelector(`${active} .toast`);
    const actions = document.querySelector(`${active} .actions`);
    const topbar = document.querySelector(`${active} .topbar`);
    const cells = [...board.querySelectorAll('.cell')];

    const buttons = [...screen.querySelectorAll('button')].filter((b) => !b.hidden && b.getBoundingClientRect().width > 0);
    const small = buttons
      .map((b) => ({ label: b.getAttribute('aria-label') || b.textContent.trim(), ...rect(b) }))
      .filter((b) => b.w < 44 || b.h < 44);

    // distinct region colours as rendered, and the crown against each
    const styles = getComputedStyle(document.documentElement);
    const kingFill = rgb(hexToRgbCss(styles.getPropertyValue('--king-fill').trim()));
    const kingOutline = rgb(hexToRgbCss(styles.getPropertyValue('--king-outline').trim()));
    const regionColors = new Map();
    const regionIds = window.__kings.store.game.puzzle.regions;
    cells.forEach((c, i) => {
      if (!regionColors.has(regionIds[i])) regionColors.set(regionIds[i], rgb(getComputedStyle(c).backgroundColor));
    });
    const colors = [...regionColors.values()];
    let minPair = Infinity;
    for (const v of ['normal', 'protan', 'deutan', 'tritan']) {
      const seen = colors.map((c) => color.simulate(c, v));
      for (let a = 0; a < seen.length; a++) for (let b = a + 1; b < seen.length; b++) minPair = Math.min(minPair, color.deltaE2000(seen[a], seen[b]));
    }
    const kingContrast = Math.min(...colors.map((c) => Math.max(color.contrast(kingFill, c), color.contrast(kingOutline, c))));

    const textOn = (selector, bgSelector) => {
      const el = document.querySelector(selector);
      const bgEl = document.querySelector(bgSelector);
      if (!el || !bgEl) return null;
      return color.contrast(rgb(getComputedStyle(el).color), rgb(getComputedStyle(bgEl).backgroundColor));
    };

    return {
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      scrollH: document.documentElement.scrollHeight,
      frame: rect(frame),
      boardCells: cells.length,
      cell: rect(cells[0]),
      hint: shown(hintCard) ? rect(hintCard) : null,
      hintScrolls: hintCard ? hintCard.scrollHeight > hintCard.clientHeight + 1 : false,
      toast: shown(toast) ? rect(toast) : null,
      toastPointer: toast ? getComputedStyle(toast).pointerEvents : '',
      // the bar itself pads down to the screen edge; what must clear the home indicator is the buttons
      actions: (() => {
        const bar = rect(actions);
        const btns = [...actions.querySelectorAll('button')].filter((b) => !b.hidden).map(rect);
        return { ...bar, y: Math.min(...btns.map((b) => b.y)), b: Math.max(...btns.map((b) => b.b)), barY: bar.y };
      })(),
      topbar: rect(topbar),
      small,
      colorCount: colors.length,
      regionCount: new Set(regionIds).size,
      minPair,
      kingContrast,
      levelContrast: textOn(`${active} .title .level`, active),
      subContrast: textOn(`${active} .title .sub`, active),
      hintContrast: textOn(`${active} .hint-card p`, `${active} .hint-card`),
      toastContrast: textOn(`${active} .toast`, `${active} .toast`),
      headerText: `${document.querySelector(`${active} .title .level`).textContent} | ${document.querySelector(`${active} .title .sub`).textContent}`,
    };
  });
}

async function checkGame(page, device, deviceKey, theme, game, errors) {
  const label = `${deviceKey} ${theme} ${game.label}`;
  if (game.kind === 'custom') await page.evaluate((g) => window.__kings.startCustom(g.difficulty, g.size, g.seed), game);
  else await page.evaluate((g) => window.__kings.start(g.difficulty, g.seed), game);
  await page.waitForSelector('.board .cell');
  await sleep(650);

  /* ---- idle: the board and its buttons, nothing else */
  const idle = await measureGame(page);
  const n = Math.sqrt(idle.boardCells);
  check(`${label}: no horizontal overflow`, idle.scrollW <= idle.vw + 1, `${idle.scrollW} > ${idle.vw}`);
  check(`${label}: no vertical overflow`, idle.scrollH <= idle.vh + 1, `${idle.scrollH} > ${idle.vh}`);
  check(`${label}: board is square`, Math.abs(idle.frame.w - idle.frame.h) <= 1, `${idle.frame.w}x${idle.frame.h}`);
  check(`${label}: board fits the screen width`, idle.frame.x >= 0 && idle.frame.r <= idle.vw, `x ${idle.frame.x}..${idle.frame.r} of ${idle.vw}`);
  if (device.desktop) {
    check(
      `${label}: board sits beside the action sidebar`,
      idle.frame.y >= idle.topbar.b - 1 && idle.frame.r <= idle.actions.x + 1,
      `board ${idle.frame.x}..${idle.frame.r}, actions at ${idle.actions.x}`,
    );
    // board-area keeps a bottom strip for the hint and note, so the board must leave it clear
    check(`${label}: the bottom strip for the hint is clear`, idle.vh - idle.frame.b >= 100, `${(idle.vh - idle.frame.b).toFixed(1)} px below the board`);
  } else {
    check(
      `${label}: board sits between the header and the buttons`,
      idle.frame.y >= idle.topbar.b - 1 && idle.frame.b <= idle.actions.y + 1,
      `board ${idle.frame.y}..${idle.frame.b}, header ends ${idle.topbar.b}, buttons start ${idle.actions.y}`,
    );
    // the space the board lives in runs from the header to the top of the button bar (which has its own padding)
    const above = idle.frame.y - idle.topbar.b;
    const below = idle.actions.barY - idle.frame.b;
    check(`${label}: board is centred in the space it has`, Math.abs(above - below) <= 2.5, `${above.toFixed(1)} above, ${below.toFixed(1)} below`);
  }
  check(`${label}: there is no hint area while idle`, idle.hint === null && idle.toast === null);
  check(`${label}: header names the puzzle`, game.kind === 'custom' ? /^Custom \|/.test(idle.headerText) : /^Level \d+ \|/.test(idle.headerText), idle.headerText);
  check(`${label}: buttons stay on screen (clear of the home indicator)`, idle.actions.b <= idle.vh - device.safeBottom + 1, `${idle.actions.b} vs ${idle.vh - device.safeBottom}`);
  check(`${label}: every button is at least 44x44`, idle.small.length === 0, idle.small.map((b) => `${b.label} ${Math.round(b.w)}x${Math.round(b.h)}`).join(', '));
  check(`${label}: cells are tappable (>= 30px)`, idle.cell.w >= 30, `${idle.cell.w.toFixed(1)}px (${n}x${n})`);
  check(`${label}: every region has its own colour`, idle.colorCount === idle.regionCount, `${idle.colorCount}/${idle.regionCount}`);
  check(`${label}: rendered region colours stay distinguishable (CIEDE2000 > 9, all vision types)`, idle.minPair > 9, `min ${idle.minPair.toFixed(1)}`);
  check(`${label}: the crown reads on every region colour (>= 3:1)`, idle.kingContrast >= 3, `min ${idle.kingContrast.toFixed(2)}`);
  check(`${label}: headings are readable (>= 4.5:1)`, idle.levelContrast >= 4.5 && idle.subContrast >= 4.5, `${idle.levelContrast?.toFixed(1)} / ${idle.subContrast?.toFixed(1)}`);
  await shot(page, `layout-${deviceKey}-${theme}-${game.label}`);

  /* ---- hint showing */
  await tapButton(page, 'Hint');
  await sleep(550);
  const hint = await measureGame(page);
  check(`${label}: a hint card appears`, hint.hint !== null);
  if (hint.hint) {
    const moved = Math.max(Math.abs(hint.frame.x - idle.frame.x), Math.abs(hint.frame.y - idle.frame.y), Math.abs(hint.frame.w - idle.frame.w));
    check(`${label}: the hint does not move the board`, moved < 0.5, `${moved.toFixed(2)} px`);
    check(`${label}: the hint card never covers a cell`, hint.hint.y >= hint.frame.b + 1, `card from ${hint.hint.y.toFixed(1)}, board ends ${hint.frame.b.toFixed(1)}`);
    check(`${label}: the hint card is fully on screen`, hint.hint.x >= 0 && hint.hint.r <= hint.vw && hint.hint.b <= hint.vh - device.safeBottom, `${hint.hint.x.toFixed(1)}..${hint.hint.r.toFixed(1)}, bottom ${hint.hint.b.toFixed(1)} of ${hint.vh - device.safeBottom}`);
    check(`${label}: the hint card has room beside the board's header`, hint.hint.y >= hint.topbar.b, `${hint.hint.y.toFixed(1)}`);
    check(`${label}: hint text is readable (>= 4.5:1)`, hint.hintContrast >= 4.5, hint.hintContrast?.toFixed(1));
    check(`${label}: its buttons are at least 44x44`, hint.small.filter((b) => b.label === 'Dismiss hint').length === 0, hint.small.map((b) => `${b.label} ${Math.round(b.w)}x${Math.round(b.h)}`).join(', '));
  }
  await shot(page, `layout-${deviceKey}-${theme}-${game.label}-hint`);

  /* ---- the short note (as Reveal King leaves it) */
  await page.evaluate((text) => {
    const s = window.__kings.store;
    s.dismissHint();
    s.view.notice = { text, tone: 'info' };
    s.view.tick++;
    s.emit();
  }, NOTE);
  await sleep(550);
  const note = await measureGame(page);
  check(`${label}: the note appears`, note.toast !== null);
  if (note.toast) {
    const placed = device.desktop
      ? note.toast.y >= note.frame.b + 4 // desktop: in the strip under the board, like the hint
      : note.toast.y >= note.topbar.b - 1 && note.toast.b <= note.frame.y - 4;
    check(`${label}: the note ${device.desktop ? 'sits under the board' : 'sits between the header and the board'}`, placed, `note ${note.toast.y.toFixed(1)}..${note.toast.b.toFixed(1)}, header ends ${note.topbar.b.toFixed(1)}, board starts ${note.frame.y.toFixed(1)}`);
    check(`${label}: the note is on screen and lets taps through`, note.toast.x >= 0 && note.toast.r <= note.vw && note.toastPointer === 'none');
    check(`${label}: note text is readable (>= 4.5:1)`, note.toastContrast >= 4.5, note.toastContrast?.toFixed(1));
    check(`${label}: the note does not move the board`, Math.abs(note.frame.y - idle.frame.y) < 0.5);
  }
  await shot(page, `layout-${deviceKey}-${theme}-${game.label}-note`);
  check(`${label}: no browser errors`, errors.length === 0, errors.join('; '));
}

/** Home, Custom game, Statistics and Settings: fit, touch targets, readable text. */
async function checkScreens(page, device, deviceKey, theme, errors) {
  const measureScreen = (selectors) =>
    exposeSrc(page).then(() => page.evaluate(async (sel) => {
      const color = await import(window.__src + '/games/kings/theme/color.ts');
      const rgb = (css) => {
        const m = css.match(/rgba?\(([^)]+)\)/);
        return m ? m[1].split(',').slice(0, 3).map((v) => Math.round(Number(v))) : [0, 0, 0];
      };
      const active = '.screen[data-pos="active"]';
      const screen = document.querySelector(active);
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom };
      };
      // the switch is a 54x32 pill with a larger invisible hit area (checked separately)
      const buttons = [...screen.querySelectorAll('button')].filter((b) => !b.hidden && b.getBoundingClientRect().width > 0 && !b.classList.contains('switch'));
      const small = buttons
        .map((b) => ({ label: b.getAttribute('aria-label') || b.textContent.trim(), ...rect(b) }))
        .filter((b) => b.w < 44 || b.h < 44);
      // sliders must be a comfortable touch target too (the thumb is drawn smaller than its track area)
      const ranges = [...screen.querySelectorAll('input[type="range"]')].map((r) => {
        const b = rect(r);
        return { label: r.getAttribute('aria-label') || 'slider', w: b.w, h: b.h };
      });
      const switches = [...screen.querySelectorAll('.switch')].map((s) => {
        const before = getComputedStyle(s, '::before');
        const slopX = Math.abs(parseFloat(before.left)) || 0;
        const slopY = Math.abs(parseFloat(before.top)) || 0;
        const r = rect(s);
        return { w: r.w + 2 * slopX, h: r.h + 2 * slopY, has: before.content !== 'none' };
      });
      const bgOf = (el) => {
        for (let e = el; e; e = e.parentElement) {
          const c = getComputedStyle(e).backgroundColor;
          if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return rgb(c);
        }
        return rgb(getComputedStyle(document.body).backgroundColor);
      };
      const contrasts = [];
      for (const s of sel.text) {
        const el = document.querySelector(`${active} ${s}`);
        if (!el || el.hidden || el.getBoundingClientRect().width === 0) continue;
        contrasts.push({ s, ratio: color.contrast(rgb(getComputedStyle(el).color), bgOf(el)) });
      }
      const boxes = {};
      for (const [name, s] of Object.entries(sel.boxes)) {
        const el = document.querySelector(`${active} ${s}`);
        if (el && !el.hidden) boxes[name] = rect(el);
      }
      const page = document.querySelector(`${active} .page`);
      return {
        vw: innerWidth,
        vh: innerHeight,
        scrollW: document.documentElement.scrollWidth,
        scrollH: document.documentElement.scrollHeight,
        small,
        ranges,
        switches,
        contrasts,
        boxes,
        pageScrolls: page ? page.scrollHeight > page.clientHeight + 1 : false,
      };
    }, selectors));

  const verdict = (label, m, mustFit) => {
    check(`${label}: no horizontal overflow`, m.scrollW <= m.vw + 1, `${m.scrollW} > ${m.vw}`);
    check(`${label}: no vertical overflow`, m.scrollH <= m.vh + 1, `${m.scrollH} > ${m.vh}`);
    check(`${label}: every button is at least 44x44`, m.small.length === 0, m.small.map((b) => `${b.label} ${Math.round(b.w)}x${Math.round(b.h)}`).join(', '));
    check(`${label}: switches have a 44px hit area`, m.switches.every((s) => s.has && s.w >= 44 && s.h >= 44), JSON.stringify(m.switches));
    check(`${label}: sliders are at least 44px tall`, m.ranges.every((r) => r.w >= 44 && r.h >= 44), m.ranges.map((r) => `${r.label} ${Math.round(r.w)}x${Math.round(r.h)}`).join(', '));
    const low = m.contrasts.filter((c) => c.ratio < 4.5);
    check(`${label}: text is readable (>= 4.5:1)`, low.length === 0, low.map((c) => `${c.s} ${c.ratio.toFixed(2)}`).join(', '));
    for (const [name, box] of Object.entries(mustFit)) {
      const b = m.boxes[name];
      check(`${label}: ${name} is on screen without scrolling`, !!b && b.b <= m.vh - device.safeBottom + 1 && b.r <= m.vw && b.x >= 0, b ? `${b.b.toFixed(1)} vs ${m.vh - device.safeBottom}` : 'missing');
    }
  };

  const go = async (name) => {
    await page.evaluate((s) => window.__kings.app.navigate(s), name);
    await sleep(1000);
  };

  // Home
  await go('home');
  let m = await measureScreen({
    text: ['.logo p', '.level-line', '.stat-card .label', '.stat-card .value', '.entry .name', '.segmented button[aria-checked="false"]', '.segmented button[aria-checked="true"]'],
    boxes: {
      'the Custom game entry': 'button[aria-label="Custom game"]',
      'the How to play entry': 'button[aria-label="How to play"]',
      'the Play button': '.btn-primary',
      'the difficulty bar': '.segmented',
      'the statistics card': '.stat-card',
    },
  });
  verdict(`${deviceKey} ${theme} home`, m, {
    'the Custom game entry': 1,
    'the Play button': 1,
    'the difficulty bar': 1,
    'the statistics card': 1,
  }); // the list below the Play button scrolls on short phones
  await shot(page, `layout-${deviceKey}-${theme}-home`);

  // Custom game
  await go('custom');
  m = await measureScreen({
    text: ['h1', '.group-label', '.blurb', '.size-caption', '.fine', '.ticks span:not(.on)', '.ticks span.on', '.segmented button[aria-checked="false"]', '.segmented button[aria-checked="true"]'],
    boxes: { 'the Start button': '.btn-primary', 'the size slider': '.slider', 'the difficulty bar': '.segmented[aria-label="Difficulty"]' },
  });
  verdict(`${deviceKey} ${theme} custom`, m, { 'the Start button': 1, 'the size slider': 1, 'the difficulty bar': 1 });
  await shot(page, `layout-${deviceKey}-${theme}-custom`);

  // Statistics
  await go('stats');
  m = await measureScreen({ text: ['h1', '.stat-table .head span:nth-child(2)', '.stat-table .name', '.stat-table .num', '.fine'], boxes: { 'the Total row': '.stat-table .total' } });
  verdict(`${deviceKey} ${theme} stats`, m, { 'the Total row': 1 });
  await shot(page, `layout-${deviceKey}-${theme}-stats`);

  // Settings
  await go('settings');
  m = await measureScreen({ text: ['h1', '.group-label', '.row .name', '.row .desc', '.fine', '.btn-quiet.danger'], boxes: { 'the Delete button': '.btn-quiet.danger' } });
  // Settings is a scrolling page, so the Delete button only has to exist and be sized for a finger
  verdict(`${deviceKey} ${theme} settings`, m, {});
  check(`${deviceKey} ${theme} settings: the Delete all data button is there`, !!m.boxes['the Delete button'], 'missing');
  await shot(page, `layout-${deviceKey}-${theme}-settings`);

  await go('home');
  check(`${deviceKey} ${theme} screens: no browser errors`, errors.length === 0, errors.join('; '));
}

const browser = await launch();
try {
  for (const deviceKey of Object.keys(DEVICES)) {
    for (const theme of ['dark', 'light']) {
      {
        const { page, errors, device } = await openApp(browser, deviceKey, { theme });
        try {
          await checkScreens(page, device, deviceKey, theme, errors);
        } finally {
          await page.close();
        }
      }
      for (const game of GAMES) {
        const { page, errors, device } = await openApp(browser, deviceKey, { theme });
        try {
          await checkGame(page, device, deviceKey, theme, game, errors);
        } finally {
          await page.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} layout checks passed (${Object.keys(DEVICES).length} devices x 2 themes x ${GAMES.length} puzzles, plus the other screens)`);
if (failed.length) {
  console.log('FAILED:\n' + failed.map((f) => ` - ${f.name}`).join('\n'));
  process.exit(1);
}
