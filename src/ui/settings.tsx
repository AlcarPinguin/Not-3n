import { useRef, useState } from 'preact/hooks';
import { defaultYearCfg, fmtDate, isDate, nextYear, today, yearCfg, type YearCfg } from '../lib/model';
import { weak } from '../lib/crypto';
import { applyUpdate, checkUpdate } from '../lib/update';
import { Field, Icon, Logo, Sheet, Switch, Text, ask, toast, useStore } from './base';
import { deliver } from './files';
import { History } from './news';
import { MIN, Restore } from './gate';

export function useBackup() {
  const s = useStore();
  return async () => {
    dispatchEvent(new Event('app-commit'));
    const b = new Blob([await s.backup(new Date().toISOString())], { type: 'application/json' });
    const name = `Not-3n_Sicherung_${today()}.json`;
    let r = await deliver(b, name);
    if (r === 'retry' && (await ask('Sicherung ist fertig', 'Wähle im nächsten Schritt „In Dateien sichern“.', 'Sichern'))) r = await deliver(b, name);
    if (r === 'done') { s.edit(x => { x.settings.lastBackup = today(); }); toast('Sicherung erstellt'); }
  };
}
export function Settings({ close, setYear, update, plan, sync }: { sync: () => void; plan: () => void; close: () => void; setYear: (y: string) => void; update: boolean }) {
  const s = useStore(), g = s.state.settings, y = yearCfg(g, g.year), backup = useBackup(), [code, setCode] = useState(false), [hist, setHist] = useState(false), [res, setRes] = useState(false), [chk, setChk] = useState(''), busy = useRef(false);
  const years = [...new Set([...Object.keys(g.years), ...s.state.courses.map(c => c.year), g.year, nextYear(g.year)])].sort();
  const setQ = (i: number, v: string) => {
    if (!isDate(v)) return;
    const n = [...y] as YearCfg; n[i] = v;
    if (n.some((d, k) => k && d <= n[k - 1]!)) return toast('Die Quartale müssen nacheinander beginnen.');
    s.edit(x => { x.settings.years[g.year] = n; });
  };
  const check = async () => {
    if (busy.current) return; busy.current = true; setChk('Suche läuft …');
    const r = await checkUpdate(); busy.current = false;
    setChk({ new: 'Eine neue Version ist bereit.', current: 'Die App ist aktuell.', offline: 'Keine Verbindung. Versuche es später mit Internet.', none: 'In der Vorschau gibt es keine Updates.' }[r]);
  };
  const old = s.state.courses.filter(c => c.year === g.year);
  const wipeYear = async () => {
    if (!(await ask(`Schuljahr ${g.year} löschen?`, `${old.length} Kurse mit allen Namen und Noten werden gelöscht. Das lässt sich nicht rückgängig machen. Denke auch an alte Sicherungsdateien.`, 'Schuljahr löschen', true))) return;
    for (const c of old) s.removeCourse(c.id); toast('Schuljahr gelöscht');
  };
  const wipe = async () => { if (await ask('Alles löschen?', 'Alle Kurse, Namen, Noten und Einstellungen werden von diesem Gerät gelöscht.', 'Weiter', true) && await ask('Wirklich alles löschen?', 'Ohne Sicherungsdatei sind die Daten endgültig weg.', 'Endgültig löschen', true)) await s.wipe(); };
  return <Sheet wide title="Einstellungen" close={close}>
    <section><h3>Schuljahr</h3>
      <Field label="Angezeigtes Schuljahr"><select value={g.year} onChange={e => setYear(e.currentTarget.value)}>{years.map(v => <option key={v}>{v}</option>)}</select></Field>
      <div class="two">{[0, 1, 2, 3].map(i => <Field key={i} label={`${i + 1}. Quartal beginnt am`}><input type="date" value={y[i]} onChange={e => { setQ(i, e.currentTarget.value); e.currentTarget.value = yearCfg(s.state.settings, g.year)[i]!; }} /></Field>)}</div>
      <p class="muted">Trage hier die Termine deiner Schule ein. Stunden und Arbeiten werden nach Datum zugeordnet. <button class="link" onClick={() => s.edit(x => { x.settings.years[g.year] = defaultYearCfg(g.year); })}>Voreinstellung</button></p>
    </section>
    <section><h3>Stundenplan</h3><p>{g.plans?.[g.year]?.slots.length ? 'Zu jeder Stunde im Plan entsteht an ihrem Tag automatisch eine Spalte für Noten.' : 'Hinterlege deinen Stundenplan, dann entsteht zu jeder Stunde an ihrem Tag automatisch eine Spalte für Noten.'}</p><div class="btns"><button class="btn" onClick={plan}>Stundenplan bearbeiten</button></div></section>
    <section><h3>Weitere Geräte</h3><p>{g.lastSync ? `Zuletzt abgeglichen am ${fmtDate(g.lastSync)}.` : 'Nutze deine Noten auch auf iPhone, iPad oder Laptop.'} Der Abgleich läuft über eine verschlüsselte Datei, ohne fremden Server.</p><div class="btns"><button class="btn" onClick={sync}>Geräte abgleichen</button></div></section>
    <section><h3>Noten</h3><Switch label="Kommentar nach jeder Note anbieten" hint="Öffnet nach dem Antippen einer Note unten ein kleines Fenster." on={!g.quiet} set={b => s.edit(x => { x.settings.quiet = !b; })} /></section>
    <section><h3>Angaben auf Ausdrucken</h3><div class="two"><Field label="Schule"><Text value={g.school} maxLength={80} on={v => s.edit(x => { x.settings.school = v.trim(); })} /></Field><Field label="Lehrkraft"><Text value={g.teacher} maxLength={60} on={v => s.edit(x => { x.settings.teacher = v.trim(); })} /></Field></div></section>
    <section><h3>Sicherung</h3><p>{g.lastBackup ? `Letzte Sicherung am ${fmtDate(g.lastBackup)}.` : 'Es gibt noch keine Sicherung.'} Die Datei ist mit deinem Code verschlüsselt. Geht das Gerät verloren, kommst du nur mit Datei und Code wieder an die Noten.</p>
      <div class="btns"><button class="btn main" onClick={backup}>Sicherung erstellen</button><button class="btn" onClick={() => setRes(true)}>Sicherung einspielen</button></div></section>
    <section><h3>Sperre</h3><Field label="Automatisch sperren nach"><select value={String(g.lockMin)} onChange={e => { const v = Number(e.currentTarget.value); s.edit(x => { x.settings.lockMin = v; }); }}>{[1, 2, 5, 10, 20, 45].map(n => <option key={n} value={String(n)}>{n} {n === 1 ? 'Minute' : 'Minuten'}</option>)}</select></Field><div class="btns"><button class="btn" onClick={() => setCode(true)}>Code ändern</button></div></section>
    <section><h3><Logo /> Version {__VERSION__}</h3><p>{update ? 'Eine neue Version ist bereit.' : chk || 'Neue Versionen lädt die App im Hintergrund und fragt vor dem Wechsel. Deine Daten bleiben dabei erhalten.'}</p><div class="btns">{update ? <button class="btn main" onClick={async () => { dispatchEvent(new Event('app-commit')); await s.flush(); if (!s.error) applyUpdate(); }}>Jetzt aktualisieren</button> : <button class="btn" onClick={check}>Nach Updates suchen</button>}<button class="btn" onClick={() => setHist(true)}>Änderungsverlauf</button></div></section>
    <section><h3>Datenschutz</h3><p>Alle Daten liegen verschlüsselt (AES-256) nur auf deinen eigenen Geräten. Die App überträgt keine Schülerdaten und enthält keine Statistik- oder Werbedienste. Dateien, die du ausgibst, sind nicht verschlüsselt, Sicherungen schon.</p>
      <div class="btns"><button class="btn danger-text" disabled={!old.length} onClick={wipeYear}>Schuljahr {g.year} löschen</button><button class="btn danger-text" onClick={wipe}>Alles löschen</button></div></section>
    {hist && <History close={() => setHist(false)} />}
    {code && <CodeSheet close={() => setCode(false)} />}
    {res && <Sheet title="Sicherung einspielen" close={() => setRes(false)}><p>Die Sicherung ersetzt alles, was jetzt in der App steht. Bei einer Sicherung gilt danach der Code, mit dem sie erstellt wurde.</p><Restore done={() => { setRes(false); close(); toast('Sicherung eingespielt'); }} /></Sheet>}
  </Sheet>;
}
function CodeSheet({ close }: { close: () => void }) {
  const s = useStore(), [a, setA] = useState(''), [b, setB] = useState(''), [c, setC] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: Event) => { e.preventDefault(); const w = weak(b, MIN); if (w) return setErr(w); if (b !== c) return setErr('Die neuen Codes stimmen nicht überein.'); setBusy(true); try { await s.changeCode(a, b); toast('Code geändert'); close(); } catch (x) { setErr((x as Error).message); } setBusy(false); };
  return <Sheet title="Code ändern" close={close}><form onSubmit={go}><Field label="Bisheriger Code"><input type="password" autocomplete="current-password" value={a} onInput={e => setA(e.currentTarget.value)} /></Field><Field label="Neuer Code" hint="Ältere Sicherungen öffnest du weiter mit dem alten Code."><input type="password" autocomplete="new-password" value={b} onInput={e => setB(e.currentTarget.value)} /></Field><Field label="Neuer Code, noch einmal"><input type="password" autocomplete="new-password" value={c} onInput={e => setC(e.currentTarget.value)} /></Field>{err && <p class="err" role="alert">{err}</p>}<button class="btn main" disabled={busy}><Icon n="lock" s={20} />Code ändern</button></form></Sheet>;
}
