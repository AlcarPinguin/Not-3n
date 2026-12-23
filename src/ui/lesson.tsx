import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Attendance, Course, Entry, Half, Lesson } from '../lib/model';
import { addLesson, fmtDate, fmtShort, fullName, halfOf, parseIso, quarterOf, sortLessons, today, yearCfg, yearOf } from '../lib/model';
import { SYM } from '../lib/grades';
import { noteText } from '../lib/reasons';
import { NoteEdit, NotePop } from './note';
import { raster, startLesson, untouched } from '../lib/plan';
import { DateIn, Field, Icon, Sheet, Switch, Text, ask, toast, useStore } from './base';

export const ATT: [Attendance, string, string][] = [['p', 'check', 'anwesend'], ['l', 'clock', 'verspätet'], ['x', 'x', 'abwesend']];
const wd = (d: string, o: 'short' | 'long') => parseIso(d).toLocaleDateString('de-DE', { weekday: o });

/** Roter oder grüner Punkt für die Sicherheitsbelehrung. Der Haken macht ihn auch ohne Farbe lesbar. */
export function SafetyDot({ c, sid, h, name }: { c: Course; sid: string; h: Half; name: string }) {
  const s = useStore(), d = c.safety[sid]?.[h];
  const set = (v?: string) => s.course(c, () => { (c.safety[sid] ??= {})[h] = v; });
  return <button class={d ? 'dot ok' : 'dot'} aria-pressed={!!d} aria-label={`Sicherheitsbelehrung ${name}: ${d ? `erfolgt am ${fmtDate(d)}` : 'fehlt'}`}
    onClick={() => { set(d ? undefined : today()); toast(d ? `${name}: Belehrung zurückgenommen` : `${name}: belehrt am ${fmtDate(today())}`, () => set(d)); }}><i>{d && <Icon n="check" s={12} />}</i></button>;
}

/** „5./6.“ für eine Doppelstunde, leer ohne Stundenplan */
const nrs = (l: Lesson) => (l.p == null ? '' : Array.from({ length: l.n ?? 1 }, (_, i) => `${l.p! + i}.`).join('/'));

export function LessonView({ c, sel, setSel, goto, plan }: { c: Course; sel: string | null; setSel: (id: string) => void; goto: (v: string) => void; plan: () => void }) {
  const s = useStore(), strip = useRef<HTMLDivElement>(null), [edit, setEdit] = useState(false);
  const l = c.lessons.find(x => x.id === sel) ?? c.lessons.filter(x => x.date <= today() && !x.off).pop() ?? c.lessons[c.lessons.length - 1];
  useEffect(() => { strip.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [l?.id, l?.date, c.id, c.lessons.length]);
  const add = async () => {
    const d = today();
    if (yearOf(d) !== c.year && !(await ask('Anderes Schuljahr', `Der Kurs gehört zum Schuljahr ${c.year}. Heute ist der ${fmtDate(d)}. Trotzdem eine Stunde anlegen?`, 'Stunde anlegen'))) return;
    const free = c.lessons.find(x => x.date === d && untouched(x));
    if (free) { setSel(free.id); return toast('Die geplante Stunde von heute ist geöffnet.'); }
    if (c.lessons.some(x => x.date === d && !x.off) && !(await ask('Zweite Stunde heute?', 'Für heute gibt es schon eine Stunde.', 'Weitere anlegen'))) return;
    s.course(c, () => setSel(addLesson(c, d).id));
  };
  if (!c.students.length) return <div class="empty"><h2>Noch keine Schülerinnen und Schüler</h2><p>Importiere eine Klassenliste als CSV oder trage die Namen einzeln ein.</p><button class="btn main" onClick={() => goto('kurs')}>Liste anlegen</button></div>;
  return <>
    <div class="strip">
      <div class="days" ref={strip} role="group" aria-label="Stunden">{c.lessons.map(x => <button key={x.id} class={x.off ? 'off' : x.plan ? 'plan' : ''} aria-current={x === l} aria-label={`${fmtDate(x.date)}${x.p ? `, ${nrs(x)} Stunde` : ''}${x.off ? ', entfallen' : x.plan ? ', noch leer' : ''}`} onClick={() => setSel(x.id)}><small>{wd(x.date, 'short')} {nrs(x)}</small>{fmtShort(x.date)}</button>)}</div>
      <button class="btn main" onClick={add}><Icon n="plus" s={20} />Neue Stunde</button>
    </div>
    {!l ? <div class="empty"><h2>Noch keine Stunde</h2><p>„Neue Stunde“ legt eine Spalte mit dem heutigen Datum an. Alle gelten zunächst als anwesend, mit Material.</p><p>Mit einem Stundenplan entstehen die Spalten von selbst.</p><button class="btn" onClick={plan}>Stundenplan hinterlegen</button></div>
      : <Table key={l.id} c={c} l={l} edit={() => setEdit(true)} />}
    {edit && l && <LessonSheet c={c} l={l} close={() => setEdit(false)} />}
  </>;
}

const ACT = 3 * 92; // Breite der drei Tasten hinter der Zeile
/** Zeile, die sich nach links wischen lässt und dahinter die Anwesenheit zeigt. Senkrechtes Scrollen bleibt unberührt. */
function Swipe({ cls, name, a, open, setOpen, pick, children }: { cls: string; name: string; a?: Attendance; open: boolean; setOpen: (b: boolean) => void; pick: (a: Attendance) => void; children: ComponentChildren }) {
  const row = useRef<HTMLDivElement>(null), d = useRef<{ x: number; y: number; id: number; on: boolean; dx: number } | null>(null), moved = useRef(false);
  const place = (x: number, anim: boolean) => { const r = row.current!; r.style.transition = anim ? 'transform .18s ease-out' : 'none'; r.style.transform = x ? `translateX(${x}px)` : ''; };
  useLayoutEffect(() => place(open ? -ACT : 0, true), [open]);
  const end = (e: PointerEvent, cancel = false) => {
    const s = d.current; d.current = null;
    if (!s?.on || s.id !== e.pointerId) return;
    const go = cancel ? open : open ? s.dx < 40 : s.dx < -50;
    place(go ? -ACT : 0, true); setOpen(go);
  };
  return <div class="swipe" role="row"
    onPointerDown={e => { moved.current = false; if (e.isPrimary && e.button === 0) d.current = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false, dx: 0 }; }}
    onPointerMove={e => {
      const s = d.current; if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!s.on) { if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { d.current = null; return; } if (Math.abs(dx) < 10 || (!open && dx > 0)) return; s.on = true; moved.current = true; row.current!.setPointerCapture(e.pointerId); }
      s.dx = dx; place(Math.max(-ACT - 24, Math.min(0, (open ? -ACT : 0) + dx)), false);
    }}
    onPointerUp={e => end(e)} onPointerCancel={e => end(e, true)}
    onClickCapture={e => { if (moved.current) { moved.current = false; e.stopPropagation(); e.preventDefault(); } }}>
    <div class="acts" inert={!open} role="group" aria-label={`Anwesenheit ${name}`}>{ATT.map(([k, i, t]) => <button key={k} class={k} aria-pressed={a === k} onClick={() => { pick(k); setOpen(false); }}><Icon n={i} s={24} />{t}</button>)}</div>
    <div class={cls} ref={row}>{children}</div>
  </div>;
}

function Table({ c, l, edit }: { c: Course; l: Lesson; edit: () => void }) {
  const s = useStore(), h = halfOf(quarterOf(l.date, yearCfg(s.state.settings, c.year))), [swiped, setSwiped] = useState<string | null>(null), [pop, setPop] = useState<string | null>(null);
  const start = () => s.course(c, () => startLesson(c, l)), put = (sid: string, f: (e: Entry) => void) => s.course(c, () => { startLesson(c, l); f((l.e[sid] ??= { a: 'p' })); });
  const es = c.students.map(x => l.e[x.id]).filter((e): e is Entry => !!e), cnt = (a: Attendance) => es.filter(e => e.a === a).length;
  const open = c.safetyOn ? c.students.filter(x => !c.safety[x.id]?.[h]) : [];
  const r = raster(s.state.settings), time = l.p != null && r[l.p - 1] && r[l.p + (l.n ?? 1) - 2] ? `${r[l.p - 1]![0]} bis ${r[l.p + (l.n ?? 1) - 2]![1]}` : '';
  // Erneutes Antippen der gewählten Note öffnet den Kommentar, bei offenem oder abgeschaltetem Fenster nimmt es sie zurück
  const quiet = !!s.state.settings.quiet, mark = (sid: string, g: number) => {
    const on = l.e[sid]?.g === g; if (on && !quiet && pop !== sid) return setPop(sid);
    put(sid, y => { if (on) { delete y.g; delete y.k; } else y.g = g; }); setPop(on || quiet ? null : sid);
  };
  const ps = c.students.find(x => x.id === pop), pe = ps && l.e[ps.id];
  const all = () => {
    const ids = open.map(x => x.id);
    s.course(c, () => ids.forEach(i => { (c.safety[i] ??= {})[h] = l.date; }));
    toast(`${ids.length} als belehrt eingetragen`, () => s.course(c, () => ids.forEach(i => { delete c.safety[i]?.[h]; })));
  };
  return <>
    <button class="lesson-head" onClick={edit}><span><h2>{wd(l.date, 'long')}, {fmtDate(l.date)}</h2><p>{l.p != null && <>{nrs(l)} Stunde{time && `, ${time}`}<br /></>}{l.topic || 'Thema eintragen'}</p></span><Icon n="edit" /></button>
    {l.off ? <div class="notice info"><span>Diese Stunde ist entfallen und zählt nicht.</span><button class="btn small" onClick={() => s.course(c, () => { delete l.off; })}>Hat stattgefunden</button></div>
      : l.plan && <div class="notice info"><span>Noch nichts erfasst. Sobald du etwas einträgst, gelten alle anderen als anwesend.</span><span class="btns"><button class="btn small main" onClick={start}>Alle anwesend</button><button class="btn small" onClick={() => s.course(c, () => { l.off = true; })}>Entfällt</button></span></div>}
    {!l.off && !!open.length && <div class="notice"><span>{open.length === c.students.length ? 'Sicherheitsbelehrung' : `${open.length} ohne Sicherheitsbelehrung`} im {h}. Halbjahr {open.length === c.students.length && 'steht noch aus'}</span><button class="btn small" onClick={all}>{open.length === c.students.length ? 'Alle' : 'Rest'} als belehrt eintragen</button></div>}
    {!l.off && <><div class="grid" role="table" aria-label="Stunde">
      <div class="row head" role="row"><span role="columnheader">Name</span><span role="columnheader">Anwesenheit</span><span role="columnheader">Material</span><span role="columnheader">Note</span></div>
      {c.students.map(x => {
        const e = l.e[x.id], n = fullName(x), out = e?.a === 'x';
        const setA = (a: Attendance) => put(x.id, y => { y.a = a; if (a !== 'x') delete y.ex; });
        return <Swipe key={x.id} cls={`row st-${e?.a ?? 'none'}`} name={n} a={e?.a} open={swiped === x.id} setOpen={b => setSwiped(o => (b ? x.id : o === x.id ? null : o))} pick={setA}>
          <span class="name" role="rowheader">{c.safetyOn && <SafetyDot c={c} sid={x.id} h={h} name={n} />}<button class="who" aria-label={`${n}: ${ATT.find(t => t[0] === e?.a)?.[2] ?? 'ohne Eintrag'}, Anwesenheit ändern`} onClick={() => setSwiped(swiped === x.id ? null : x.id)}><b>{x.last}</b>{x.first && <> {x.first}</>}<small>{ATT.find(t => t[0] === e?.a)?.[2] ?? 'ohne Eintrag'}</small>{e?.k && e.g && !out && <em>{noteText(e.k)}</em>}</button></span>
          <span class="att" role="cell">{ATT.map(([a, i, t]) => <button key={a} class={a} aria-pressed={e?.a === a} aria-label={`${n}: ${t}`} onClick={() => setA(a)}><Icon n={i} /></button>)}</span>
          <span role="cell">{out
            ? <button class="ex" aria-pressed={!!e!.ex} aria-label={`${n}: entschuldigt`} onClick={() => put(x.id, y => { y.ex = !y.ex; })}>{e!.ex ? 'entsch.' : 'unent.'}</button>
            : <button class="mat" aria-pressed={!!e && !e.mm} aria-label={`${n}: Material ${e?.mm ? 'fehlt' : 'vorhanden'}`} onClick={() => put(x.id, y => { y.mm = !y.mm; })}><Icon n="kit" s={29} /></button>}</span>
          <span class="marks" role="cell">{SYM.map((g, i) => <button key={g} disabled={out} aria-pressed={e?.g === i + 1} aria-label={`${n}: Note ${g}`} onClick={() => mark(x.id, i + 1)}>{g}</button>)}</span>
        </Swipe>;
      })}
    </div>
    <p class="legend">Anwesenheit ändern: Zeile nach links wischen oder auf den Namen tippen.</p>
    <p class="sum"><span class="p">{cnt('p')} anwesend</span><span class="l">{cnt('l')} verspätet</span><span class="x">{cnt('x')} abwesend</span><span>{es.filter(e => e.mm && e.a !== 'x').length} ohne Material</span><span>{es.filter(e => e.g && e.a !== 'x').length} Noten</span></p></>}
    {ps && pe?.g && pe.a !== 'x' && <NotePop title={`${fullName(ps)}: ${SYM[pe.g - 1]}`} close={() => setPop(null)} foot={<button class="btn small" onClick={() => mark(ps.id, pe.g!)}>Note löschen</button>}><NoteEdit key={ps.id} note={pe.k} grade={pe.g} on={v => put(ps.id, y => { if (v) y.k = v; else delete y.k; })} /></NotePop>}
  </>;
}

function LessonSheet({ c, l, close }: { c: Course; l: Lesson; close: () => void }) {
  const s = useStore();
  const del = async () => {
    if (!(await ask('Stunde löschen?', `Alle Einträge vom ${fmtDate(l.date)} werden gelöscht.`, 'Stunde löschen', true))) return;
    close(); s.course(c, () => { c.lessons = c.lessons.filter(x => x !== l); });
    toast('Stunde gelöscht', () => s.course(c, () => { c.lessons.push(l); sortLessons(c); }));
  };
  return <Sheet title="Stunde bearbeiten" close={close} foot={<><button class="btn danger-text" onClick={del}><Icon n="trash" s={20} />Löschen</button><button class="btn main" onClick={close}>Fertig</button></>}>
    <Field label="Datum"><DateIn value={l.date} on={v => s.course(c, () => { l.date = v; sortLessons(c); })} /></Field>
    <Field label="Thema"><Text value={l.topic} on={v => s.course(c, () => { l.topic = v.trim(); })} maxLength={120} /></Field>
    <Switch label="Stunde ist entfallen" hint="Die Einträge bleiben erhalten, zählen aber nicht." on={!!l.off} set={b => s.course(c, () => { if (b) l.off = true; else delete l.off; })} />
  </Sheet>;
}
