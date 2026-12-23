import type { Course, Quarter, YearCfg } from './model';
import { fmtDate, fullName, halfOf, quarterOf } from './model';
import { cluster, noteText, said } from './reasons';
import { PERIOD, SYM, examsIn, fmtFinal, fmtNote, labelOf, lessonsIn, periodHalves, periodQuarters, periodResult, quarterResult, stats, symCounts, yearResult, type Period } from './grades';

export function decode(buf: ArrayBuffer): string {
  const u = new Uint8Array(buf);
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u).replace(/^\uFEFF/, ''); }
  catch { return new TextDecoder('windows-1252').decode(u); } // ältere Excel-Exporte
}
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '');
  // Trennzeichen: das häufigste außerhalb von Anführungszeichen in der ersten nicht leeren Zeile
  const line = (text.split(/\r?\n|\r/).find(l => l.trim()) ?? '').replace(/"[^"]*"/g, '');
  const cnt = (d: string) => line.split(d).length - 1;
  const d = [';', '\t', ','].reduce((a, b) => (cnt(b) > cnt(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], f = '', q = false;
  const endRow = () => { row.push(f.trim()); f = ''; if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"' && !f.trim()) { q = true; f = ''; }
    else if (ch === d) { row.push(f.trim()); f = ''; }
    else if (ch === '\n' || ch === '\r') endRow();
    else f += ch;
  }
  endRow();
  return rows;
}
export interface Mapping { header: boolean; last: number; first: number; /** Name steht in einer Spalte */ single: false | 'last-first' | 'first-last' }

export function guessMapping(rows: string[][]): Mapping {
  const h = (rows[0] ?? []).map(x => x.toLowerCase().replace(/[^a-zäöüß]/g, ''));
  const find = (re: RegExp) => h.findIndex(x => re.test(x));
  const first = find(/^(vorname|vornamen|rufname|firstname|givenname)/);
  const last = find(/^(nachname|familienname|zuname|lastname|surname)/);
  const name = find(/^(name|namevorname|vornamename|vornamenachname|nachnamevorname|schüler|schülerin|schülerinnen|schülername)/);
  if (first >= 0 && (last >= 0 || (name >= 0 && name !== first))) return { header: true, last: last >= 0 ? last : name, first, single: false };
  const header = last >= 0 || name >= 0 || first >= 0;
  const body = header ? rows.slice(1) : rows;
  const cols = Math.max(0, ...body.map(r => r.length));
  // laufende Nummern und leere Spalten überspringen
  const texty = Array.from({ length: cols }, (_, i) => i).filter(i => body.filter(r => /\p{L}{2,}/u.test(r[i] ?? '')).length > body.length / 2);
  const c = header ? Math.max(last, name, first) : texty[0] ?? 0;
  const comma = body.filter(r => (r[c] ?? '').includes(',')).length > body.length / 2;
  if (comma) return { header, last: c, first: -1, single: 'last-first' };
  if (header || texty.length < 2) return { header, last: c, first: -1, single: 'first-last' };
  return { header, last: texty[0]!, first: texty[1]!, single: false };
}
export function applyMapping(rows: string[][], m: Mapping) {
  return (m.header ? rows.slice(1) : rows).map(r => {
    const a = (r[m.last] ?? '').trim();
    if (!m.single) return { last: a, first: (r[m.first] ?? '').trim() };
    if (m.single === 'last-first') { const [l, ...f] = a.split(','); return { last: l!.trim(), first: f.join(',').trim() }; }
    const p = a.split(/\s+/);
    // Namenszusätze gehören zum Nachnamen
    let i = p.findIndex((w, k) => k > 0 && /^(von|van|de|der|den|zu|zum|zur|el|al|da|dos|di|ten|ter)$/i.test(w));
    if (i < 0) i = p.length - 1;
    return { last: p.slice(i).join(' '), first: p.slice(0, i).join(' ') };
  }).filter(x => x.last);
}

type Cell = string | number | null | undefined;
/** Semikolon, UTF-8 mit BOM, damit Excel und Numbers Umlaute richtig lesen. Formeln werden entschärft. */
export function toCsv(rows: Cell[][]): string {
  const cell = (v: Cell) => {
    let s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v;
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
const nn = (s: string) => s.replace(/−/g, '-');
const STAT_HEAD = ['Stunden erfasst', 'pünktlich', 'verspätet', 'gefehlt', 'davon entschuldigt', 'Material fehlte', 'Stundennoten'];
const statCells = (c: Course, y: YearCfg, sid: string, qs: Quarter[]) => {
  const s = stats(c, y, sid, qs);
  return [s.recorded, s.present, s.late, s.absent, s.excused, s.material, s.graded];
};
export function quarterCsv(c: Course, y: YearCfg, q: Quarter) {
  const ex = examsIn(c, y, [q]);
  return toCsv([
    ['Nachname', 'Vorname', 'Ø Stunden', 'Ø Arbeiten', 'berechnet', 'festgelegt', ...STAT_HEAD, ...ex.map(x => `${x.title} (${fmtDate(x.date)})`)],
    ...c.students.map(s => {
      const r = quarterResult(c, y, s.id, q);
      return [s.last, s.first, fmtNote(r.oral), fmtNote(r.written), fmtNote(r.calc), nn(fmtFinal(r.set)), ...statCells(c, y, s.id, [q]),
        ...ex.map(x => { const v = x.r[s.id]; return v === 'x' ? 'gefehlt' : v == null ? '' : nn(labelOf(v)); })];
    }),
  ]);
}
export function listCsvFor(c: Course, y: YearCfg, p: Period) {
  if (p[0] === 'q') return quarterCsv(c, y, Number(p[1]) as Quarter);
  const yr = p === 'y', qs = periodQuarters(p), sub: Period[] = yr ? ['h1', 'h2'] : qs.map(q => `q${q}` as Period), hs = periodHalves(p);
  return toCsv([
    ['Nachname', 'Vorname', ...sub.map(k => PERIOD[k]), 'berechnet', 'festgelegt', ...(p === 'h2' ? ['Schuljahr berechnet', 'Schuljahr festgelegt'] : []), ...STAT_HEAD,
      ...(c.safetyOn ? hs.map(h => `Sicherheitsbelehrung ${h}. Halbjahr`) : []), ...hs.map(h => `Bemerkung ${h}. Halbjahr`)],
    ...c.students.map(s => {
      const r = periodResult(c, y, s.id, p), z = yearResult(c, y, s.id);
      return [s.last, s.first, ...sub.map(k => fmtNote(periodResult(c, y, s.id, k).eff)), fmtNote(r.calc), nn(fmtFinal(r.set)), ...(p === 'h2' ? [fmtNote(z.calc), nn(fmtFinal(z.set))] : []), ...statCells(c, y, s.id, qs),
        ...(c.safetyOn ? hs.map(h => { const d = c.safety[s.id]?.[h]; return d ? fmtDate(d) : 'fehlt'; }) : []), ...hs.map(h => c.comments[s.id]?.[h] ?? '')];
    }),
  ]);
}
/** Zuordnung Name – Kürzel, gehört getrennt von den Ausgaben aufbewahrt. */
export const listCsv = (c: Course) => toCsv([['Nachname', 'Vorname', 'Kürzel'], ...c.students.map(s => [s.last, s.first, s.code])]);
/** Alle Einzelstunden, eine Zeile je Schüler und Stunde. */
export function lessonsCsv(c: Course, y: YearCfg, qs: Quarter[] = [1, 2, 3, 4], ids?: string[]) {
  const A = { p: 'anwesend', l: 'verspätet', x: 'abwesend' };
  return toCsv([
    ['Datum', 'Halbjahr', 'Quartal', 'Thema', 'Name', 'Anwesenheit', 'entschuldigt', 'Material', 'Note (1 = ++ bis 5 = --)', 'Kommentar'],
    ...lessonsIn(c, y, qs).flatMap(l => c.students.filter(s => l.e[s.id] && (!ids || ids.includes(s.id))).map(s => {
      const e = l.e[s.id]!, q = quarterOf(l.date, y);
      return [fmtDate(l.date), halfOf(q), q, l.topic, fullName(s), A[e.a], e.a === 'x' ? (e.ex ? 'ja' : 'nein') : '', e.a === 'x' ? '' : e.mm ? 'fehlt' : 'vorhanden', e.a === 'x' ? '' : e.g, e.a === 'x' || !e.g ? '' : noteText(e.k)];
    })),
  ]);
}
/** Ausführliche Auswertung: je Schüler eine Zeile mit Notenverteilung, Quoten und allen Arbeiten. */
export function detailCsv(c: Course, y: YearCfg, p: Period, ids?: string[]) {
  const qs = periodQuarters(p), ex = examsIn(c, y, qs), pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return toCsv([
    ['Nachname', 'Vorname', ...qs.map(q => `${q}. Quartal`), 'Ø Stunden', 'Ø Arbeiten', 'berechnet', 'festgelegt', ...SYM.map(s => `Anzahl ${nn(s)}`), ...STAT_HEAD, 'Anwesenheit in %', 'Material dabei in %', ...ex.map(x => `${x.title} (${fmtDate(x.date)})`), 'Begründungen (gelungen/teilweise/Entwicklungsbedarf)', 'Kommentare'],
    ...c.students.filter(s => !ids || ids.includes(s.id)).map(s => {
      const sd = said(c, y, s.id, p), r = periodResult(c, y, s.id, p), t = stats(c, y, s.id, qs), here = t.recorded - t.absent;
      return [s.last, s.first, ...qs.map(q => fmtNote(quarterResult(c, y, s.id, q).eff)), fmtNote(r.oral), fmtNote(r.written), fmtNote(r.calc), nn(fmtFinal(r.set)), ...symCounts(c, y, s.id, qs), ...statCells(c, y, s.id, qs),
        pct(here, t.recorded), pct(here - t.material, here), ...ex.map(x => { const v = x.r[s.id]; return v === 'x' ? 'gefehlt' : v == null ? '' : nn(labelOf(v)); }),
        cluster(sd).map(k => `${k.crit} ${k.n.join('/')}`).join(', '), sd.map(x => `${x.date ? fmtDate(x.date) : x.what}: ${noteText(x.note)}`).join(' | ')];
    }),
  ]);
}
