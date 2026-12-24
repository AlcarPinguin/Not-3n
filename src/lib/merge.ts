// Abgleich zwischen Geräten ohne Server. Jeder Kurs wird in einzelne Werte zerlegt (z. B. „Eintrag von Person A in Stunde B“),
// zu jedem Wert gehört der Zeitpunkt der letzten Änderung. Beim Zusammenführen gewinnt je Wert die spätere Änderung.
// Gelöschtes hinterlässt nur den Zeitpunkt unter einer zufälligen Kennung, keine Namen und keine Noten.
import type { Course, Settings, State } from './model';
import { sortExams, sortLessons, sortStudents } from './model';
import { untouched } from './plan';

export type Stamps = Record<string, number>;
type Flat = Map<string, unknown>;
/** Momentaufnahme als Text, weil die Objekte selbst weiter verändert werden */
export type Snap = Map<string, string>;
export const snap = (m: Flat): Snap => new Map([...m].map(([k, v]) => [k, JSON.stringify(v)]));
/** Automatisch Angelegtes ist schwächer als alles, was jemand eingetragen hat. */
const AUTO = 1, DEFAULT = 2;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const HEAD = ['year', 'name', 'subject', 'safetyOn', 'weightOral', 'halfMode'] as const;
const MAPS = ['finals', 'finalNotes', 'comments', 'safety'] as const;

export function flat(c: Course): Flat {
  const m: Flat = new Map(), put = (k: string, v: unknown) => { if (v !== undefined) m.set(k, v); };
  for (const k of HEAD) put(k, c[k]);
  for (const s of c.students) put(`s/${s.id}`, s);
  for (const l of c.lessons) { const { e, id, ...r } = l; put(`l/${id}`, 1); for (const k in r) put(`l/${id}/${k}`, r[k as keyof typeof r]); for (const k in e) put(`l/${id}/e/${k}`, e[k]); }
  for (const x of c.exams) { const { r, n, id, ...o } = x; put(`x/${id}`, 1); for (const k in o) put(`x/${id}/${k}`, o[k as keyof typeof o]); for (const k in r) put(`x/${id}/r/${k}`, r[k]); for (const k in n) put(`x/${id}/n/${k}`, n[k]); }
  for (const k of MAPS) { const g = c[k] as Record<string, Record<string, unknown>> | undefined; for (const sid in g) for (const f in g[sid]) put(`${k}/${sid}/${f}`, g[sid]![f]); }
  return m;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
function build(id: string, m: Flat): Course {
  const c: any = { id, students: [], lessons: [], exams: [], finals: {}, comments: {}, safety: {} }, L = new Map<string, any>(), X = new Map<string, any>();
  for (const [k, v] of m) { const p = k.split('/'); if (p.length === 2) { if (p[0] === 'l') L.set(p[1]!, { id: p[1], topic: '', e: {} }); else if (p[0] === 'x') X.set(p[1]!, { id: p[1], r: {} }); else if (p[0] === 's') c.students.push(v); } }
  const known = new Set(c.students.map((s: any) => s.id));
  for (const [k, v] of m) {
    const [a, b, f, g] = k.split('/');
    if (b === undefined) c[a!] = v;
    else if (a === 'l' || a === 'x') { const o = (a === 'l' ? L : X).get(b); if (!o || !f) continue; if (g === undefined) o[f] = v; else if (known.has(g)) (o[f] ??= {})[g] = v; }
    else if (a !== 's' && f && known.has(b)) ((c[a!] ??= {})[b] ??= {})[f] = v;
  }
  c.lessons = [...L.values()].filter(l => l.date); c.exams = [...X.values()].filter(x => x.date);
  sortStudents(c.students); sortLessons(c); sortExams(c);
  return c;
}
/** Vergleicht mit dem zuletzt gesicherten Stand und merkt sich, was sich wann geändert hat. */
export function stamp(c: Course, before: Snap | undefined, now: number): Snap {
  const cur = snap(flat(c)), t = (c.t ??= {});
  // Nie älter als etwas schon Gesehenes, auch wenn die Uhren der Geräte abweichen
  let at = 0; const tick = () => { if (!at) { at = now; for (const k in t) if (t[k]! >= at) at = t[k]! + 1; } return at; };
  const auto = new Set(c.lessons.filter(untouched).map(l => l.id)), touched = new Set<string>(), weak = (k: string) => Math.max(t[k] ?? 0, AUTO) + 0.001;
  for (const [k, v] of cur) {
    if (before ? before.has(k) && before.get(k) === v : t[k] != null) continue;
    const [a, id, f] = k.split('/'), old = t[k] ?? 0, les = a === 'l';
    if (les && auto.has(id!) && old < DEFAULT) t[k] = weak(k);
    else if (!before || (!old && f === 'e' && v === '{"a":"p"}')) t[k] = DEFAULT;
    else { t[k] = tick(); if (les) touched.add(id!); }
  }
  if (before) for (const k of before.keys()) {
    if (cur.has(k)) continue;
    const [a, id] = k.split('/'), L = `l/${id}/`;
    // Eine leere geplante Stunde verschwindet nur schwach: Hat ein anderes Gerät dort schon Noten, bleiben sie erhalten.
    if (a === 'l' && !cur.has(`l/${id}`) && before.get(L + 'plan') === 'true' && !before.has(L + 'off') && before.get(L + 'topic') === '""') { t[k] = weak(k); continue; }
    t[k] = tick(); if (a === 'l') touched.add(id!);
  }
  for (const id of touched) if (cur.has(`l/${id}`) && (t[`l/${id}`] ?? 0) <= DEFAULT) for (const k of cur.keys()) if (k === `l/${id}` || (k.startsWith(`l/${id}/`) && !k.startsWith(`l/${id}/e/`))) t[k] = tick();
  return cur;
}
const won = (ta: number, tb: number, a: unknown, b: unknown) => (ta !== tb ? tb > ta : (JSON.stringify(b) ?? '') > (JSON.stringify(a) ?? ''));
export function mergeCourse(a: Course, b: Course): { c: Course; n: number } {
  const A = flat(a), B = flat(b), ta = a.t ?? {}, tb = b.t ?? {}, m: Flat = new Map(), t: Stamps = {};
  for (const k of new Set([...Object.keys(ta), ...Object.keys(tb), ...A.keys(), ...B.keys()])) {
    const x = ta[k] ?? (A.has(k) ? DEFAULT : 0), y = tb[k] ?? (B.has(k) ? DEFAULT : 0), v = won(x, y, A.get(k), B.get(k)) ? B.get(k) : A.get(k);
    t[k] = Math.max(x, y); if (v !== undefined) m.set(k, v);
  }
  const c = build(a.id, m);
  // Leere geplante Spalten, die eine Stunde desselben Tages schon abdeckt, fallen weg
  c.lessons = c.lessons.filter(l => !untouched(l) || !c.lessons.some(o => o !== l && o.date === l.date && !untouched(o) && (o.p == null || (o.p < l.p! + (l.n ?? 1) && l.p! < o.p + (o.n ?? 1)))));
  c.t = t;
  const C = flat(c); let n = 0; for (const [k, v] of C) if (!same(A.get(k), v)) n++; for (const k of A.keys()) if (!C.has(k)) n++;
  return { c, n };
}

const SHARED = ['teacher', 'school', 'raster', 'split', 'free', 'ownFree'] as const;
export function flatSettings(s: Settings): Flat {
  const m: Flat = new Map(); for (const k of SHARED) if (s[k] !== undefined) m.set(k, s[k]);
  for (const y in s.years) m.set(`years|${y}`, s.years[y]);
  for (const y in s.plans) { m.set(`plans|${y}|from`, s.plans[y]!.from); m.set(`plans|${y}|slots`, s.plans[y]!.slots); }
  return m;
}
export function stampSettings(s: Settings, before: Snap | undefined, now: number): Snap {
  const cur = snap(flatSettings(s)), t = (s.t ??= {}), at = Object.values(t).reduce((a, b) => Math.max(a, b + 1), now);
  for (const [k, v] of cur) if (before ? before.get(k) !== v : t[k] == null) t[k] = before ? at : DEFAULT;
  if (before) for (const k of before.keys()) if (!cur.has(k)) t[k] = at;
  return cur;
}
function mergeSettings(a: Settings, b: Settings): Settings {
  const A = flatSettings(a), B = flatSettings(b), ta = a.t ?? {}, tb = b.t ?? {}, r: Settings = { ...a, years: { ...a.years }, plans: { ...a.plans }, t: {}, gone: { ...b.gone, ...a.gone } };
  let again = false;
  for (const k of new Set([...A.keys(), ...B.keys(), ...Object.keys(ta), ...Object.keys(tb)])) {
    const x = ta[k] ?? 0, y = tb[k] ?? 0, take = won(x, y, A.get(k), B.get(k)), v = take ? B.get(k) : A.get(k), [p, yr, f] = k.split('|') as [string, string?, string?];
    r.t![k] = Math.max(x, y); if (!take) continue;
    if (p === 'years') { if (v) r.years[yr!] = v as Settings['years'][string]; }
    else if (p === 'plans') { if (v !== undefined) r.plans![yr!] = { from: b.plans![yr!]!.from, slots: [], ...r.plans![yr!], [f!]: v }; }
    else (r as any)[p] = v;
    if (p !== 'years' && p !== 'teacher' && p !== 'school' && !same(A.get(k), v)) again = true;
  }
  for (const y in r.plans) { const d = [a.plans?.[y]?.done, b.plans?.[y]?.done].filter((x): x is string => !!x).sort().pop(); r.plans[y] = { ...r.plans[y]!, ...(d ? { done: d } : {}) }; }
  if (again || b.replan) r.replan = true;
  return r;
}
export interface Merged { state: State; changed: number; added: string[]; removed: string[] }
/** Führt den Stand eines anderen Geräts mit dem eigenen zusammen. Das Ergebnis ist auf beiden Geräten gleich. */
export function mergeState(a: State, b: State): Merged {
  const settings = mergeSettings(a.settings, b.settings), gone = settings.gone ?? {}, added: string[] = [], removed: string[] = [], courses: Course[] = []; let changed = 0;
  for (const c of a.courses) {
    if (gone[c.id]) { removed.push(c.name); continue; }
    const o = b.courses.find(x => x.id === c.id); if (!o) { courses.push(c); continue; }
    const r = mergeCourse(c, o); changed += r.n; courses.push(r.n || Object.keys(r.c.t!).length ? r.c : c);
  }
  for (const c of b.courses) if (!gone[c.id] && !a.courses.some(x => x.id === c.id)) { courses.push(c); added.push(c.name); }
  return { state: { v: a.v, settings, courses }, changed, added, removed };
}
