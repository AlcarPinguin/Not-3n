import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const [w, h] of [[390, 844], [320, 640]]) {
  const m = await b.newPage({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await m.goto('file://' + process.cwd() + '/dist-demo/index.html'); await m.waitForSelector('.swipe');
  const nav = t => m.locator('nav').getByRole('button', { name: t, exact: true }).click(), s = n => m.screenshot({ path: `shots/ph${w}-${n}.jpg`, type: 'jpeg' });
  const over = n => m.evaluate(n => [n, 'Seite', document.documentElement.scrollWidth - innerWidth, 'Tabelle', ...[...document.querySelectorAll('.scroll')].map(e => e.scrollWidth - e.clientWidth), 'Dialog', ...[...document.querySelectorAll('.sheet-body')].map(e => e.scrollWidth - e.clientWidth)].join(' '), n).then(x => console.log(w, x));
  await nav('Quartal'); await over('quartal'); await s('1q'); await nav('Halbjahr'); await over('halbjahr'); await s('2h'); await m.getByRole('button', { name: '2. Halbjahr' }).click(); await over('halbjahr2'); await s('3h2');
  await nav('Stunde'); await m.evaluate(() => scrollTo(0, 900)); await m.waitForTimeout(80); await s('3s'); await m.getByRole('button', { name: 'Ausgeben' }).click(); await m.waitForTimeout(150); await over('ausgeben'); await s('4a'); await m.getByRole('button', { name: /^Beratungsbogen/ }).click(); await m.locator('.sheet-body').evaluate(e => e.scrollTo(0, 9999)); await s('5b');
  await m.getByLabel('Schließen').click(); await m.getByLabel('Einstellungen', { exact: true }).click(); await m.getByRole('button', { name: 'Stundenplan bearbeiten' }).click(); await m.waitForTimeout(250); await over('stundenplan'); await s('6p'); await m.locator('.sheet-body').evaluate(e => e.scrollTo(0, 9999)); await s('7p');
  await m.getByRole('button', { name: 'Fertig' }).click(); await nav('Stunde'); await m.locator('.tabs button, header button').filter({ hasText: 'Q1' }).first().click(); await m.evaluate(() => scrollTo(0, 0)); await m.waitForTimeout(200); await over('geplant'); await s('8l');
  await m.close();
}
await b.close();
