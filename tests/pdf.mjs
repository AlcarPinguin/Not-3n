import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }), p = await b.newPage({ viewport: { width: 820, height: 1180 } });
await p.goto('file://' + process.cwd() + '/dist-demo/index.html'); await p.waitForSelector('.row');
const nav = t => p.locator('nav').getByRole('button', { name: t, exact: true }).click();
const pdf = async (open, f, mode) => { await p.getByRole('button', { name: open }).click(); await p.getByRole('button', { name: mode, exact: true }).click(); const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'PDF erstellen' }).click()]); await d.saveAs('shots/out/' + f); };
await p.screenshot({ path: 'shots/n1.jpg', type: 'jpeg' });
// jede Ausgabe in jedem Zeitraum
for (const v of ['Quartal', 'Halbjahr']) { await nav(v); await p.screenshot({ path: `shots/t_${v}.jpg`, type: 'jpeg' }); }
await p.setViewportSize({ width: 1180, height: 820 }); await p.screenshot({ path: 'shots/t_quer.jpg', type: 'jpeg' }); await p.setViewportSize({ width: 820, height: 1180 });
const B = n => p.locator('.sheet').getByRole('button', { name: n });
for (const [u, x] of [['Quartal', '1. Quartal'], ['Halbjahr', '1. Halbjahr'], ['Halbjahr', '2. Halbjahr'], ['Schuljahr', null]]) for (const [k, who] of [['Nur Statistik'], ['Detailbericht', 'Ganzer Kurs'], ['Detailbericht', 'Lindner, Sophie'], ['Beratungsbogen', 'Lindner, Sophie'], ['Rückmeldebogen', 'Adler, Mila']]) {
  await p.getByRole('button', { name: 'Ausgeben', exact: true }).click(); await p.getByRole('button', { name: u, exact: true }).last().click(); if (x) await B(x).click(); await B(new RegExp('^' + k)).click(); if (who) await p.getByLabel('Für wen').selectOption({ label: who }); await B('Klarnamen').click();
  if (k === 'Nur Statistik' && u === 'Quartal') await p.screenshot({ path: 'shots/t_aus.jpg', type: 'jpeg' });
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }), B('PDF erstellen').click()]); await d.saveAs(`shots/out/z_${u}${x?.[0] ?? ''}_${k}_${who?.[0] ?? ''}.pdf`); await p.waitForSelector('dialog', { state: 'detached' });
}
const m = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await m.goto('file://' + process.cwd() + '/dist-demo/index.html'); await m.waitForSelector('.swipe');
const cdp = await m.context().newCDPSession(m), y = (await m.locator('.swipe').nth(2).boundingBox()).y + 30, T = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y }] });
await T('touchStart', 330); for (const x of [310, 280, 220, 150]) await T('touchMove', x); await T('touchEnd'); await m.waitForTimeout(300); await m.screenshot({ path: 'shots/n3.jpg', type: 'jpeg' }); console.log('offen', await m.locator('.acts:not([inert])').count(), 'Überlauf', await m.evaluate(() => document.documentElement.scrollWidth - innerWidth));
await b.close();
