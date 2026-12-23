import { useRef, useState } from 'preact/hooks';
import type { Course, Student } from '../lib/model';
import { addStudents, fmtDate, fullName, isScience, newCourse, removeStudent, renewCodes, sortStudents } from '../lib/model';
import { applyMapping, decode, guessMapping, listCsv, parseCsv, type Mapping } from '../lib/csv';
import { Field, Icon, Seg, Sheet, Switch, Text, ask, toast, useStore } from './base';
import { csvBlob, deliver, fileName } from './files';

export function NewCourse({ close, done }: { close: () => void; done: (c: Course) => void }) {
  const s = useStore(), [c] = useState(() => newCourse(s.state.settings.year)), [, r] = useState(0), re = () => r(n => n + 1);
  return <Sheet title="Neuer Kurs" close={close} foot={<button class="btn main" disabled={!c.name.trim()} onClick={() => { c.name = c.name.trim(); s.addCourse(c); done(c); }}>Kurs anlegen</button>}>
    <Field label="Klasse oder Kurs"><input value={c.name} maxLength={24} placeholder="9a" onInput={e => { c.name = e.currentTarget.value; re(); }} /></Field>
    <Field label="Fach"><input value={c.subject} maxLength={40} placeholder="Chemie" onInput={e => { c.subject = e.currentTarget.value; c.safetyOn = isScience(c.subject); re(); }} /></Field>
    <Switch label="Sicherheitsbelehrung kontrollieren" hint="Zeigt vor jedem Namen einen roten oder grünen Punkt." on={c.safetyOn} set={b => { c.safetyOn = b; re(); }} />
  </Sheet>;
}

export function CourseView({ c, gone }: { c: Course; gone: () => void }) {
  const s = useStore(), up = (f: () => void) => s.course(c, f), file = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<string[][] | null>(null), [st, setSt] = useState<Student | 'new' | null>(null);
  const load = async (f?: File) => {
    if (!f) return;
    if (/\.(xlsx?|numbers)$/i.test(f.name)) return toast('Bitte die Liste zuerst als CSV exportieren.');
    try { const r = parseCsv(decode(await f.arrayBuffer())); if (r.length) setRows(r); else toast('Die Datei ist leer.'); } catch { toast('Die Datei konnte nicht gelesen werden.'); }
  };
  const del = async () => {
    if (!(await ask(`Kurs ${c.name} löschen?`, `Alle Noten, Stunden und ${c.students.length} Namen dieses Kurses werden gelöscht, beim nächsten Abgleich auch auf deinen anderen Geräten. Das lässt sich nicht rückgängig machen. Vorhandene Sicherungsdateien enthalten sie weiterhin.`, 'Kurs löschen', true))) return;
    gone(); s.removeCourse(c.id); toast('Kurs gelöscht');
  };
  return <div class="cols">
    <section>
      <div class="bar"><h2>{c.students.length} Schülerinnen und Schüler</h2></div>
      <div class="btns"><button class="btn main" onClick={() => file.current!.click()}>CSV importieren</button><button class="btn" onClick={() => setSt('new')}><Icon n="plus" s={20} />Einzeln</button></div>
      <input ref={file} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain,text/comma-separated-values" hidden onChange={e => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      {!!c.students.length && <ul class="list tight">{c.students.map(x => <li key={x.id}><button onClick={() => setSt(x)}><span>{fullName(x)}</span><span class="code">{x.code}</span><Icon n="edit" s={18} /></button></li>)}</ul>}
      {!!c.students.length && <><p class="muted">Das Kürzel ersetzt den Namen, wenn du ohne Klarnamen ausgibst.</p><div class="btns">
        <button class="btn small" onClick={() => deliver(csvBlob(listCsv(c)), fileName(c.name, 'Namen und Kürzel') + '.csv')}>Zuordnung als CSV</button>
        <button class="btn small" onClick={async () => { if (await ask('Kürzel neu vergeben?', 'Bereits ausgegebene Dateien mit den alten Kürzeln lassen sich danach nicht mehr zuordnen.', 'Neu vergeben')) up(() => renewCodes(c)); }}>Kürzel neu vergeben</button></div></>}
    </section>
    <section>
      <div class="bar"><h2>Einstellungen</h2></div>
      <Field label="Klasse oder Kurs"><Text value={c.name} maxLength={24} on={v => up(() => { c.name = v.trim() || c.name; })} /></Field>
      <Field label="Fach"><Text value={c.subject} maxLength={40} on={v => up(() => { c.subject = v.trim(); })} /></Field>
      <Field label={`Gewichtung: ${c.weightOral} % Stunden, ${100 - c.weightOral} % Arbeiten`} hint="Fehlt ein Teil ganz, zählt der andere allein."><input type="range" min={0} max={100} step={5} value={c.weightOral} onInput={e => { const v = Number(e.currentTarget.value); up(() => { c.weightOral = v; }); }} /></Field>
      <div class="field"><span>Halbjahresnote berechnen aus</span><Seg label="Halbjahresnote" value={c.halfMode} on={v => up(() => { c.halfMode = v; })} opts={[['quarters', 'beiden Quartalen'], ['pooled', 'allen Einzelnoten']]} /><small>{c.halfMode === 'quarters' ? 'Mittelwert der beiden Quartalsnoten, festgelegte Noten gehen vor.' : 'Alle Stundennoten und Arbeiten des Halbjahres zusammen. Festgelegte Quartalsnoten zählen dann nicht.'}</small></div>
      <Switch label="Sicherheitsbelehrung kontrollieren" hint="Roter oder grüner Punkt vor dem Namen, je Halbjahr." on={c.safetyOn} set={b => up(() => { c.safetyOn = b; })} />
      <button class="btn danger-text" onClick={del}><Icon n="trash" s={20} />Kurs löschen</button>
    </section>
    {rows && <ImportSheet c={c} rows={rows} close={() => setRows(null)} />}
    {st && <StudentSheet c={c} st={st === 'new' ? null : st} close={() => setSt(null)} />}
  </div>;
}
function StudentSheet({ c, st, close }: { c: Course; st: Student | null; close: () => void }) {
  const s = useStore(), [last, setLast] = useState(st?.last ?? ''), [first, setFirst] = useState(st?.first ?? ''), ref = useRef<HTMLInputElement>(null);
  const save = (more: boolean) => {
    const v = { last: last.trim(), first: first.trim() };
    if (st) { s.course(c, () => { Object.assign(st, v); sortStudents(c.students); }); return close(); }
    let n = 0; s.course(c, () => { n = addStudents(c, [v]); });
    toast(n ? `${fullName(v as Student)} aufgenommen` : 'Dieser Name steht schon in der Liste.');
    if (more) { setLast(''); setFirst(''); ref.current?.focus(); } else close();
  };
  const del = async () => { if (!(await ask(`${fullName(st!)} löschen?`, 'Name, Noten, Fehlzeiten und Bemerkungen in diesem Kurs werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Löschen', true))) return; close(); s.course(c, () => removeStudent(c, st!.id)); };
  const ok = !!last.trim();
  return <Sheet title={st ? 'Name bearbeiten' : 'Schülerin oder Schüler'} close={close} foot={st
    ? <><button class="btn danger-text" onClick={del}><Icon n="trash" s={20} />Löschen</button><button class="btn main" disabled={!ok} onClick={() => save(false)}>Sichern</button></>
    : <><button class="btn" disabled={!ok} onClick={() => save(false)}>Aufnehmen</button><button class="btn main" disabled={!ok} onClick={() => save(true)}>Aufnehmen und weiter</button></>}>
    <Field label="Nachname"><input ref={ref} value={last} maxLength={60} autocomplete="off" onInput={e => setLast(e.currentTarget.value)} /></Field>
    <Field label="Vorname"><input value={first} maxLength={60} autocomplete="off" onInput={e => setFirst(e.currentTarget.value)} /></Field>
    {st && c.safetyOn && ([1, 2] as const).map(h => c.safety[st.id]?.[h] && <p key={h} class="muted">Sicherheitsbelehrung {h}. Halbjahr: {fmtDate(c.safety[st.id]![h]!)}</p>)}
  </Sheet>;
}
function ImportSheet({ c, rows, close }: { c: Course; rows: string[][]; close: () => void }) {
  const s = useStore(), [m, setM] = useState<Mapping>(() => guessMapping(rows)), list = applyMapping(rows, m), n = Math.max(...rows.map(r => r.length));
  const cols = Array.from({ length: n }, (_, i) => `${m.header ? rows[0]![i] || `Spalte ${i + 1}` : `Spalte ${i + 1}`}${!m.header && rows[0]![i] ? ` (${rows[0]![i]})` : ''}`);
  const sel = (v: number, on: (n: number) => void) => <select value={String(v)} onChange={e => on(Number(e.currentTarget.value))}>{cols.map((x, i) => <option key={i} value={String(i)}>{x}</option>)}</select>;
  const go = () => { let k = 0; s.course(c, () => { k = addStudents(c, list); }); toast(`${k} aufgenommen${k < list.length ? `, ${list.length - k} doppelte übersprungen` : ''}`); close(); };
  return <Sheet wide title="Klassenliste importieren" close={close} foot={<><button class="btn" onClick={close}>Abbrechen</button><button class="btn main" disabled={!list.length} onClick={go}>{list.length} Namen übernehmen</button></>}>
    <Switch label="Erste Zeile ist eine Überschrift" on={m.header} set={b => setM({ ...m, header: b })} />
    <div class="field"><span>Namen stehen in</span><Seg label="Aufbau" value={m.single || 'two'} on={v => setM(v === 'two' ? { ...m, single: false, first: m.first >= 0 ? m.first : Math.min(n - 1, m.last + 1) } : { ...m, single: v })} opts={[...(n > 1 ? [['two', 'zwei Spalten'] as ['two', string]] : []), ['last-first', '„Nachname, Vorname“'], ['first-last', '„Vorname Nachname“']]} /></div>
    <div class="two"><Field label={m.single ? 'Spalte mit Namen' : 'Nachname'}>{sel(m.last, v => setM({ ...m, last: v }))}</Field>{!m.single && <Field label="Vorname">{sel(m.first, v => setM({ ...m, first: v }))}</Field>}</div>
    <div class="preview"><table class="tab"><thead><tr><th>Nachname</th><th>Vorname</th></tr></thead><tbody>{list.map((x, i) => <tr key={i}><th>{x.last}</th><td>{x.first}</td></tr>)}</tbody></table></div>
    <p class="muted">Andere Spalten der Datei werden nicht übernommen.</p>
  </Sheet>;
}
