// Simuliert iPad und iPhone mit WebKit, der Technik von Safari (WebKitGTK, nur Linux):
//   apt install webkit2gtk-driver xvfb python3-gi gir1.2-webkit2-4.1 && npm run build && node tests/webkit.mjs [ipad|iphone|mini|klein]
// Bildschirmgröße, Kennung, Touch-Angaben, Home-Bildschirm-Modus und Teilen-Menü sind nachgestellt. Ein echtes Gerät ersetzt das nicht.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const PAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', TEL = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const DEV = { ipad: [820, 1180, PAD, 1], quer: [1180, 820, PAD, 2], mini: [744, 1133, PAD, 3], iphone: [390, 844, TEL, 4], klein: [320, 568, TEL, 5] };
const only = process.argv.slice(2), names = only.length ? only : Object.keys(DEV), sleep = ms => new Promise(r => setTimeout(r, ms));
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', png: 'image/png', webmanifest: 'application/manifest+json' };
await mkdir('shots/webkit', { recursive: true });
let bad = 0;
await Promise.all(names.map(n => run(n).catch(e => { bad++; console.log(n, 'FEHLER', e.stack.split('\n').slice(0, 6).join('\n')); })));
process.exit(bad ? 1 : 0);

async function run(name) {
  const [w, h, ua, k] = DEV[name], disp = `:${90 + k}`, kids = [], ok = m => console.log(name, 'ok', m);
  let now = '2027-01-14T10:20:00+01:00', alone = false;
  const mock = () => `(()=>{const D=Date,off=${Date.parse(now)}-D.now();window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)}static now(){return D.now()+off}};
    const def=(k,v)=>Object.defineProperty(navigator,k,{value:v,configurable:true});def('maxTouchPoints',5);def('standalone',${alone});window.__err=[];window.__shared=[];
    addEventListener('error',e=>__err.push(e.message));addEventListener('unhandledrejection',e=>__err.push(String(e.reason&&e.reason.stack||e.reason)));const ce=console.error;console.error=(...a)=>{__err.push(a.map(String).join(' '));ce(...a)};
    def('canShare',()=>true);def('share',async o=>{const f=o.files[0],b=new Uint8Array(await f.arrayBuffer());__shared.push({n:f.name,t:f.type,s:b.length,x:/json|csv/.test(f.type)?new TextDecoder().decode(b):String.fromCharCode(...b.subarray(0,5))})})})()`;
  const srv = createServer(async (q, r) => {
    const f = q.url.split('?')[0].slice(1) || 'index.html';
    if (f === 'mock.js') return r.writeHead(200, { 'content-type': T.js, 'cache-control': 'no-store' }).end(mock());
    try { let b = await readFile('dist/' + f); if (f === 'index.html') b = b.toString().replace('<meta charset="utf-8">', '<meta charset="utf-8"><script src="/mock.js"></script>'); r.writeHead(200, { 'content-type': T[f.split('.').pop()], 'cache-control': 'no-store' }).end(b); } catch { r.writeHead(404).end(); }
  }).listen(4500 + k);
  const start = (c, a, env) => { const p = spawn(c, a, { stdio: 'ignore', env: { ...process.env, ...env } }); kids.push(p); return p; };
  const base = `http://127.0.0.1:${4600 + k}`; let sid = '';
  const wd = async (m, p, b) => { const r = await fetch(base + p, { signal: AbortSignal.timeout(20000), method: m, body: b ? JSON.stringify(b) : m === 'POST' ? '{}' : undefined }), j = await r.json(); if (j.value?.error) throw new Error(`${p}: ${j.value.error} ${j.value.message}`); return j.value; };
  const js = (s, ...args) => wd('POST', `/session/${sid}/execute/sync`, { script: s, args });
  const wait = async (f, what, ms = 8000) => { const t = Date.now(); for (;;) { const v = await f().catch(() => null); if (v) return v; if (Date.now() - t > ms) { await shot('fehler'); throw new Error('nicht gefunden: ' + what); } await sleep(60); } };
  const shot = async n => writeFile(`shots/webkit/${name}-${n}.png`, Buffer.from(await wd('GET', `/session/${sid}/screenshot`), 'base64'));
  // Sichtbares Element über Beschriftung, nur im obersten Dialog
  const FIND = `const [sel,t]=arguments,top=[...document.querySelectorAll('dialog[open]')].pop()||document,re=t&&t[0]=='/'?new RegExp(t.replace(/^\\/|\\/$/g,'')):null;
    return [...top.querySelectorAll(sel)].filter(e=>e.getClientRects().length&&!e.closest('[inert]')).find(e=>{const l=(e.getAttribute('aria-label')||e.innerText||'').replace(/\\s+/g,' ').trim();return !t||(re?re.test(l):l===t)})||null`;
  const el = (t, sel = 'button') => wait(() => js(FIND, sel, t), `${sel} „${t}“`);
  const id = e => Object.values(e)[0];
  const click = async (t, sel) => { const e = await el(t, sel); await js('arguments[0].scrollIntoView({block:"center"})', e); await wd('POST', `/session/${sid}/element/${id(e)}/click`); };
  const field = l => wait(() => js(`const top=[...document.querySelectorAll('dialog[open]')].pop()||document;const f=[...top.querySelectorAll('.field')].find(x=>x.querySelector('span').innerText.startsWith(arguments[0]));return f&&f.querySelector('input,textarea,select')`, l), 'Feld ' + l);
  const type = async (l, v) => { const e = await field(l); await wd('POST', `/session/${sid}/element/${id(e)}/clear`); await wd('POST', `/session/${sid}/element/${id(e)}/value`, { text: v }); };
  const setDate = (l, v) => field(l).then(e => js(`const e=arguments[0];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,arguments[1]);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))`, e, v));
  const file = (n, txt) => js(`const i=[...document.querySelectorAll('input[type=file]')].pop(),d=new DataTransfer();d.items.add(new File([arguments[1]],arguments[0]));i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))`, n, txt);
  const text = () => js('return document.body.innerText'), has = t => wait(async () => (await text()).includes(t), `Text „${t}“`);
  const nav = t => js('document.scrollingElement.scrollTop=0').then(() => click(t, 'nav button'));
  const errs = async w => assert.deepEqual(await js('return __err'), [], w);
  // Nichts darf seitlich überstehen, Tasten müssen fingergroß sein, Eingabefelder dürfen beim Antippen nicht zoomen (iOS: unter 16 px)
  const small = new Set();
  const layout = async where => {
    const r = await js(`const W=innerWidth,o=[],vis=e=>e.getClientRects().length&&!e.closest('[inert]'),root=[...document.querySelectorAll('dialog[open]')].pop()||document;
      if(document.documentElement.scrollWidth>W)o.push('Seite '+(document.documentElement.scrollWidth-W));
      for(const e of root.querySelectorAll('.sheet-body,.seg'))if(e.scrollWidth>e.clientWidth+1)o.push(e.className+' '+(e.scrollWidth-e.clientWidth)+' '+e.innerText.slice(0,30));
      for(const e of root.querySelectorAll('button,input,select,textarea,h2,p,label,table'))if(vis(e)&&!e.closest('.tabs,.days,.scroll,.preview,.acts')){const b=e.getBoundingClientRect();if(b.right>W+1||b.left<-1)o.push('raus '+e.tagName+' '+(e.innerText||e.type||'').slice(0,20))}
      for(const e of root.querySelectorAll('input,select,textarea'))if(vis(e)&&e.type!='range'&&parseFloat(getComputedStyle(e).fontSize)<16)o.push('Zoom '+e.type);
      const s=[];for(const e of root.querySelectorAll('button'))if(vis(e)){const b=e.getBoundingClientRect();if(b.width<34||b.height<36)s.push((e.getAttribute('aria-label')||e.innerText).slice(0,24)+' '+Math.round(b.width)+'x'+Math.round(b.height))}
      return [o,s]`);
    r[1].forEach(x => small.add(where + ': ' + x)); assert.deepEqual(r[0], [], 'Layout ' + where);
  };
  const drag = async (t, dx) => { const e = await el(t, '.who'), r = await js('arguments[0].scrollIntoView({block:"center"});const b=arguments[0].getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]', e), x = Math.round(Math.max(r[0], dx < 0 ? w * 0.6 : 40)), y = Math.round(r[1]), P = (px, d) => ({ type: 'pointerMove', duration: d, x: Math.round(px), y });
    await wd('POST', `/session/${sid}/actions`, { actions: [{ type: 'pointer', id: 'f', parameters: { pointerType: 'mouse' }, actions: [P(x, 0), { type: 'pointerDown', button: 0 }, P(x + dx / 3, 60), P(x + dx, 90), { type: 'pointerUp', button: 0 }] }] }); await sleep(260); };
  const go = async () => { await wd('POST', `/session/${sid}/url`, { url: `http://localhost:${4500 + k}/` }); await wait(() => js('return document.querySelector("#app").childElementCount>0'), 'Start'); };
  const unlock = async () => { await type('Code', 'Tafel und Kreide'); await click('Öffnen'); await wait(() => js('return !!document.querySelector("nav")'), 'Kurse'); await sleep(150); };
  try {
    start('Xvfb', [disp, '-screen', '0', '1400x1500x24']); await sleep(500);
    start('WebKitWebDriver', [`--port=${4600 + k}`], { DISPLAY: disp, WEBKIT_DISABLE_COMPOSITING_MODE: '1', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', W: w, H: h, UA: ua, LANG: 'C.UTF-8', TZ: 'Europe/Berlin' });
    await wait(() => fetch(base + '/status'), 'Treiber');
    const s = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: process.cwd() + '/tests/webkit-fenster.py', args: [] } } } });
    sid = s.sessionId; await go();
    const sz = await js('return [innerWidth,innerHeight]'); assert.equal(sz[0], w, 'Breite ' + sz);
    await has('Home-Bildschirm'); await layout('Installation'); await shot('0install'); ok(`Installationshinweis, WebKit ${s.capabilities.browserVersion}, ${sz}`);
    alone = true; await go(); await has('Code festlegen'); await layout('Einrichtung'); await type('Code', 'Tafel und Kreide'); await type('Code wiederholen', 'Tafel und Kreide'); await click('App einrichten'); await has('Lege deinen ersten Kurs an'); ok('Einrichtung mit Verschlüsselung');
    for (const [kurs, fach] of [['9a', 'Chemie'], ['Q1', 'Biologie']]) {
      await click('Neuer Kurs'); await type('Klasse oder Kurs', kurs); await type('Fach', fach); await layout('Neuer Kurs'); await click('Kurs anlegen'); await has('CSV importieren');
      await file('liste.csv', 'Nr;Nachname;Vorname\n1;Müller;Ben\n2;Şahin;Elif\n3;von Hohenstein-Wallersbach;Maximilian Alexander\n4;Adler;Mila\n'); await layout('Import'); await click('4 Namen übernehmen'); await has('4 Schülerinnen'); await layout('Kurs');
    }
    ok('Kurse, CSV-Import');
    const plan = async () => { await click('Einstellungen'); await layout('Einstellungen'); await click('Stundenplan bearbeiten'); await has('Wähle einen Kurs'); };
    await plan(); await layout('Stundenplan'); await click('9a Chemie'); await click('/^Do, 3. Stunde'); await click('/^Di, 8. Stunde'); await click('/^Di, 9. Stunde'); await click('Q1 Biologie'); await click('ungerade KW'); await click('/^Mo, 1. Stunde'); await click('Ferien NRW eintragen');
    await setDate('Plan gilt ab', '2026-12-14'); await click('Unterrichtszeiten ändern', 'summary'); await layout('Stundenplan offen'); await shot('1zeiten'); await js('document.querySelector("dialog .sheet-body").scrollTop=0'); await sleep(80); await shot('1plan'); await click('Fertig');
    await click('/^9a/', '.tabs button'); await nav('Stunde'); await has('3. Stunde, 10:00 bis 10:45'); assert.equal(await js('return document.querySelectorAll(".days button").length'), 6); await layout('Stunde leer'); await shot('2leer'); ok('Stundenplan, 6 Spalten');
    await drag('/^Müller/', -180); assert.equal(await js('return document.querySelectorAll(".acts:not([inert])").length'), 1, 'Wischen öffnet'); await shot('3wisch'); await click('verspätet', '.acts button'); await sleep(250); assert.equal(await js('return document.querySelectorAll(".row.st-l").length'), 1);
    assert.equal(await js('return document.querySelectorAll(".row.st-p").length'), 3); await click('Müller, Ben: Note ++'); await wait(() => js('return !!document.querySelector(".pop")'), 'Kommentar-Fenster'); await layout('Kommentar'); await js(`const e=document.querySelector('.pop select');e.value='mit+';e.dispatchEvent(new Event('change',{bubbles:true}))`); await sleep(80); await type('Eigener Kommentar', 'Toller Versuch'); await shot('4a'); await click('Şahin, Elif: Note −−'); await sleep(80); assert.match(await js('return document.querySelector(".who em").textContent'), /von sich aus. Toller Versuch/); await click('Fertig'); await click('Şahin, Elif: Material vorhanden'); await click('/^Adler, Mila: anwesend/', '.who'); await sleep(250); await click('abwesend', '.acts button'); await click('Alle als belehrt eintragen'); await sleep(250); await layout('Stunde'); await shot('4stunde'); ok('Wischen, Noten, Material, Belehrung');
    await click('/^Donnerstag/'); await type('Thema', 'Säuren und Basen'); await click('Fertig'); await has('Säuren und Basen'); await errs('Stunde');
    await nav('Arbeiten'); await click('Neue Arbeit'); await layout('Arbeit'); await click('Noten eintragen'); for (const g of ['2+', '3', '4−', '1']) await click(g, '.pad button'); await layout('Noten'); await shot('5arbeit');
    await nav('Quartal'); await layout('Quartal'); assert.match((await text()).replace(/\s+/g, ' '), /1,00/); await click('Einzelne Stunden'); await layout('Matrix'); await shot('6matrix'); await nav('Halbjahr'); await layout('Halbjahr'); await shot('7halb'); await click('2. Halbjahr'); await layout('Halbjahr 2'); await click('1. Halbjahr'); ok('Arbeiten, Quartal, Halbjahr');
    await click('/^Rückmeldebogen Müller/'); await layout('Bogen'); await type('Bemerkung', 'Ben arbeitet gut mit.'); await click('Ausgeben'); await layout('Ausgeben'); await shot('8aus');
    for (const [art, knopf, mag] of [['/^Beratungsbogen', 'PDF erstellen', '%PDF-'], ['/^Detailbericht', 'PDF erstellen', '%PDF-'], ['/^Rückmeldebogen', 'PDF erstellen', '%PDF-'], ['/^Detailbericht', 'CSV Auswertung', 'csv']]) {
      if (!(await js('return !!document.querySelector("dialog")'))) await click('Ausgeben'); await js('__shared.length=0'); await click(art); await click(knopf); const f = await wait(() => js('return __shared[0]'), art + knopf, 15000); assert.ok(f.s > 200); if (mag !== 'csv') assert.equal(f.x, mag); else assert.doesNotMatch(f.x, /Müller|Mila/); await wait(async () => !(await js('return !!document.querySelector("dialog")')), 'Dialog zu');
    }
    await errs('Ausgabe'); ok('PDF und CSV über das Teilen-Menü');
    await js('__shared.length=0'); await click('Jetzt sichern'); const sich = await wait(() => js('return __shared[0]'), 'Sicherung'); assert.doesNotMatch(sich.x, /Müller|Chemie/);
    await sleep(500); now = '2027-01-19T14:20:00+01:00'; await go(); await has('Öffnen'); await layout('Sperre'); await unlock(); await has('8./9. Stunde, 14:15 bis 15:45'); assert.equal(await js('return document.querySelectorAll(".days button").length'), 7); ok('Neustart, Daten erhalten, Kurs nach Uhrzeit');
    // Sperre bei offener Rückfrage: keine Namen auf dem Sperrbildschirm
    await nav('Kurs'); await click('/^Müller, Ben/'); await click('Löschen'); await has('Müller, Ben löschen?'); await js('document.querySelector("[aria-label=Sperren]").click()'); await has('Öffnen'); await sleep(200); assert.doesNotMatch(await text(), /Müller/, 'Name auf dem Sperrbildschirm'); await unlock(); ok('Sperre ohne Namen');
    // Service Worker und Sicherung
    assert.ok(await js('return !!navigator.serviceWorker')); await wait(() => js('return !!navigator.serviceWorker.controller'), 'Service Worker').then(() => ok('Service Worker aktiv'));
    await click('Einstellungen'); await click('Geräte abgleichen'); await type('Passwort', 'Regen über dem Pausenhof'); await type('Passwort wiederholen', 'Regen über dem Pausenhof'); await click('Passwort festlegen'); await layout('Abgleich'); await js('__shared.length=0'); await click('Datei speichern'); const abgl = await wait(() => js('return __shared[0]'), 'Abgleichdatei'); assert.equal(abgl.n, 'Not-3n-Abgleich.json'); assert.doesNotMatch(abgl.x, /Müller|Chemie|Pausenhof/); await file('a.json', abgl.x); await has('Alles war schon'); await shot('abgleich'); await click('Schließen'); ok('Abgleichdatei speichern und öffnen');
    await click('Einstellungen'); await click('Sicherung einspielen'); await file('s.json', sich.x); await type('Code dieser Datei', 'Tafel und Kreide'); await click('Einspielen'); await has('Sicherung eingespielt'); await click('/^9a/', '.tabs button'); await nav('Halbjahr'); await click('/^Rückmeldebogen Müller/'); assert.equal(await field('Bemerkung').then(e => js('return arguments[0].value', e)), 'Ben arbeitet gut mit.'); ok('Sicherung einspielen');
    await errs('Ende'); if (small.size) console.log(name, 'kleine Tasten:', [...small].join(' | ')); ok('keine Skriptfehler');
  } catch (e) { await shot('fehler').catch(() => {}); const x = await js('return __err').catch(() => []); if (x?.length) e.stack = e.message + '\n' + x.join('\n'); throw e; }
  finally { await wd('DELETE', `/session/${sid}`).catch(() => {}); kids.reverse().forEach(p => p.kill()); srv.close(); srv.closeAllConnections(); }
}
