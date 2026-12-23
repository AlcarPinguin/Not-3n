import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtDate, today } from '../lib/model';
import type { Merged } from '../lib/merge';
import { updatePlan } from '../lib/plan';
import { weak } from '../lib/crypto';
import { NeedCode, type Store } from '../lib/store';
import { Field, Sheet, toast, useStore } from './base';
import { deliver } from './files';

/** Spalten aus dem Stundenplan auf den Stand von heute bringen und sichern */
export function refreshPlan(s: Store) {
  const r = updatePlan(s.state, today());
  r.courses.forEach(x => s.course(x, () => {})); if (r.moved) s.edit(() => {});
}
const n = (k: number, one: string, more: string) => `${k} ${k === 1 ? one : more}`;
function say(m: Merged) {
  const l = [m.changed && n(m.changed, 'Änderung', 'Änderungen'), m.added.length && `${n(m.added.length, 'neuer Kurs', 'neue Kurse')} (${m.added.join(', ')})`, m.removed.length && `${n(m.removed.length, 'Kurs', 'Kurse')} gelöscht (${m.removed.join(', ')})`].filter(Boolean);
  return l.length ? `Übernommen: ${l.join(', ')}.` : 'Alles war schon auf demselben Stand.';
}
const NAME = 'Not-3n-Abgleich.json', PW = 10;
/** Dauerhaft verbundene Datei: nur Chrome und Edge. Safari kann das nicht, dort öffnet und sichert man sie von Hand. */
interface Handle { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>; queryPermission(o: object): Promise<string>; requestPermission(o: object): Promise<string> }
type Picker = { showOpenFilePicker?(o: object): Promise<Handle[]>; showSaveFilePicker?(o: object): Promise<Handle> };
const W = window as unknown as Picker, CAN = !__DEMO__ && !!W.showOpenFilePicker && !!W.showSaveFilePicker, RW = { mode: 'readwrite' };
const TYPES = { types: [{ description: 'Not-3n Abgleich', accept: { 'application/json': ['.json'] } }] };

async function take(s: Store, text: string, pw?: string) {
  dispatchEvent(new Event('app-commit'));
  const m = await s.merge(text, pw); s.edit(x => { x.settings.lastSync = today(); if (pw && JSON.parse(text).sync) x.settings.syncPw = pw; }); refreshPlan(s); return m;
}
const make = async (s: Store) => { dispatchEvent(new Event('app-commit')); await s.flush(); return new Blob([await s.syncFile(s.state.settings.syncPw!, new Date().toISOString())], { type: 'application/json' }); };
/** Verbundene Datei lesen, zusammenführen, zurückschreiben. Schreibt nie, wenn das Lesen gescheitert ist. */
async function sync(s: Store, h: Handle, pw?: string) {
  const t = await (await h.getFile()).text(), m = t.trim() ? await take(s, t, pw) : null;
  const b = await make(s), w = await h.createWritable(); await w.write(b); await w.close(); s.edit(x => { x.settings.lastSync = today(); }); return m;
}
let running = false;
/** Beim Öffnen der App, ohne Rückfrage, sofern der Browser die Datei noch freigibt */
export async function autoSync(s: Store) {
  if (!CAN || running || !s.state.settings.syncPw) return;
  running = true;
  try { const h = (await s.file()) as Handle | undefined; if (h && (await h.queryPermission(RW)) === 'granted' && s.phase === 'open') { const m = await sync(s, h); if (m && (m.changed || m.added.length || m.removed.length)) toast(say(m)); } }
  catch (e) { console.warn('Abgleich', (e as Error).name); if (s.phase === 'open') toast('Der Abgleich hat nicht geklappt. Bitte in den Einstellungen prüfen.'); }
  running = false;
}

export function SyncSheet({ close }: { close: () => void }) {
  const s = useStore(), g = s.state.settings, f = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const [ask1, setAsk] = useState<((pw: string) => Promise<void>) | null>(null), [pw, setPw] = useState(''), [neu, setNeu] = useState(false), [a, setA] = useState(''), [b, setB] = useState(''), [h, setH] = useState<Handle | null>(null), [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => { if (CAN) void s.file().then(x => setH((x as Handle) ?? null)); }, []);
  const run = async (job: (pw?: string) => Promise<void>, p?: string) => {
    setBusy(true); setErr(''); setMsg('');
    try { await job(p); setAsk(null); setPw(''); }
    catch (e) { const n = (e as Error).name; if (e instanceof NeedCode) setAsk(() => (x: string) => run(job, x)); else if (n !== 'AbortError') setErr(n === 'NotFoundError' ? 'Die Datei wurde nicht gefunden. Verbinde sie neu.' : n === 'NotAllowedError' ? 'Der Browser hat den Zugriff auf die Datei nicht erlaubt.' : (e as Error).message); }
    setBusy(false);
  };
  const read = (t: string) => run(async p => { const m = await take(s, t, p); setMsg(CAN ? say(m) : `${say(m)} Speichere die Datei jetzt neu, damit auch die anderen Geräte alles bekommen.`); });
  const full = (x: Handle) => run(async p => { if ((await x.requestPermission(RW)) !== 'granted') throw new Error('Ohne Zugriff auf die Datei geht der Abgleich nicht.'); const m = await sync(s, x, p); setMsg(m ? `${say(m)} Die Datei ist auf dem neuesten Stand.` : 'Die Datei ist angelegt.'); });
  const link = (open: boolean) => run(async () => { const x = open ? (await W.showOpenFilePicker!(TYPES))[0]! : await W.showSaveFilePicker!({ ...TYPES, suggestedName: NAME }); await s.file(x); setH(x); setTimeout(() => void full(x)); });
  const save = () => run(async () => {
    const x = blob ?? (await make(s)), r = await deliver(x, NAME);
    if (r === 'retry') return setBlob(x);
    setBlob(null); if (r === 'done') setMsg('Gesendet. Prüfe in „Dateien“, ob die Datei am gewünschten Ort liegt.');
  });
  const setup = (e: Event) => { e.preventDefault(); const w = weak(a, PW); if (w) return setErr(w); if (a !== b) return setErr('Die Passwörter stimmen nicht überein.'); s.edit(x => { x.settings.syncPw = a; }); setErr(''); setA(''); setB(''); setNeu(false); setBlob(null); setMsg('Passwort gemerkt. Speichere die Datei jetzt neu, damit es gilt.'); };
  const choose = <button class="btn" disabled={busy} onClick={() => f.current!.click()}>Datei öffnen</button>;
  return <Sheet title="Geräte abgleichen" close={close}>
    <p>Eine verschlüsselte Datei verbindet deine Geräte. Du wählst, wo sie liegt, zum Beispiel in iCloud Drive. Was du auf mehreren Geräten einträgst, führt die App zusammen. Bei derselben Note gilt die spätere Änderung.</p>
    <input ref={f} type="file" accept=".json,application/json" hidden onChange={async e => { const x = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (x) await read(await x.text()); }} />
    {ask1 && <form onSubmit={e => { e.preventDefault(); void ask1(pw); }}><Field label="Passwort dieser Datei"><input type="password" autocomplete="off" value={pw} onInput={e => setPw(e.currentTarget.value)} /></Field><button class="btn main" disabled={busy || !pw}>Zusammenführen</button></form>}
    {(!g.syncPw || neu) && !ask1 && <section><h3>{neu ? 'Neues Passwort' : 'Passwort für die Datei'}</h3><form onSubmit={setup}><Field label="Passwort" hint={`Mindestens ${PW} Zeichen, am besten ein kurzer Satz. Es gilt auf allen Geräten und lässt sich nicht zurücksetzen.`}><input type="password" autocomplete="new-password" value={a} onInput={e => setA(e.currentTarget.value)} /></Field><Field label="Passwort wiederholen"><input type="password" autocomplete="new-password" value={b} onInput={e => setB(e.currentTarget.value)} /></Field><button class="btn main" disabled={!a || !b}>Passwort festlegen</button></form>
      {!neu && <><p>Gibt es auf einem anderen Gerät schon eine Datei? Dann öffne sie hier und gib ihr Passwort ein.</p><div class="btns">{choose}</div></>}</section>}
    {g.syncPw && !neu && !ask1 && (CAN ? <section><h3>Datei auf diesem Computer</h3>
      {h ? <><p>Verbunden mit <b>{h.name}</b>. Die App gleicht beim Öffnen ab, sofern der Browser den Zugriff noch erlaubt, sonst per Knopf.</p><div class="btns"><button class="btn main" disabled={busy} onClick={() => full(h)}>Jetzt abgleichen</button><button class="btn" disabled={busy} onClick={async () => { await s.file(null); setH(null); }}>Verbindung lösen</button></div></>
        : <><p>Verbinde die Datei einmal, dann reicht künftig ein Knopf.</p><div class="btns"><button class="btn main" disabled={busy} onClick={() => link(true)}>Vorhandene Datei wählen</button><button class="btn" disabled={busy} onClick={() => link(false)}>Neue Datei anlegen</button></div></>}</section>
      : <><section><h3>1. Datei öffnen</h3><p>Hole die Einträge deiner anderen Geräte. Beim allerersten Mal gibt es noch keine Datei, dann beginne mit Schritt 2.</p><div class="btns">{choose}</div></section>
        <section><h3>2. Datei speichern</h3><p>Wähle „In Dateien sichern“ und dann iCloud Drive. Lass den Namen gleich und tippe auf „Ersetzen“, wenn du gefragt wirst.</p><div class="btns"><button class="btn main" disabled={busy} onClick={save}>{blob ? 'Datei ist fertig: speichern' : 'Datei speichern'}</button></div></section></>)}
    {msg && <p class="good" role="status">{msg}</p>}{err && <p class="err" role="alert">{err}</p>}
    {g.syncPw && !neu && <p class="muted">{g.lastSync ? `Zuletzt abgeglichen am ${fmtDate(g.lastSync)}. ` : ''}<button class="link" onClick={() => { setNeu(true); setMsg(''); }}>Passwort ändern</button></p>}
    <p class="muted">Die Datei enthält alle Namen und Noten, verschlüsselt mit AES-256. Kläre vorher mit deiner Schule, ob du sie in einer privaten Cloud ablegen darfst.</p>
  </Sheet>;
}
