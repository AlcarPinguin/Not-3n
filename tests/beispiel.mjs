// Spielt die Beispieldatei auf iPad, iPhone und Laptop ein und geht alle Ansichten durch. Aufruf: node tests/beispiel.mjs <Datei>
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' }, F = process.argv[2];
const srv = createServer(async (q, r) => { const f = q.url.slice(1) || 'index.html'; try { const b = await readFile('dist/' + f); r.writeHead(200, { 'content-type': T[f.split('.').pop()] }).end(b); } catch { r.writeHead(404).end(); } }).listen(4197), b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
await Promise.all([['ipad', 820, 1180], ['iphone', 390, 844], ['laptop', 1440, 900]].map(async ([n, width, height]) => {
  const p = await (await b.newContext({ viewport: { width, height }, locale: 'de-DE' })).newPage(), errs = [], btn = (x, o) => p.getByRole('button', { name: x, ...o }), nav = t => p.locator('nav').getByRole('button', { name: t, exact: true }).click();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); await p.clock.install({ time: new Date('2026-12-24T09:00:00+01:00') }); await p.goto('http://localhost:4197/');
  await btn(/^Daten von einem anderen/).click(); await p.locator('input[type=file]').setInputFiles(F); await p.getByLabel('Code dieser').fill('Kreide und Tafel'); await btn('Einspielen').click(); await p.locator('nav').waitFor();
  const tabs = await p.locator('.tabs button:not(.add)').count(); assert.equal(tabs, 5);
  for (let i = 0; i < tabs - 1; i++) {
    await p.locator('.tabs button').nth(i).click(); await nav('Stunde'); const d = await p.locator('.days').innerText(); assert.doesNotMatch(d, /2[3-6]\.12\./); if (i === 0) await p.screenshot({ path: `shots/bsp-${n}-stunde.png` });
    for (const v of ['Quartal', 'Halbjahr', 'Arbeiten', 'Kurs']) { await nav(v); await p.waitForTimeout(60); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} ${v} zu breit`); if (i === 0) await p.screenshot({ path: `shots/bsp-${n}-${v}.png` }); }
    await nav('Halbjahr'); await btn('Ausgeben', { exact: true }).click(); await btn(/^Detailbericht/).click(); const [f] = await Promise.all([p.waitForEvent('download'), btn('PDF erstellen').click()]); assert.equal((await readFile(await f.path())).subarray(0, 5).toString(), '%PDF-');
  }
  await p.getByLabel('Einstellungen', { exact: true }).click(); await p.getByLabel('Angezeigtes Schuljahr').selectOption('2025/26'); await btn('Stundenplan bearbeiten').click(); await p.screenshot({ path: `shots/bsp-${n}-plan.png` }); await p.getByText('Ferien NRW automatisch').scrollIntoViewIfNeeded(); await p.screenshot({ path: `shots/bsp-${n}-ferien.png` }); await btn('Fertig').click(); await nav('Halbjahr'); await btn('2. Halbjahr').click(); assert.equal(await p.locator('main tbody tr').count(), 26);
  await p.getByLabel('Einstellungen', { exact: true }).click(); await btn('Änderungsverlauf').click(); await p.screenshot({ path: `shots/bsp-${n}-verlauf.png` }); assert.deepEqual(errs, []); console.log('ok', n);
}));
await b.close(); srv.close();
