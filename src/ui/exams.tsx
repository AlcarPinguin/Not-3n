import { useEffect, useRef, useState } from 'preact/hooks';
import type { Course, Exam } from '../lib/model';
import { KINDS, fmtDate, fullName, quarterOf, sortExams, today, uid, yearCfg } from '../lib/model';
import { examMean, fmtNote, labelOf } from '../lib/grades';
import { DateIn, Field, Icon, Sheet, Text, ask, toast, useStore } from './base';
import { noteText } from '../lib/reasons';
import { NoteEdit } from './note';
import { GradePad } from './overview';

export function ExamsView({ c, sel, setSel }: { c: Course; sel: string | null; setSel: (id: string | null) => void }) {
  const s = useStore(), y = yearCfg(s.state.settings, c.year), [edit, setEdit] = useState<Exam | null>(null), x = c.exams.find(e => e.id === sel);
  const add = () => {
    const e: Exam = { id: uid(), title: `${KINDS[0]} ${c.exams.filter(k => k.kind === KINDS[0]).length + 1}`, kind: KINDS[0]!, date: today(), weight: 1, r: {} };
    s.course(c, () => { c.exams.push(e); sortExams(c); }); setEdit(e);
  };
  return <>
    {x ? <Entry key={x.id} c={c} x={x} back={() => setSel(null)} edit={() => setEdit(x)} /> : <>
      <div class="bar"><h2>Klausuren, Klassenarbeiten, Tests</h2><button class="btn main" onClick={add}><Icon n="plus" s={20} />Neue Arbeit</button></div>
      {!c.exams.length ? <div class="empty"><p>Hier trägst du schriftliche Noten von 1 bis 6 mit Tendenz ein. Sie zählen im Quartal, in dem das Datum liegt.</p></div>
        : <ul class="list">{c.exams.map(e => { const m = examMean(e); return <li key={e.id}><button onClick={() => setSel(e.id)}><span><b>{e.title}</b><small>{e.kind} am {fmtDate(e.date)}, {quarterOf(e.date, y)}. Quartal{e.weight !== 1 && `, zählt ${String(e.weight).replace('.', ',')}-fach`}</small></span><span class="r"><b>{m.n ? `Ø ${fmtNote(m.mean)}` : ''}</b><small>{m.n} von {c.students.length} eingetragen</small></span><Icon n="right" /></button></li>; })}</ul>}
    </>}
    {edit && <ExamSheet c={c} x={edit} close={() => setEdit(null)} done={() => { setSel(edit.id); setEdit(null); }} gone={() => { setSel(null); setEdit(null); }} />}
  </>;
}
function ExamSheet({ c, x, close, done, gone }: { c: Course; x: Exam; close: () => void; done: () => void; gone: () => void }) {
  const s = useStore(), up = (f: () => void) => s.course(c, f);
  const del = async () => {
    if (!(await ask(`${x.title} löschen?`, 'Alle eingetragenen Noten dieser Arbeit werden gelöscht.', 'Arbeit löschen', true))) return;
    gone(); up(() => { c.exams = c.exams.filter(e => e !== x); });
    toast('Arbeit gelöscht', () => up(() => { c.exams.push(x); sortExams(c); }));
  };
  return <Sheet title="Arbeit bearbeiten" close={close} foot={<><button class="btn danger-text" onClick={del}><Icon n="trash" s={20} />Löschen</button><button class="btn main" onClick={done}>Noten eintragen</button></>}>
    <Field label="Art"><select value={x.kind} onChange={e => { const v = e.currentTarget.value; up(() => { if (new RegExp(`^${x.kind} \\d+$`).test(x.title)) x.title = `${v} ${c.exams.filter(k => k !== x && k.kind === v).length + 1}`; x.kind = v; }); }}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
    <Field label="Titel"><Text value={x.title} on={v => up(() => { x.title = v.trim() || x.kind; })} maxLength={60} /></Field>
    <Field label="Datum"><DateIn value={x.date} on={v => up(() => { x.date = v; sortExams(c); })} /></Field>
    <Field label="Gewicht" hint="Im Vergleich zu den anderen Arbeiten im selben Quartal."><select value={String(x.weight)} onChange={e => { const v = Number(e.currentTarget.value); up(() => { x.weight = v; }); }}>{[0.5, 1, 1.5, 2, 3].map(w => <option key={w} value={String(w)}>{String(w).replace('.', ',')}-fach</option>)}</select></Field>
  </Sheet>;
}
/** Schnelleingabe: Ziffernblock bleibt stehen und springt nach jeder Note zur nächsten Zeile. */
function Entry({ c, x, back, edit }: { c: Course; x: Exam; back: () => void; edit: () => void }) {
  const s = useStore(), [note, setNote] = useState<string | null>(null), [last, setLast] = useState<string | null>(null), [cur, setCur] = useState(() => Math.max(0, c.students.findIndex(z => x.r[z.id] == null))), list = useRef<HTMLUListElement>(null), st = c.students[cur], m = examMean(x);
  useEffect(() => { list.current?.children[cur]?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }, [cur]);
  const put = (v?: number | 'x') => { if (!st) return; s.course(c, () => { if (v == null) { delete x.r[st.id]; delete x.n?.[st.id]; } else x.r[st.id] = v; }); setLast(v == null || s.state.settings.quiet ? null : st.id); if (v != null) setCur(i => Math.min(c.students.length - 1, i + 1)); };
  const lz = c.students.find(z => z.id === last && x.r[z.id] != null), nz = c.students.find(z => z.id === note && x.r[z.id] != null);
  const dist = [1, 2, 3, 4, 5, 6].map(n => Object.values(x.r).filter(v => typeof v === 'number' && Math.min(6, Math.max(1, Math.round(v))) === n).length);
  return <div class="entry">
    <div class="bar"><button class="btn" onClick={back}><Icon n="left" s={20} />Alle Arbeiten</button><button class="lesson-head" onClick={edit}><span><h2>{x.title}</h2><p>{fmtDate(x.date)}{m.n ? `, Ø ${fmtNote(m.mean)}` : ''}</p></span><Icon n="edit" /></button></div>
    <dl class="dist" aria-label="Notenverteilung">{dist.map((n, i) => <div key={i}><dt>{i + 1}</dt><dd class={n ? '' : 'zero'}>{n}</dd></div>)}</dl>
    <ul class="pick" ref={list}>{c.students.map((z, i) => { const v = x.r[z.id]; return <li key={z.id}><button aria-current={i === cur} onClick={() => setCur(i)}><span>{fullName(z)}{x.n?.[z.id] && <small>{noteText(x.n[z.id])}</small>}</span><b class={v === 'x' ? 'miss' : ''}>{v === 'x' ? 'gefehlt' : v == null ? '' : labelOf(v)}</b></button></li>; })}</ul>
    {st && <div class="dock"><div class="dock-h"><b>{fullName(st)}</b><span class="btns"><button class="btn small" disabled={x.r[st.id] == null} onClick={() => setNote(st.id)}>Kommentar</button><button class="btn small" onClick={() => put('x')}>gefehlt</button><button class="btn small" disabled={x.r[st.id] == null} onClick={() => put()}>Leeren</button></span></div>{lz && lz !== st && <button class="last" onClick={() => setNote(lz.id)}>{fullName(lz)}: {x.r[lz.id] === 'x' ? 'gefehlt' : labelOf(x.r[lz.id] as number)}, <b>{x.n?.[lz.id] ? 'Kommentar ändern' : 'Kommentar hinzufügen'}</b></button>}<GradePad value={typeof x.r[st.id] === 'number' ? (x.r[st.id] as number) : null} on={put} /></div>}
    {nz && <Sheet title={fullName(nz)} close={() => setNote(null)} foot={<button class="btn main" onClick={() => setNote(null)}>Fertig</button>}><p>{x.title}: <b>{x.r[nz.id] === 'x' ? 'gefehlt' : labelOf(x.r[nz.id] as number)}</b></p><NoteEdit note={x.n?.[nz.id]} grade={typeof x.r[nz.id] === 'number' ? (x.r[nz.id] as number) : 6} on={v => s.course(c, () => { const m = (x.n ??= {}); if (v) m[nz.id] = v; else delete m[nz.id]; })} /></Sheet>}
  </div>;
}
