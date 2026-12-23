import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Course, FinalKey, Half, Quarter } from '../lib/model';
import { fmtShort, fullName, quarterOf, today, yearCfg } from '../lib/model';
import { GRADES, SYM, examsIn, fmtFinal, fmtNote, halfResult, labelOf, lessonsIn, periodQuarters, quarterResult, quartersOf, stats, suggest, yearResult, type Period } from '../lib/grades';
import { detailCsv, lessonsCsv, listCsvFor } from '../lib/csv';
import { noteText } from '../lib/reasons';
import { NoteEdit } from './note';
import { Field, Icon, Seg, Sheet, Text, useStore } from './base';
import { ExportSheet, csvBlob } from './files';
import { SafetyDot } from './lesson';

const pdf = () => import('../lib/pdf'), report = () => import('../lib/report');
export const GradePad = ({ value, on, hint }: { value: number | null | undefined; on: (v: number) => void; hint?: number | null }) => (
  <div class="pad">{GRADES.map(([l, v]) => <button key={l} aria-pressed={value != null && Math.abs(value - v) < 1e-6} class={hint != null && Math.abs(hint - v) < 1e-6 ? 'hint' : ''} onClick={() => on(v)}>{l}</button>)}</div>
);

type Pick = { sid: string; key: FinalKey; calc: number | null };
const KEYL: Record<FinalKey, string> = { q1: '1. Quartal', q2: '2. Quartal', q3: '3. Quartal', q4: '4. Quartal', h1: '1. Halbjahr', h2: '2. Halbjahr', y: 'Schuljahr' };
function FinalSheet({ c, p, close }: { c: Course; p: Pick; close: () => void }) {
  const s = useStore(), st = c.students.find(x => x.id === p.sid)!, v = c.finals[p.sid]?.[p.key], sg = suggest(p.calc, p.key);
  const set = (n?: number) => { s.course(c, () => { const f = (c.finals[p.sid] ??= {}); if (n == null) { delete f[p.key]; delete c.finalNotes?.[p.sid]?.[p.key]; } else f[p.key] = n; }); if (n == null) close(); };
  return <Sheet title={fullName(st)} close={close} foot={v != null ? <><button class="btn" onClick={() => set()}>Festlegung aufheben</button><button class="btn main" onClick={close}>Fertig</button></> : undefined}>
    <p>{KEYL[p.key]}: {p.calc == null ? 'noch kein berechneter Wert.' : <>berechnet <b>{fmtNote(p.calc)}</b>, Vorschlag <b>{fmtFinal(sg)}</b>.</>} Deine Festlegung zählt in den folgenden Übersichten statt des berechneten Werts.</p>
    <GradePad value={v} hint={sg} on={set} />
    {v != null && <NoteEdit note={c.finalNotes?.[p.sid]?.[p.key]} grade={v} on={k => s.course(c, () => { const m = ((c.finalNotes ??= {})[p.sid] ??= {}); if (k) m[p.key] = k; else delete m[p.key]; })} />}
  </Sheet>;
}
const FinalBtn = ({ c, sid, k, calc, pick, name }: { c: Course; sid: string; k: FinalKey; calc: number | null; pick: (p: Pick) => void; name: string }) => {
  const v = c.finals[sid]?.[k];
  return <button class={v != null ? 'final set' : 'final'} aria-label={`${name}: Note ${KEYL[k]} ${v != null ? fmtFinal(v) : 'festlegen'}`} onClick={() => pick({ sid, key: k, calc })}>{v != null ? fmtFinal(v) : fmtFinal(suggest(calc, k)) || '–'}</button>;
};
const NL: Record<string, string> = { x: 'gefehlt', l: 'verspätet', m: 'ohne Mat.' };
const Num = ({ n, t }: { n: number; t: string }) => <td data-l={NL[t]} class={n ? `n ${t}` : 'n zero'}>{n}</td>;

export function QuarterView({ c, q, setQ, openLesson, openExam }: { c: Course; q: Quarter; setQ: (q: Quarter) => void; openLesson: (id: string) => void; openExam: (id: string) => void }) {
  const s = useStore(), y = yearCfg(s.state.settings, c.year);
  const [mode, setMode] = useState<'sum' | 'all'>('sum'), [p, pick] = useState<Pick | null>(null);
  const ls = c.lessons.filter(l => !l.off && quarterOf(l.date, y) === q), empty = ls.filter(l => l.plan).length, ex = examsIn(c, y, [q]);
  // Die neuesten Stunden stehen rechts, dort beginnen
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (mode === 'all' && box.current) box.current.scrollLeft = box.current.scrollWidth; }, [mode, q]);
  return <>
    <div class="bar"><Seg label="Quartal" value={q} on={setQ} opts={[1, 2, 3, 4].map(n => [n as Quarter, `${n}. Quartal`])} /></div>
    <div class="bar"><Seg label="Ansicht" value={mode} on={setMode} opts={[['sum', 'Berechnung'], ['all', 'Einzelne Stunden']]} /><span class="muted">{ls.length} {ls.length === 1 ? 'Stunde' : 'Stunden'}{empty > 0 && `, davon ${empty} noch leer`}, {ex.length} {ex.length === 1 ? 'Arbeit' : 'Arbeiten'}</span></div>
    {mode === 'sum' ? <div class="scroll"><table class="tab cards">
      <thead><tr><th>Name</th><th>Ø Stunden<small>{c.weightOral} %</small></th><th>Ø Arbeiten<small>{100 - c.weightOral} %</small></th><th>berechnet</th><th>Note</th><th>gefehlt</th><th>verspätet</th><th>ohne Material</th></tr></thead>
      <tbody>{c.students.map(x => { const r = quarterResult(c, y, x.id, q), t = stats(c, y, x.id, [q]); return <tr key={x.id}><th>{fullName(x)}</th><td data-l="Ø Std.">{fmtNote(r.oral)}</td><td data-l="Ø Arb.">{fmtNote(r.written)}</td><td data-l="berechn.">{fmtNote(r.calc)}</td>
        <td class="act" data-l="Note"><FinalBtn c={c} sid={x.id} k={`q${q}`} calc={r.calc} pick={pick} name={fullName(x)} /></td><Num n={t.absent} t="x" /><Num n={t.late} t="l" /><Num n={t.material} t="m" /></tr>; })}</tbody>
    </table></div> : <div class="scroll" ref={box}><table class="tab matrix">
      <thead><tr><th>Name</th>{ls.map(l => <th key={l.id}><button onClick={() => openLesson(l.id)} title={l.topic}>{fmtShort(l.date)}</button></th>)}{ex.map(e => <th key={e.id} class="exh"><button onClick={() => openExam(e.id)}>{e.title}</button></th>)}</tr></thead>
      <tbody>{c.students.map(x => <tr key={x.id}><th>{fullName(x)}</th>{ls.map(l => { const e = l.e[x.id]; return <td key={l.id} class={`c-${e?.a ?? 'none'}${e?.k ? ' has-k' : ''}`} title={noteText(e?.k)}>{!e ? '' : e.a === 'x' ? (e.ex ? 'e' : 'f') : e.g ? SYM[e.g - 1] : ''}{e?.mm && e.a !== 'x' && <i class="mm" />}</td>; })}{ex.map(e => { const v = e.r[x.id]; return <td key={e.id} class="exh">{v === 'x' ? 'gef.' : v == null ? '' : labelOf(v)}</td>; })}</tr>)}</tbody>
    </table></div>}
    <p class="legend">{mode === 'sum' ? 'Graue Noten sind Vorschläge. Tippe darauf, um die Note festzulegen.' : <><i class="c-p" /> anwesend <i class="c-l" /> verspätet <i class="c-x" /> abwesend (e entschuldigt, f unentschuldigt) <i class="mm" /> ohne Material. Tippe auf ein Datum, um die Stunde zu öffnen.</>}</p>
    {p && <FinalSheet c={c} p={p} close={() => pick(null)} />}
  </>;
}

export function HalfView({ c, h, setH, output }: { c: Course; h: Half; setH: (h: Half) => void; output: (sid: string) => void }) {
  const s = useStore(), y = yearCfg(s.state.settings, c.year);
  const [p, pick] = useState<Pick | null>(null), [fb, setFb] = useState<string | null>(null);
  const [a, b] = quartersOf(h);
  return <>
    <div class="bar"><Seg label="Halbjahr" value={h} on={setH} opts={[[1, '1. Halbjahr'], [2, '2. Halbjahr']]} /></div>
    <div class="scroll"><table class="tab cards">
      <thead><tr><th>Name</th><th>{a}. Quartal</th><th>{b}. Quartal</th><th>berechnet</th><th>Note</th>{h === 2 && <th>Schuljahr</th>}<th>gefehlt<small>(entsch.)</small></th><th>verspätet</th><th>ohne Material</th><th>Bogen</th></tr></thead>
      <tbody>{c.students.map(x => { const r = halfResult(c, y, x.id, h), t = stats(c, y, x.id, [a, b]), n = fullName(x); return <tr key={x.id}>
        <th><span class="name">{c.safetyOn && <SafetyDot c={c} sid={x.id} h={h} name={n} />}<span>{n}</span></span></th>
        {[a, b].map(q => { const v = quarterResult(c, y, x.id, q); return <td key={q} data-l={`${q}. Quart.`} class={v.set != null ? 'strong' : ''}>{v.set != null ? fmtFinal(v.set) : fmtNote(v.calc)}</td>; })}
        <td data-l="berechn.">{fmtNote(r.calc)}</td><td class="act" data-l="Note"><FinalBtn c={c} sid={x.id} k={`h${h}`} calc={r.calc} pick={pick} name={n} /></td>
        {h === 2 && <td class="act" data-l="Jahr"><FinalBtn c={c} sid={x.id} k="y" calc={yearResult(c, y, x.id).calc} pick={pick} name={n} /></td>}
        <td data-l="gefehlt" class={t.absent ? 'n x' : 'n zero'}>{t.absent}{t.absent > 0 && ` (${t.excused})`}</td><Num n={t.late} t="l" /><Num n={t.material} t="m" />
        <td class="act" data-l="Bogen"><button class={c.comments[x.id]?.[h] ? 'icon has' : 'icon'} aria-label={`Rückmeldebogen ${n}`} onClick={() => setFb(x.id)}><Icon n="page" /></button></td></tr>; })}</tbody>
    </table></div>
    <p class="legend">Graue Noten sind Vorschläge. Tippe darauf, um die Note festzulegen.</p>
    {p && <FinalSheet c={c} p={p} close={() => pick(null)} />}
    {fb && <FeedbackSheet key={fb} c={c} sid={fb} h={h} go={setFb} close={() => setFb(null)} exp={() => { const id = fb; setFb(null); output(id); }} />}
  </>;
}
type Kind = 'liste' | 'detail' | 'rat' | 'bogen';
const KIND: [Kind, string, string][] = [
  ['liste', 'Nur Statistik', 'Für dich: der Kurs als Tabelle, eine Zeile je Person.'],
  ['detail', 'Detailbericht', 'Für dich: jede Stunde, alle Noten, Begründungen, Verlauf.'],
  ['rat', 'Beratungsbogen', 'Für Schüler: grober Stand und wie die Note entsteht.'],
  ['bogen', 'Rückmeldebogen', 'Für Eltern und Schüler: Noten, Bemerkung, Unterschriften.'],
];
/** Zentrale Ausgabe: erst der Zeitraum, dann Statistik oder Bericht, dann für wen. */
export function ReportSheet({ c, start, sid, close }: { c: Course; start: Period; sid?: string; close: () => void }) {
  const s = useStore(), g = s.state.settings, y = yearCfg(g, c.year), now = quarterOf(today(), y);
  const [p, setP] = useState<Period>(start), [kind, setKind] = useState<Kind>(sid ? 'rat' : 'liste'), [who, setWho] = useState(sid ?? 'kurs');
  const unit = p[0] as 'q' | 'h' | 'y', q = periodQuarters(p);
  const setUnit = (u: 'q' | 'h' | 'y') => { if (u !== unit) setP(u === 'y' ? 'y' : u === 'h' ? `h${unit === 'q' ? (q[0]! <= 2 ? 1 : 2) : now <= 2 ? 1 : 2}` : `q${q.includes(now) ? now : q[q.length - 1]!}`); };
  const w = kind === 'liste' ? 'kurs' : kind !== 'detail' && who === 'kurs' ? 'alle' : who, one = c.students.find(x => x.id === w), ids = one ? [one.id] : c.students.map(x => x.id);
  const base = [kind === 'liste' ? 'Statistik' : KIND.find(k => k[0] === kind)![1], c.name, unit === 'y' ? 'Schuljahr' : `${unit === 'h' ? 'Halbjahr' : 'Quartal'} ${p[1]}`].join(' ');
  // Der Name der Person kommt nur in den Dateinamen, wenn mit Klarnamen ausgegeben wird
  const name = (k: Course) => (one ? `${base} ${fullName(k.students.find(x => x.id === one.id)!)}` : w === 'alle' ? `${base} einzeln` : base);
  const csv = (label: string, extra: string, f: (k: Course) => string) => ({ label, ext: 'csv' as const, name: (k: Course) => `${name(k)} ${extra}`.trim(), make: (k: Course) => csvBlob(f(k)) });
  const outs = [{ label: 'PDF erstellen', ext: 'pdf' as const, name, make: async (k: Course) => {
    if (kind === 'liste') { const m = await pdf(); return p === 'h1' || p === 'h2' || p === 'y' ? m.listPdf(k, g, p) : m.quarterPdf(k, g, Number(p[1]) as Quarter); }
    if (kind === 'bogen') return (await pdf()).feedbackPdf(k, g, p, ids);
    const r = await report();
    return kind === 'rat' ? r.counselPdf(k, g, p, ids) : w === 'kurs' ? r.coursePdf(k, g, p) : r.studentPdf(k, g, p, ids);
  } },
    ...(kind === 'liste' ? [csv('CSV erstellen', '', k => listCsvFor(k, y, p))] : kind === 'detail' ? [csv('CSV Auswertung', 'Auswertung', k => detailCsv(k, y, p, ids)), csv('CSV Stunden', 'Einzelstunden', k => lessonsCsv(k, y, q, ids))] : [])];
  const n = lessonsIn(c, y, q).length, m = examsIn(c, y, q).length;
  return <ExportSheet course={c} title={`${c.name} ausgeben`} close={close} start={kind === 'rat' || kind === 'bogen' ? 'name' : 'code'} outs={outs}>
    <div class="field"><span>Zeitraum</span>
      <Seg label="Art des Zeitraums" value={unit} on={setUnit} opts={[['q', 'Quartal'], ['h', 'Halbjahr'], ['y', 'Schuljahr']]} />
      {unit === 'q' && <Seg label="Welches Quartal" value={p} on={setP} opts={(['q1', 'q2', 'q3', 'q4'] as Period[]).map(k => [k, `${k[1]}. Quartal`])} />}
      {unit === 'h' && <Seg label="Welches Halbjahr" value={p} on={setP} opts={[['h1', '1. Halbjahr'], ['h2', '2. Halbjahr']]} />}
      <small>{n || m ? `${n} ${n === 1 ? 'Stunde' : 'Stunden'} und ${m} ${m === 1 ? 'Arbeit' : 'Arbeiten'} in diesem Zeitraum` : 'In diesem Zeitraum gibt es noch keine Einträge.'}</small></div>
    <div class="field"><span>Statistik oder Bericht</span><div class="kinds" role="group" aria-label="Statistik oder Bericht">{KIND.map(([k, t, d]) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}><b>{t}</b><small>{d}</small></button>)}</div>
      {kind === 'bogen' && unit !== 'h' && <small>Der Bogen übernimmt die Bemerkung aus dem {unit === 'y' ? 2 : q[0]! <= 2 ? 1 : 2}. Halbjahr.</small>}</div>
    {kind !== 'liste' && <Field label="Für wen"><select value={w} onChange={e => setWho(e.currentTarget.value)}>{kind === 'detail' && <option value="kurs">Ganzer Kurs</option>}<option value="alle">Alle einzeln, je ein Bericht</option>{c.students.map(x => <option key={x.id} value={x.id}>{fullName(x)}</option>)}</select></Field>}
  </ExportSheet>;
}
function FeedbackSheet({ c, sid, h, go, close, exp }: { c: Course; sid: string; h: Half; go: (id: string) => void; close: () => void; exp: () => void }) {
  const s = useStore(), y = yearCfg(s.state.settings, c.year), i = c.students.findIndex(x => x.id === sid), st = c.students[i]!, qs = quartersOf(h);
  const r = halfResult(c, y, sid, h), t = stats(c, y, sid, qs), ex = examsIn(c, y, qs).filter(x => x.r[sid] != null), prev = c.students[i - 1], next = c.students[i + 1];
  return <Sheet wide title={fullName(st)} close={close} foot={<><button class="btn" disabled={!prev} aria-label="Vorherige" onClick={() => go(prev!.id)}><Icon n="left" /></button><button class="btn" disabled={!next} aria-label="Nächste" onClick={() => go(next!.id)}><Icon n="right" /></button><button class="btn main" onClick={exp}>Ausgeben</button></>}>
    <dl class="facts"><div><dt>{r.set != null ? 'Note' : 'Rechnerischer Stand'}</dt><dd>{r.set != null ? fmtFinal(r.set) : fmtNote(r.calc) || 'offen'}</dd></div><div><dt>Ø Stunden</dt><dd>{fmtNote(r.oral) || '–'}</dd></div><div><dt>Ø Arbeiten</dt><dd>{fmtNote(r.written) || '–'}</dd></div><div><dt>gefehlt</dt><dd>{t.absent}</dd></div><div><dt>verspätet</dt><dd>{t.late}</dd></div><div><dt>ohne Material</dt><dd>{t.material}</dd></div></dl>
    {!!ex.length && <p class="muted">{ex.map(x => `${x.title}: ${x.r[sid] === 'x' ? 'gefehlt' : labelOf(x.r[sid] as number)}`).join(', ')}</p>}
    <Field label="Bemerkung für den Bogen" hint="Bleibt das Feld leer, druckt der Bogen Linien zum Ausfüllen von Hand."><Text area value={c.comments[sid]?.[h] ?? ''} on={v => s.course(c, () => { (c.comments[sid] ??= {})[h] = v.trim() || undefined; })} /></Field>
  </Sheet>;
}
