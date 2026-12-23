// Vorgefertigte Begründungen zu Noten. Die Kriterien folgen § 6 APO-S I (mündliche und praktische Leistungen, Mitarbeit,
// kurze schriftliche Übungen, sprachliche Richtigkeit) und § 48 SchulG NRW (Kenntnisse, Fähigkeiten, Notenstufen).
// Die Formulierungen sind eigene Kurzfassungen, kein Verordnungstext.
import type { Course, FinalKey, Note, YearCfg } from './model';
import { SYM, examsIn, labelOf, lessonsIn, periodHalves, periodQuarters, type Period } from './grades';

export type Level = 1 | 0 | -1; // gelungen, teilweise, Entwicklungsbedarf
export interface Reason { id: string; crit: string; level: Level; text: string }
export const CRIT: [string, string, string, string, string][] = [
  ['mit', 'Mitarbeit', 'Beteiligt sich durchgehend von sich aus', 'Beteiligt sich gelegentlich', 'Beteiligt sich kaum oder nur nach Aufforderung'],
  ['bei', 'Mündliche Beiträge', 'Beiträge sind durchdacht und gut begründet', 'Beiträge sind meist richtig, aber knapp begründet', 'Beiträge sind oft falsch oder ohne Bezug zum Thema'],
  ['wis', 'Kenntnisse', 'Fachwissen ist sicher und vollständig', 'Grundwissen ist da, mit kleinen Lücken', 'Fachwissen hat deutliche Lücken'],
  ['anw', 'Anwenden', 'Überträgt Gelerntes sicher auf neue Aufgaben', 'Löst bekannte Aufgaben, neue nur mit Hilfe', 'Kann Gelerntes noch nicht anwenden'],
  ['pra', 'Praktische Leistung', 'Arbeitet praktisch sorgfältig und genau', 'Praktische Arbeit mit kleinen Ungenauigkeiten', 'Praktische Arbeit ist unvollständig oder ungenau'],
  ['sch', 'Schriftliche Leistung', 'Schriftliche Leistung fast ohne Fehler', 'Schriftliche Leistung mit einigen Fehlern', 'Schriftliche Leistung überwiegend fehlerhaft'],
  ['spr', 'Sprache und Fachbegriffe', 'Drückt sich richtig aus, nutzt Fachbegriffe sicher', 'Verständlich, Fachbegriffe teils unsicher', 'Häufige Sprachfehler, Fachbegriffe fehlen'],
];
const LV: Level[] = [1, 0, -1];
const STEP = ['im besonderen Maße', 'voll', 'im Allgemeinen', 'trotz Mängeln im Ganzen noch', 'nicht, Grundkenntnisse sind aber da', 'nicht, Grundkenntnisse sind sehr lückenhaft'];
export const REASONS: Reason[] = [
  ...CRIT.flatMap(([k, crit, ...t]) => t.map((text, i) => ({ id: k + '+0-'[i], crit, level: LV[i]!, text }))),
  ...STEP.map((t, i) => ({ id: `st${i + 1}`, crit: 'Anforderungen insgesamt', level: (i < 2 ? 1 : i < 4 ? 0 : -1) as Level, text: `Entspricht den Anforderungen ${t}` })),
  { id: 'nach', crit: 'Besondere Fälle', level: 0, text: 'Nicht erbracht, wird nachgeholt' },
  { id: 'verw', crit: 'Besondere Fälle', level: -1, text: 'Leistung verweigert' },
  { id: 'taus', crit: 'Besondere Fälle', level: -1, text: 'Täuschungsversuch' },
];
const BY = new Map(REASONS.map(r => [r.id, r]));
export const reason = (id: string) => BY.get(id);
export const levelOf = (g: number): Level => (g < 2.5 ? 1 : g < 3.5 ? 0 : -1);
/** Zuerst, was zur Note passt, danach der Rest nach Kriterium geordnet */
export function choices(g: number): [string, Reason[]][] {
  const l = levelOf(g), st = `st${Math.min(6, Math.max(1, Math.round(g)))}`, fit = REASONS.filter(r => (r.level === l && !/^st|^nach|^verw|^taus/.test(r.id)) || r.id === st);
  const rest = new Map<string, Reason[]>(); for (const r of REASONS) if (!fit.includes(r)) rest.set(r.crit, [...(rest.get(r.crit) ?? []), r]);
  return [['Passend zur Note', fit], ...rest];
}
export const isEmpty = (n?: Note) => !n?.r?.length && !n?.t;
export const noteText = (n?: Note) => [...(n?.r ?? []).map(i => reason(i)?.text), n?.t].filter(Boolean).join('. ');

export interface Said { date: string; what: string; grade: string; note: Note }
const FIN: Record<FinalKey, string> = { q1: '1. Quartal', q2: '2. Quartal', q3: '3. Quartal', q4: '4. Quartal', h1: '1. Halbjahr', h2: '2. Halbjahr', y: 'Schuljahr' };
/** Alle Kommentare zu einer Person im Zeitraum, nach Datum, festgelegte Noten am Ende */
export function said(c: Course, y: YearCfg, sid: string, p: Period): Said[] {
  const qs = periodQuarters(p), out: Said[] = [];
  for (const l of lessonsIn(c, y, qs)) { const e = l.e[sid]; if (e?.k && e.g && e.a !== 'x' && !isEmpty(e.k)) out.push({ date: l.date, what: l.topic || 'Stunde', grade: SYM[e.g - 1]!, note: e.k }); }
  for (const x of examsIn(c, y, qs)) { const v = x.r[sid], n = x.n?.[sid]; if (v != null && !isEmpty(n)) out.push({ date: x.date, what: x.title, grade: v === 'x' ? 'gefehlt' : labelOf(v), note: n! }); }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const keys: FinalKey[] = [...qs.map(q => `q${q}` as FinalKey), ...(p[0] === 'q' ? [] : periodHalves(p).map(h => `h${h}` as FinalKey)), ...(p === 'y' ? ['y' as FinalKey] : [])];
  for (const k of keys) { const v = c.finals[sid]?.[k], n = c.finalNotes?.[sid]?.[k]; if (v != null && !isEmpty(n)) out.push({ date: '', what: `Note ${FIN[k]}`, grade: labelOf(v), note: n! }); }
  return out;
}
export interface Cluster { crit: string; n: [number, number, number] }
/** Zählt je Kriterium: gelungen, teilweise, Entwicklungsbedarf */
export function cluster(list: Said[]): Cluster[] {
  const m = new Map<string, Cluster>();
  for (const s of list) for (const id of s.note.r ?? []) { const r = reason(id); if (!r) continue; let c = m.get(r.crit); if (!c) m.set(r.crit, (c = { crit: r.crit, n: [0, 0, 0] })); c.n[1 - r.level]!++; }
  const order = [...CRIT.map(k => k[1]), 'Anforderungen insgesamt', 'Besondere Fälle'];
  return [...m.values()].sort((a, b) => order.indexOf(a.crit) - order.indexOf(b.crit));
}
/** Kriterien, in denen eine Seite überwiegt */
export const strong = (c: Cluster[]) => c.filter(k => k.n[0] > k.n[2]).map(k => `${k.crit} (${k.n[0]})`);
export const mixed = (c: Cluster[]) => c.filter(k => k.n[0] === k.n[2]).map(k => `${k.crit} (${k.n[0] + k.n[1] + k.n[2]})`);
export const weak = (c: Cluster[]) => c.filter(k => k.n[2] > k.n[0]).map(k => `${k.crit} (${k.n[2]})`);
