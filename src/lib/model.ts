import type { Free, Plan } from './plan';

export type Attendance = 'p' | 'l' | 'x'; // anwesend, verspätet, abwesend
export type Quarter = 1 | 2 | 3 | 4;
export type Half = 1 | 2;
export type FinalKey = 'q1' | 'q2' | 'q3' | 'q4' | 'h1' | 'h2' | 'y';

/** Begründung zu einer Note: Kennungen aus reasons.ts und freier Text */
export interface Note { r?: string[]; t?: string }
export interface Entry {
  a: Attendance;
  /** entschuldigt (nur bei Abwesenheit) */
  ex?: boolean;
  /** Material fehlt */
  mm?: boolean;
  /** Stundennote 1..5 für ++ bis −− */
  g?: number;
  /** Kommentar zur Stundennote */
  k?: Note;
}
/** code: zufälliges Kürzel für Ausgaben ohne Klarnamen */
export interface Student { id: string; last: string; first: string; code: string }
export interface Lesson {
  id: string; date: string; topic: string; e: Record<string, Entry>;
  /** erste Stunde laut Stundenplan und Anzahl der Stunden */
  p?: number; n?: number;
  /** geplant, aber noch nichts erfasst */
  plan?: boolean;
  /** entfallen, zählt nirgends */
  off?: boolean;
}
export interface Exam {
  id: string; title: string; kind: string; date: string;
  /** Gewicht innerhalb der schriftlichen Noten */
  weight: number;
  /** Note 0,7 (1+) bis 6, 'x' = nicht mitgeschrieben */
  r: Record<string, number | 'x'>;
  /** Kommentare zu den Noten */
  n?: Record<string, Note>;
}
export interface Course {
  id: string; year: string; name: string; subject: string;
  safetyOn: boolean;
  /** Anteil der Stundennoten in Prozent */
  weightOral: number;
  halfMode: 'quarters' | 'pooled';
  students: Student[]; lessons: Lesson[]; exams: Exam[];
  /** von der Lehrkraft festgelegte Noten, immer als Notenwert gespeichert */
  finals: Record<string, Partial<Record<FinalKey, number>>>;
  finalNotes?: Record<string, Partial<Record<FinalKey, Note>>>;
  comments: Record<string, { 1?: string; 2?: string }>;
  /** Datum der Sicherheitsbelehrung je Halbjahr */
  safety: Record<string, { 1?: string; 2?: string }>;
  /** Zeitpunkt der letzten Änderung je Wert, für den Abgleich zwischen Geräten */
  t?: Record<string, number>;
}
/** Startdatum der vier Quartale */
export type YearCfg = [string, string, string, string];
export interface Settings {
  teacher: string; school: string; year: string;
  years: Record<string, YearCfg>;
  lockMin: number;
  lastBackup?: string;
  /** Stundenplan je Schuljahr */
  plans?: Record<string, Plan>;
  /** Beginn und Ende der Unterrichtsstunden, wenn vom Standard abweichend */
  raster?: [string, string][];
  free?: Free[];
  /** Eingebaute Ferien für NRW nicht verwenden, nur die eigene Liste */
  ownFree?: boolean;
  /** Doppelstunden als zwei getrennte Spalten */
  replan?: boolean; split?: boolean;
  /** Kommentar-Popup nach einer Note aus */
  quiet?: boolean;
  /** Zeitpunkte der letzten Änderung, gelöschte Kurse und letzter Abgleich */
  t?: Record<string, number>; gone?: Record<string, number>; lastSync?: string;
  /** Passwort der Abgleichdatei, nur auf diesem Gerät und nie in einer Datei */
  syncPw?: string;
  /** Version, deren Änderungen zuletzt gezeigt wurden, je Gerät */
  seenV?: string;
}
export interface State { v: number; settings: Settings; courses: Course[] }

export const SCHEMA = 1;
export const KINDS = ['Klausur', 'Klassenarbeit', 'Test', 'Referat', 'Protokoll', 'Sonstiges'];

export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return Array.from(b, x => x.toString(36).padStart(2, '0')).join('');
};
// ohne verwechselbare Zeichen (0/O, 1/I/L …)
const LET = 'ACDEFHJKMNPRTUVWXY', DIG = '34679';
/** Zufälliges Kürzel aus Buchstaben und Ziffern, z. B. K7MX4. Hat keinen Bezug zum Namen. */
export function newCode(taken: Set<string>): string {
  for (;;) {
    const r = crypto.getRandomValues(new Uint32Array(5));
    const c = [LET, DIG, LET, LET, DIG].map((s, i) => s[r[i]! % s.length]).join('');
    if (!taken.has(c)) { taken.add(c); return c; }
  }
}
export function renewCodes(c: Course) { const t = new Set<string>(); for (const s of c.students) s.code = newCode(t); }
const p2 = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const today = () => iso(new Date());
export const parseIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y!, m! - 1, d!); };
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(parseIso(s)) === s;
export const fmtDate = (s: string) => { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
export const fmtShort = (s: string) => { const [, m, d] = s.split('-'); return `${d}.${m}.`; };

export function yearOf(date: string): string {
  const [y, m] = date.split('-').map(Number);
  const s = m! >= 8 ? y! : y! - 1;
  return `${s}/${p2((s + 1) % 100)}`;
}
export function nextYear(year: string): string { const s = parseInt(year) + 1; return `${s}/${p2((s + 1) % 100)}`; }
export function defaultYearCfg(year: string): YearCfg {
  const s = parseInt(year);
  return [`${s}-08-01`, `${s}-11-15`, `${s + 1}-02-01`, `${s + 1}-04-15`];
}
export function yearCfg(s: Settings, year: string): YearCfg { return s.years[year] ?? defaultYearCfg(year); }
export function quarterOf(date: string, c: YearCfg): Quarter {
  return date >= c[3] ? 4 : date >= c[2] ? 3 : date >= c[1] ? 2 : 1;
}
export const halfOf = (q: Quarter): Half => (q <= 2 ? 1 : 2);

export function newState(): State {
  const year = yearOf(today());
  return { v: SCHEMA, settings: { teacher: '', school: '', year, years: { [year]: defaultYearCfg(year) }, lockMin: 5 }, courses: [] };
}
export function newCourse(year: string, p: Partial<Course> = {}): Course {
  return {
    id: uid(), year, name: '', subject: '', safetyOn: false, weightOral: 50, halfMode: 'quarters',
    students: [], lessons: [], exams: [], finals: {}, comments: {}, safety: {}, ...p,
  };
}
export const isScience = (subject: string) => /chemi|physik|biolog|naturw|nawi|\bnw\b|technik|\bch\b|\bbi\b|\bph\b/i.test(subject);

/** Kopie des Kurses für Ausgaben: Kürzel statt Namen, nach Kürzel sortiert, damit die Reihenfolge nichts verrät. */
export function pseudonymize(c: Course): Course {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = c.students.flatMap(s => [[`${s.first} ${s.last}`, s.code], [s.last, s.code], [s.first, s.code], ...s.first.split(/[\s-]+/).map(f => [f, s.code])] as [string, string][])
    .filter(([n]) => n.trim().length > 1).sort((a, b) => b[0].length - a[0].length);
  const map = new Map(names.map(([n, k]) => [n.trim().toLowerCase(), k]));
  // ohne Lookbehind, das kennt Safari erst ab iPadOS 16.4
  const re = names.length ? new RegExp(`(^|[^\\p{L}])(${names.map(([n]) => esc(n.trim())).join('|')})(s?)(?![\\p{L}])`, 'giu') : null;
  const clean = (t: string) => (re ? t.replace(re, (_, b: string, n: string) => b + (map.get(n.toLowerCase()) ?? '')) : t);
  const comments: Course['comments'] = {};
  for (const [id, x] of Object.entries(c.comments)) {
    // In der eigenen Bemerkung immer das eigene Kürzel, auch wenn zwei denselben Vornamen haben
    const own = c.students.find(s => s.id === id);
    const mine = own && own.first ? new RegExp(`(^|[^\\p{L}])${esc(own.first)}s?(?![\\p{L}])`, 'giu') : null;
    const f = (t?: string) => (t ? clean(mine ? t.replace(mine, (_, b: string) => b + own!.code) : t) : t);
    comments[id] = { 1: f(x[1]), 2: f(x[2]) };
  }
  const note = (sid: string, k: Note): Note => { const own = c.students.find(s => s.id === sid), t = k.t && own?.first ? k.t.replace(new RegExp(`(^|[^\\p{L}])${esc(own.first)}s?(?![\\p{L}])`, 'giu'), (_, b: string) => b + own.code) : k.t; return { ...k, t: t && clean(t) }; };
  const notes = <T extends Record<string, Note | undefined>>(sid: string, m: T): T => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v && note(sid, v)])) as T;
  const lessons = c.lessons.map(l => ({ ...l, e: Object.fromEntries(Object.entries(l.e).map(([i, e]) => [i, e.k ? { ...e, k: note(i, e.k) } : e])) }));
  const exams = c.exams.map(x => ({ ...x, n: x.n && Object.fromEntries(Object.entries(x.n).map(([i, k]) => [i, note(i, k)])) }));
  const finalNotes = c.finalNotes && Object.fromEntries(Object.entries(c.finalNotes).map(([i, m]) => [i, notes(i, m)]));
  return { ...c, t: undefined, comments, lessons, exams, finalNotes, students: c.students.map(s => ({ ...s, last: s.code, first: '' })).sort((a, b) => (a.last < b.last ? -1 : 1)) };
}

const coll = new Intl.Collator('de', { sensitivity: 'base', numeric: true });
export const sortStudents = (l: Student[]) => l.sort((a, b) => coll.compare(a.last, b.last) || coll.compare(a.first, b.first));
export const fullName = (s: Student) => (s.first ? `${s.last}, ${s.first}` : s.last);

export const sortExams = (c: Course) => c.exams.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
export const sortLessons = (c: Course) => c.lessons.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.p ?? 99) - (b.p ?? 99)));
export function addLesson(c: Course, date: string): Lesson {
  const l: Lesson = { id: uid(), date, topic: '', e: {} };
  for (const s of c.students) l.e[s.id] = { a: 'p' };
  c.lessons.push(l);
  sortLessons(c);
  return l;
}
/** Nimmt neue Schüler auf. In Stunden ab heute gelten sie als anwesend, ältere Stunden bleiben ohne Eintrag. */
export function addStudents(c: Course, list: { last: string; first: string }[], from = today()): number {
  const key = (s: { last: string; first: string }) => `${s.last}|${s.first}`.toLowerCase();
  const have = new Set(c.students.map(key));
  const codes = new Set(c.students.map(s => s.code));
  let n = 0;
  for (const x of list) {
    if (!x.last || have.has(key(x))) continue;
    have.add(key(x));
    const s = { id: uid(), last: x.last, first: x.first, code: newCode(codes) };
    c.students.push(s);
    for (const l of c.lessons) if (l.date >= from && !l.plan) l.e[s.id] = { a: 'p' };
    n++;
  }
  sortStudents(c.students);
  return n;
}
export function removeStudent(c: Course, id: string) {
  c.students = c.students.filter(s => s.id !== id);
  for (const l of c.lessons) delete l.e[id];
  for (const x of c.exams) delete x.r[id];
  for (const x of c.exams) delete x.n?.[id];
  delete c.finalNotes?.[id]; delete c.finals[id]; delete c.comments[id]; delete c.safety[id];
}
/** Prüft eine eingelesene Sicherung und hebt ältere Datenstände an. */
export function migrate(s: State): State {
  if (!s || typeof s.v !== 'number' || !s.settings || !Array.isArray(s.courses)) throw new Error('Unbekanntes Datenformat.');
  if (s.v > SCHEMA) throw new Error('Die Daten stammen aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  // Eine fremde oder beschädigte Datei darf keine Schlüssel wie „__proto__“ einschleusen und die App nicht unbrauchbar machen
  const bad = () => { throw new Error('Die Datei ist beschädigt.'); }, id = (k: unknown) => { if (typeof k !== 'string' || !/^[\w-]{1,64}$/.test(k) || k === '__proto__') bad(); };
  const walk = (v: unknown, n = 0) => { if (n > 12) bad(); if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') bad(); walk((v as Record<string, unknown>)[k], n + 1); } };
  walk(s);
  for (const c of s.courses) {
    id(c.id); if (typeof c.name !== 'string' || ![c.students, c.lessons, c.exams].every(Array.isArray)) bad();
    for (const x of c.students) { id(x.id); if (typeof x.last !== 'string' || typeof x.first !== 'string') bad(); }
    for (const l of c.lessons) { id(l.id); if (!isDate(l.date) || !l.e || typeof l.e !== 'object') bad(); }
    for (const x of c.exams) { id(x.id); if (!isDate(x.date) || !x.r || typeof x.r !== 'object') bad(); }
  }
  return s;
}
