/**
 * Take a set of screenshots of every screen on one device and theme.
 *   node scripts/qa/shots.mjs iphone-15 dark [difficulty] [seed]
 */
import { assertNoErrors, launch, openApp, shot, sleep, tapButton, tapCell } from './engine.mjs';

const [deviceKey = 'iphone-15', theme = 'dark', difficulty = 'medium', seedArg = '7'] = process.argv.slice(2);
const seed = Number(seedArg);
const tag = `${deviceKey}-${theme}`;

const browser = await launch();
try {
  const { page, errors } = await openApp(browser, deviceKey, { theme });
  await sleep(300);
  console.log(await shot(page, `${tag}-01-home`));

  // the custom game screen: defaults, then another choice
  await page.tap('button[aria-label="Custom game"]');
  await sleep(600);
  console.log(await shot(page, `${tag}-02-custom`));
  await page.tap('.custom [aria-label="Difficulty"] button[data-value="expert"]');
  // the size is a slider: focus it, go to the smallest size, then one step up (5 -> 6)
  await page.focus('.custom input[aria-label="Board size"]');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await sleep(450);
  console.log(await shot(page, `${tag}-03-custom-expert-6`));
  await page.tap('button[aria-label="Close custom game"]');
  await sleep(500);

  // a numbered level: no hint card, no instruction line, no Check button
  await page.evaluate((d, s) => window.__kings.start(d, s), difficulty, seed);
  await sleep(500);
  console.log(await shot(page, `${tag}-04-game-empty`));

  // a few marks and kings, a selection, then a hint
  const sol = await page.evaluate(() => window.__kings.solution());
  await tapCell(page, sol[0]);
  await tapCell(page, sol[0]); // king
  await tapCell(page, sol[1]);
  await tapCell(page, sol[1]);
  await tapCell(page, 0); // a mark
  await sleep(350);
  console.log(await shot(page, `${tag}-05-game-playing`));

  await tapButton(page, 'Hint');
  await sleep(450);
  console.log(await shot(page, `${tag}-06-game-hint`));

  // the hint card sits over the buttons; dismiss it (its x), then the buttons are back
  await tapButton(page, 'Dismiss hint');
  await sleep(450);
  await tapButton(page, 'Reveal');
  await sleep(900);
  console.log(await shot(page, `${tag}-07-game-reveal`));

  await page.evaluate(() => window.__kings.solve());
  await sleep(1100);
  console.log(await shot(page, `${tag}-08-complete`));

  // some history, so the counters differ: easy x2, hard x1 (the medium level above used hints)
  for (const [d, s] of [['easy', 11], ['easy', 12], ['hard', 13]]) {
    await page.evaluate((dd, ss) => window.__kings.start(dd, ss), d, s);
    await sleep(250);
    await page.evaluate(() => window.__kings.solve());
    await sleep(300);
  }
  await page.evaluate(() => window.__kings.app.navigate('stats'));
  await sleep(550);
  console.log(await shot(page, `${tag}-09-stats`));
  await page.evaluate(() => window.__kings.app.navigate('home'));
  await sleep(450);
  await page.evaluate(() => window.__kings.app.navigate('settings'));
  await sleep(500);
  console.log(await shot(page, `${tag}-10-settings`));
  await page.evaluate(() => window.__kings.app.navigate('home'));
  await sleep(450);

  // a custom puzzle: header says "Custom", never a level number
  await page.evaluate(() => window.__kings.startCustom('hard', 7, 21));
  await sleep(500);
  const csol = await page.evaluate(() => window.__kings.solution());
  await tapCell(page, csol[0]);
  await tapCell(page, csol[0]);
  await sleep(300);
  console.log(await shot(page, `${tag}-11-custom-game`));
  await page.evaluate(() => window.__kings.solve());
  await sleep(1100);
  console.log(await shot(page, `${tag}-12-custom-complete`));
  await page.evaluate(() => window.__kings.app.navigate('home'));
  await sleep(500);
  console.log(await shot(page, `${tag}-13-home-after`));

  assertNoErrors(errors, tag);
} finally {
  await browser.close();
}
