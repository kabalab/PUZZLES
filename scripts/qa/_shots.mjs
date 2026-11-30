import { DEVICES, launch, newPhonePage, sleep, shot } from './engine.mjs';
const browser = await launch();
for (const key of ['iphone-se', 'desktop']) {
  const { page } = await newPhonePage(browser, DEVICES[key]);
  await page.goto('http://127.0.0.1:5173/#/inkflow', { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__inkflow');
  await sleep(500);
  await shot(page, `ink-${key}-home`);
  await page.evaluate(() => window.__inkflow.start('hard', 77, 'two'));
  await sleep(1500);
  await shot(page, `ink-${key}-game`);
  await page.evaluate(() => window.__inkflow.ribbon.begin('two', 'medium'));
  await sleep(1500);
  await page.evaluate(async () => { await window.__inkflow.ribbon.solveActive('two'); });
  await sleep(1500);
  await shot(page, `ink-${key}-ribbon`);
  await page.evaluate(() => window.__inkflow.app.navigate('settings'));
  await sleep(600);
  await shot(page, `ink-${key}-settings`);
}
await browser.close();
