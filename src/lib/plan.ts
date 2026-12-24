// Stundenplan: legt für jedes vergangene Datum bis heute die geplanten Stunden als Spalten an.
import type { Course, Lesson, Settings, State } from './model';
import { iso, parseIso, sortLessons, uid } from './model';

/** d: Wochentag 1 = Montag … 5 = Freitag, p: Stunde ab 1, w: 0 nur gerade, 1 nur ungerade Kalenderwoche */
export interface Slot { c: string; d: number; p: number; w?: 0 | 1 }
export interface Plan { from: string; /** bis einschließlich dieses Tages angelegt */ done?: string; slots: Slot[] }
export interface Free { from: string; to: string; name: string }

export const RASTER: [string, string][] = [
  ['08:05', '08:50'], ['08:55', '09:40'], ['10:00', '10:45'], ['10:50', '11:35'], ['11:50', '12:35'],
  ['12:40', '13:25'], ['13:30', '14:15'], ['14:15', '15:00'], ['15:00', '15:45'], ['15:45', '16:30'],
];
export const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
export const raster = (s: Settings) => s.raster ?? RASTER;
export const addDays = (d: string, n: number) => { const x = parseIso(d); x.setDate(x.getDate() + n); return iso(x); };
/** ISO-Wochentag, 1 = Montag */
export const weekday = (d: string) => parseIso(d).getDay() || 7;
export function isoWeek(d: string): number {
  const x = parseIso(d); x.setDate(x.getDate() + 4 - (x.getDay() || 7)); // Donnerstag derselben Woche
  return Math.floor((Math.round((Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) - Date.UTC(x.getFullYear(), 0, 1)) / 864e5)) / 7) + 1;
}
function easter(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return iso(new Date(y, Math.floor(n / 31) - 1, (n % 31) + 1));
}
/** Gesetzliche Feiertage, die in allen Bundesländern gelten */
export function holiday(d: string): string | null {
  const y = Number(d.slice(0, 4)), md = d.slice(5), E = easter(y);
  const fix: Record<string, string> = { '01-01': 'Neujahr', '05-01': 'Tag der Arbeit', '10-03': 'Tag der Deutschen Einheit', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag' };
  return fix[md] ?? ({ [addDays(E, -2)]: 'Karfreitag', [addDays(E, 1)]: 'Ostermontag', [addDays(E, 39)]: 'Christi Himmelfahrt', [addDays(E, 50)]: 'Pfingstmontag' } as Record<string, string>)[d] ?? null;
}
/** Schulferien und zusätzliche Feiertage in NRW, Quelle: openholidaysapi.org, abgerufen am 23.12.2026 */
export const NRW: Free[] = [
  ['2026-07-20', '2026-09-01', 'Sommerferien'], ['2026-10-17', '2026-10-31', 'Herbstferien'], ['2026-12-23', '2027-01-06', 'Weihnachtsferien'], ['2027-03-22', '2027-04-03', 'Osterferien'],
  ['2027-05-18', '2027-05-18', 'Pfingstferien'], ['2027-05-27', '2027-05-27', 'Fronleichnam'], ['2027-07-19', '2027-08-31', 'Sommerferien'], ['2027-10-23', '2027-11-06', 'Herbstferien'],
  ['2027-11-01', '2027-11-01', 'Allerheiligen'], ['2027-12-24', '2028-01-08', 'Weihnachtsferien'], ['2028-04-10', '2028-04-22', 'Osterferien'], ['2028-06-15', '2028-06-15', 'Fronleichnam'], ['2028-07-10', '2028-08-22', 'Sommerferien'],
].map(([from, to, name]) => ({ from: from!, to: to!, name: name! }));
export const freeOn = (s: Settings, d: string): string | null => (s.ownFree ? null : NRW.find(f => f.from <= d && d <= f.to)?.name) ?? s.free?.find(f => f.from <= d && d <= f.to)?.name ?? holiday(d);

/** Stunden eines Kurses an einem Tag. Direkt aufeinanderfolgende Stunden bilden eine Doppelstunde. */
export function blocks(plan: Plan, course: string, d: string, split = false): { p: number; n: number }[] {
  const wd = weekday(d), w = isoWeek(d) % 2;
  const ps = [...new Set(plan.slots.filter(s => s.c === course && s.d === wd && (s.w == null || s.w === w)).map(s => s.p))].sort((a, b) => a - b), out: { p: number; n: number }[] = [];
  for (const p of ps) { const l = out[out.length - 1]; if (!split && l && l.p + l.n === p) l.n++; else out.push({ p, n: 1 }); }
  return out;
}
const covers = (l: Lesson, b: { p: number; n: number }) => l.p == null || (l.p < b.p + b.n && b.p < l.p + (l.n ?? 1));
/** Leere, geplante Spalte: noch nichts erfasst, zählt in keiner Statistik */
export const untouched = (l: Lesson) => !!l.plan && !l.off && !l.topic;

/** Legt fehlende Spalten bis heute an. Gibt die geänderten Kurse zurück; `moved` sagt, ob sich der Plan-Stand geändert hat. */
export function syncPlan(st: State, today: string): { courses: Course[]; moved: boolean } {
  const changed = new Set<Course>(); let moved = false;
  for (const [year, plan] of Object.entries(st.settings.plans ?? {})) {
    const s0 = parseInt(year), start = [plan.from, `${s0}-08-01`].sort()[1]!, last = [today, `${s0 + 1}-07-31`].sort()[0]!;
    const cs = st.courses.filter(c => c.year === year && plan.slots.some(s => s.c === c.id));
    for (let d = plan.done && plan.done >= start ? addDays(plan.done, 1) : start; d <= last; d = addDays(d, 1)) {
      plan.done = d; moved = true;
      if (weekday(d) > 5 || freeOn(st.settings, d)) continue;
      for (const c of cs) {
        const have = c.lessons.filter(l => l.date === d);
        for (const b of blocks(plan, c.id, d, st.settings.split)) {
          if (have.some(l => covers(l, b))) continue;
          // feste Kennung, damit dieselbe Stunde auf jedem Gerät dieselbe ist
          const id = `${d}-${b.p}`; if (c.lessons.some(l => l.id === id)) continue;
          c.lessons.push({ id, date: d, topic: '', e: {}, p: b.p, n: b.n, plan: true }); changed.add(c);
        }
      }
    }
  }
  for (const c of changed) sortLessons(c);
  return { courses: [...changed], moved };
}
/** Nach einer Änderung am Plan: leere Spalten ab `from` verwerfen und den Stand zurücksetzen, damit neu angelegt wird. */
export function resetPlan(st: State, year: string, from: string): Course[] {
  const plan = st.settings.plans?.[year], changed: Course[] = [];
  if (!plan) return changed;
  if (plan.done && plan.done >= from) plan.done = addDays(from, -1);
  for (const c of st.courses) {
    if (c.year !== year) continue;
    const keep = c.lessons.filter(l => !(l.date >= from && l.p != null && untouched(l)));
    if (keep.length !== c.lessons.length) { c.lessons = keep; changed.push(c); }
  }
  return changed;
}
/** Bringt alle Spalten auf den Stand von heute. Eine Änderung am Plan ist mit `replan` vorgemerkt und übersteht so auch eine Sperre. */
export function updatePlan(st: State, today: string): { courses: Course[]; moved: boolean } {
  const s = st.settings, redo = !!s.replan, plan = s.plans?.[s.year];
  const a = redo ? (plan ? resetPlan(st, s.year, plan.from) : []) : [];
  delete s.replan;
  a.push(...dropFree(st));
  const r = syncPlan(st, today);
  return { courses: [...new Set([...a, ...r.courses])], moved: redo || r.moved };
}
/** Leere Spalten an inzwischen freien Tagen entfernen */
export function dropFree(st: State): Course[] {
  return st.courses.filter(c => { const keep = c.lessons.filter(l => !(l.p != null && untouched(l) && freeOn(st.settings, l.date))); const x = keep.length !== c.lessons.length; if (x) c.lessons = keep; return x; });
}
/** Erste Berührung einer geplanten Stunde: alle gelten als anwesend, Ausnahmen trägt die Lehrkraft ein. */
export function startLesson(c: Course, l: Lesson) {
  if (!l.plan) return;
  delete l.plan;
  for (const s of c.students) l.e[s.id] ??= { a: 'p' };
}
/** Kurs, der gerade läuft oder in den nächsten zehn Minuten beginnt */
export function currentCourse(s: Settings, year: string, date: string, time: string): string | null {
  const plan = s.plans?.[year]; if (!plan || date < plan.from || weekday(date) > 5 || freeOn(s, date)) return null;
  const min = (t: string) => { const [h, m] = t.split(':').map(Number); return h! * 60 + m!; }, now = min(time), w = isoWeek(date) % 2, r = raster(s);
  const hit = plan.slots.filter(x => x.d === weekday(date) && (x.w == null || x.w === w) && r[x.p - 1]);
  return (hit.find(x => min(r[x.p - 1]![0]) <= now && now < min(r[x.p - 1]![1])) ?? hit.find(x => { const k = min(r[x.p - 1]![0]) - now; return k > 0 && k <= 10; }))?.c ?? null;
}
