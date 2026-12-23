import type { Course, Exam, FinalKey, Half, Quarter, YearCfg } from './model';
import { halfOf, quarterOf } from './model';

export const SYM = ['++', '+', 'o', '−', '−−']; // Index 0..4 = Note 1..5
export const GRADES: [string, number][] = [
  ['1+', 0.7], ['1', 1], ['1−', 1.3], ['2+', 1.7], ['2', 2], ['2−', 2.3], ['3+', 2.7], ['3', 3], ['3−', 3.3],
  ['4+', 3.7], ['4', 4], ['4−', 4.3], ['5+', 4.7], ['5', 5], ['5−', 5.3], ['6', 6],
];
export const labelOf = (v: number) => GRADES.find(o => Math.abs(o[1] - v) < 1e-6)?.[0] ?? num(v);

export const num = (n: number, d = 2) => n.toFixed(d).replace('.', ',');
/** Kaufmännisch runden, ohne dass 2,675 durch Gleitkommafehler kippt. */
const rnd = (n: number, f: number) => Math.round(n * f + 1e-9) / f;

export const fmtNote = (n: number | null) => (n == null ? '' : num(rnd(n, 100)));
export const fmtFinal = (n: number | null | undefined) => (n == null ? '' : labelOf(n));
/** Vorschlag: im Quartal mit Tendenz, im Halbjahr und Schuljahr als ganze Note. */
export function suggest(n: number | null, key: FinalKey): number | null {
  if (n == null) return null;
  if (!key.startsWith('q')) return Math.min(6, Math.max(1, Math.round(n + 1e-9)));
  return GRADES.reduce((b, g) => (Math.abs(g[1] - n) < Math.abs(b - n) - 1e-9 ? g[1] : b), 0.7);
}

const mean = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

export interface Stats { recorded: number; present: number; late: number; absent: number; excused: number; material: number; graded: number }
export interface Result {
  oral: number | null; written: number | null;
  /** berechneter Wert */
  calc: number | null;
  /** von der Lehrkraft festgelegt */
  set: number | null;
  /** set, sonst calc */
  eff: number | null;
}

/** Erfasste Stunden. Entfallene und noch leere geplante Stunden zählen nicht. */
export const lessonsIn = (c: Course, y: YearCfg, qs: Quarter[]) => c.lessons.filter(l => !l.off && !l.plan && qs.includes(quarterOf(l.date, y)));
export const examsIn = (c: Course, y: YearCfg, qs: Quarter[]) => c.exams.filter(l => qs.includes(quarterOf(l.date, y)));

function raw(c: Course, y: YearCfg, sid: string, qs: Quarter[]) {
  const gs: number[] = [];
  for (const l of lessonsIn(c, y, qs)) {
    const e = l.e[sid];
    if (e && e.a !== 'x' && e.g) gs.push(e.g);
  }
  let sum = 0, w = 0;
  for (const x of examsIn(c, y, qs)) {
    const v = x.r[sid];
    if (typeof v !== 'number' || !(x.weight > 0)) continue;
    sum += v * x.weight; w += x.weight;
  }
  const oral = mean(gs), written = w ? sum / w : null;
  const k = c.weightOral / 100;
  // Fehlt ein Bereich ganz, zählt der andere allein.
  const calc = oral == null ? written : written == null ? oral : oral * k + written * (1 - k);
  return { oral, written, calc };
}
const withSet = (c: Course, sid: string, key: FinalKey, r: { oral: number | null; written: number | null; calc: number | null }): Result => {
  const set = c.finals[sid]?.[key] ?? null;
  return { ...r, set, eff: set ?? r.calc };
};
export const quarterResult = (c: Course, y: YearCfg, sid: string, q: Quarter) => withSet(c, sid, `q${q}`, raw(c, y, sid, [q]));
export const quartersOf = (h: Half): [Quarter, Quarter] => (h === 1 ? [1, 2] : [3, 4]);

export type Period = 'q1' | 'q2' | 'q3' | 'q4' | 'h1' | 'h2' | 'y';
export const PERIOD: Record<Period, string> = { q1: '1. Quartal', q2: '2. Quartal', q3: '3. Quartal', q4: '4. Quartal', h1: '1. Halbjahr', h2: '2. Halbjahr', y: 'Schuljahr' };
const nr = (p: Period) => Number(p[1]);
export const periodQuarters = (p: Period): Quarter[] => (p === 'y' ? [1, 2, 3, 4] : p[0] === 'h' ? [...quartersOf(nr(p) as Half)] : [nr(p) as Quarter]);
/** Halbjahre, die der Zeitraum berührt (für Bemerkung und Sicherheitsbelehrung) */
export const periodHalves = (p: Period): Half[] => (p === 'y' ? [1, 2] : p[0] === 'h' ? [nr(p) as Half] : [halfOf(nr(p) as Quarter)]);
export function periodResult(c: Course, y: YearCfg, sid: string, p: Period): Result {
  if (p === 'y') { const r = raw(c, y, sid, [1, 2, 3, 4]); return { ...yearResult(c, y, sid), oral: r.oral, written: r.written }; }
  return p[0] === 'h' ? halfResult(c, y, sid, nr(p) as Half) : quarterResult(c, y, sid, nr(p) as Quarter);
}
/** Wie oft jede Stundennote ++ bis −− vergeben wurde. */
export function symCounts(c: Course, y: YearCfg, sid: string, qs: Quarter[]): number[] {
  const n = [0, 0, 0, 0, 0];
  for (const l of lessonsIn(c, y, qs)) { const e = l.e[sid]; if (e && e.a !== 'x' && e.g) n[e.g - 1]!++; }
  return n;
}
/** Bausteine der Note so, wie sie gerechnet wird: je Quartal oder für das ganze Halbjahr, mit den tatsächlich wirksamen Anteilen. */
export interface Part { title: string; oral: number | null; written: number | null; wOral: number; eff: number | null; set: boolean }
export function composition(c: Course, y: YearCfg, sid: string, p: Period): Part[] {
  const mk = (title: string, r: Result): Part => ({ title, oral: r.oral, written: r.written, wOral: r.oral == null ? 0 : r.written == null ? 100 : c.weightOral, eff: r.eff, set: r.set != null });
  if (c.halfMode === 'pooled' && p[0] !== 'q') return periodHalves(p).map(h => mk(`${h}. Halbjahr`, halfResult(c, y, sid, h))).filter(x => x.eff != null);
  return periodQuarters(p).map(q => mk(`${q}. Quartal`, quarterResult(c, y, sid, q))).filter(x => x.eff != null);
}
export function halfResult(c: Course, y: YearCfg, sid: string, h: Half): Result {
  const qs = quartersOf(h), r = raw(c, y, sid, qs);
  if (c.halfMode === 'quarters') r.calc = mean(qs.map(q => quarterResult(c, y, sid, q).eff).filter((n): n is number => n != null));
  return withSet(c, sid, `h${h}`, r);
}
export function yearResult(c: Course, y: YearCfg, sid: string): Result {
  const hs = ([1, 2] as Half[]).map(h => halfResult(c, y, sid, h).eff).filter((n): n is number => n != null);
  return withSet(c, sid, 'y', { oral: null, written: null, calc: mean(hs) });
}
export function stats(c: Course, y: YearCfg, sid: string, qs: Quarter[]): Stats {
  const s: Stats = { recorded: 0, present: 0, late: 0, absent: 0, excused: 0, material: 0, graded: 0 };
  for (const l of lessonsIn(c, y, qs)) {
    const e = l.e[sid];
    if (!e) continue;
    s.recorded++;
    if (e.a === 'x') { s.absent++; if (e.ex) s.excused++; continue; }
    if (e.a === 'l') s.late++; else s.present++;
    if (e.mm) s.material++;
    if (e.g) s.graded++;
  }
  return s;
}
export function examMean(x: Exam): { mean: number | null; n: number } {
  const v = Object.values(x.r).filter((n): n is number => typeof n === 'number');
  return { mean: mean(v), n: v.length };
}
