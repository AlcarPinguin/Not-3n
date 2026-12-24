// Stundenplan in der fertigen App (dist/), mit gestellter Uhr.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' };
const srv = createServer(async (q, r) => { const f = q.url.slice(1) || 'index.html'; try { r.writeHead(200, { 'content-type': T[f.split('.').pop()] }).end(await readFile('dist/' + f)); } catch { r.writeHead(404).end(); } }).listen(4188);
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }), ctx = await b.newContext({ viewport: { width: 820, height: 1180 }, locale: 'de-DE', timezoneId: 'Europe/Berlin' }), p = await ctx.newPage(), errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const btn = (n, o = {}) => p.getByRole('button', { name: n, ...o }), nav = t => p.locator('nav').getByRole('button', { name: t, exact: true }).click(), ok = m => console.log('ok', m), days = () => p.locator('.days button').count();
const at = async t => { await p.clock.setFixedTime(new Date(t)); };
await at('2027-01-14T10:20:00+01:00'); // Donnerstag, 3. Stunde
await p.goto('http://localhost:4188/'); const f = p.locator('input[type=password]'); await f.nth(0).fill('Tafel und Kreide'); await f.nth(1).fill('Tafel und Kreide'); await btn('App einrichten').click();
for (const [k, fach] of [['9a', 'Chemie'], ['Q1', 'Biologie']]) {
  await btn('Neuer Kurs').last().click(); await p.getByLabel('Klasse oder Kurs').last().fill(k); await p.getByLabel('Fach', { exact: true }).last().fill(fach); await btn('Kurs anlegen').click();
  await p.locator('input[type=file]').setInputFiles({ name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('Nachname;Vorname\nMüller;Ben\nAdler;Mila\n') }); await btn('2 Namen übernehmen').click();
}
const open = async () => { await p.getByLabel('Einstellungen', { exact: true }).click(); await btn('Stundenplan bearbeiten').click(); };
await open(); const sh = p.locator('.sheet'), cell = n => sh.getByRole('button', { name: n });
await sh.getByRole('button', { name: 'Q1 Biologie' }).click(); await cell('Do, 3. Stunde').click(); await cell('Di, 8. Stunde').click(); await cell('Di, 9. Stunde').click();
await sh.getByRole('button', { name: '9a Chemie' }).click(); await cell('Do, 4. Stunde').click(); await cell('Mo, 1. Stunde').click(); await cell('Mo, 1. Stunde').click(); assert.match(await cell('Mo, 1. Stunde').getAttribute('aria-label'), /frei$/);
assert.ok(await p.getByText('Osterferien').isVisible()); await p.getByLabel('Plan gilt ab').fill('2026-12-14'); await btn('Fertig').click(); ok('Plan eintragen');
// Q1: Di 15.12., 22.12., 12.1. (Doppelstunde) und Do 17.12., 7.1., 14.1.
await p.getByRole('button', { name: /Q1/ }).first().click(); await nav('Stunde'); assert.equal(await days(), 6); assert.match(await p.locator('main').innerText(), /3\. Stunde, 10:00 bis 10:45/); ok('rückwirkend ohne Ferien, Doppelstunde als eine Spalte');
await nav('Quartal'); assert.match(await p.locator('main').innerText(), /davon \d+ noch leer/); assert.doesNotMatch(await p.locator('tr', { hasText: 'Adler' }).first().innerText(), /1,00/);
await nav('Stunde'); await btn('Adler, Mila: abwesend').click(); assert.equal(await p.locator('.row.st-x').count(), 1); assert.equal(await btn('Alle anwesend').count(), 0); await btn('Müller, Ben: Note ++').click();
await p.locator('.days button').nth(4).click(); await btn('Entfällt').click(); await p.getByText('ist entfallen und zählt nicht').waitFor(); await btn('Hat stattgefunden').click(); await btn('Entfällt').click(); ok('erfassen und entfallen');
await p.waitForTimeout(400); await at('2027-01-19T14:20:00+01:00'); await p.reload(); await p.getByLabel('Code').fill('Tafel und Kreide'); await btn('Öffnen').click(); await p.locator('.swipe').first().waitFor();
assert.equal(await days(), 7); assert.match(await p.locator('main').innerText(), /8\.\/9\. Stunde, 14:15 bis 15:45/); assert.equal(await p.locator('.days .off').count(), 1); ok('neuer Tag: laufender Kurs offen, Spalte angelegt');
await btn('Neue Stunde').click(); assert.equal(await days(), 7); ok('Neue Stunde nutzt die geplante');
// Änderung am Plan übersteht eine Sperre mitten im Bearbeiten
await open(); await sh.getByRole('button', { name: 'Leeren' }).click(); await cell('Do, 3. Stunde').click(); await p.waitForTimeout(400); await p.reload(); await p.getByLabel('Code').fill('Tafel und Kreide'); await btn('Öffnen').click(); await p.locator('.swipe').first().waitFor();
assert.equal(await days(), 5); ok('Planwechsel: erfasste und entfallene Stunden bleiben, leere verschwinden'); // 4 Di (einer entfallen) + erfasster Do 14.1.
assert.deepEqual(errs, []); ok('keine Fehler'); await b.close(); srv.close();
