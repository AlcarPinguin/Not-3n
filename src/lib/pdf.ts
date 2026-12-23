import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Course, Quarter, Settings } from './model';
import { fmtDate, today, yearCfg } from './model';
import { PERIOD, examsIn, fmtFinal, fmtNote, labelOf, periodHalves, periodQuarters, periodResult, quarterResult, stats, yearResult, type Period } from './grades';
import { COVERAGE } from '../fonts/coverage';
import r400 from '../fonts/pdf400';
import b700 from '../fonts/pdf700';

export const F = 'Atkinson';
export type RGB = [number, number, number];
export const INK: RGB = [23, 35, 59], MUTE: RGB = [92, 103, 122], LINE: RGB = [205, 212, 222], YEL: RGB = [255, 240, 190], RED: RGB = [251, 220, 217];
const covered = (c: number) => COVERAGE.some(([a, b]) => c >= a && c <= b);
/** Zeichen, die der PDF-Schrift fehlen, auf den Grundbuchstaben zurückführen (z. B. ễ → e). */
export const safe = (s: string) => [...s.normalize('NFC')].map(ch => {
  if (ch === '\n' || covered(ch.codePointAt(0)!)) return ch;
  const b = ch.normalize('NFD')[0]!;
  return covered(b.codePointAt(0)!) ? b : '?';
}).join('');

export function doc(landscape = false) {
  const d = new jsPDF({ unit: 'mm', format: 'a4', orientation: landscape ? 'landscape' : 'portrait', compress: true });
  d.addFileToVFS('a.ttf', r400); d.addFont('a.ttf', F, 'normal');
  d.addFileToVFS('b.ttf', b700); d.addFont('b.ttf', F, 'bold');
  d.setFont(F, 'normal'); d.setTextColor(...INK);
  return d;
}
export const W = (d: jsPDF) => d.internal.pageSize.getWidth(), H = (d: jsPDF) => d.internal.pageSize.getHeight();
export function head(d: jsPDF, title: string, sub: string, s: Settings) {
  d.setFont(F, 'bold').setFontSize(16).setTextColor(...INK).text(safe(title), 15, 19);
  d.setFont(F, 'normal').setFontSize(10).setTextColor(...MUTE).text(safe(sub), 15, 25);
  d.text(safe([s.school, s.teacher].filter(Boolean).join(', ')), W(d) - 15, 25, { align: 'right' });
}
function footer(d: jsPDF) {
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i).setFont(F, 'normal').setFontSize(8).setTextColor(...MUTE);
    d.text(`Erstellt am ${fmtDate(today())}. Enthält personenbezogene Daten.`, 15, H(d) - 8);
    d.text(`Seite ${i} von ${n}`, W(d) - 15, H(d) - 8, { align: 'right' });
  }
}
export const label = (c: Course) => [c.name, c.subject].filter(Boolean).join(', ');
export interface Col { t: string; w?: number; left?: boolean; bold?: boolean }
export function table(d: jsPDF, y: number, cols: Col[], rows: string[][], tint?: (r: number, c: number) => RGB | null, size = 9.5, pad = 1.7) {
  autoTable(d, {
    startY: y, margin: { left: 15, right: 15, bottom: 16, top: 15 },
    head: [cols.map(c => safe(c.t))], body: rows.map(r => r.map(safe)),
    theme: 'plain', styles: { font: F, fontSize: size, textColor: INK, cellPadding: { top: pad, bottom: pad, left: size < 9 ? 0.8 : 1.5, right: size < 9 ? 0.8 : 1.5 }, lineColor: LINE, valign: 'middle' },
    headStyles: { fontStyle: 'bold', fontSize: Math.min(8.5, size), textColor: MUTE, lineWidth: { bottom: 0.4 }, valign: 'bottom' },
    bodyStyles: { lineWidth: { bottom: 0.15 } }, rowPageBreak: 'avoid',
    columnStyles: Object.fromEntries(cols.map((c, i) => [i, { cellWidth: c.w ?? 'auto', fontStyle: c.bold ? 'bold' : 'normal' }])),
    didParseCell: h => {
      if (!cols[h.column.index]!.left) h.cell.styles.halign = 'center';
      const t = h.section === 'body' && tint?.(h.row.index, h.column.index);
      if (t) h.cell.styles.fillColor = t;
    },
  });
  return (d as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}
export const out = (d: jsPDF) => { footer(d); return d.output('blob'); };
export const absTxt = (a: number, ex: number) => (a ? `${a} (${ex})` : '0');

export function quarterPdf(c: Course, s: Settings, q: Quarter): Blob {
  const y = yearCfg(s, c.year), ex = examsIn(c, y, [q]), wide = ex.length > 2, d = doc(wide);
  head(d, `${q}. Quartal ${c.year}`, label(c), s);
  const rows = c.students.map(st => {
    const r = quarterResult(c, y, st.id, q), t = stats(c, y, st.id, [q]);
    return [st.first ? `${st.last}, ${st.first}` : st.last, fmtNote(r.oral), ...ex.map(x => { const v = x.r[st.id]; return v === 'x' ? 'gef.' : v == null ? '' : labelOf(v); }),
      fmtNote(r.written), fmtNote(r.calc), fmtFinal(r.set), absTxt(t.absent, t.excused), String(t.late), String(t.material)];
  });
  const cols: Col[] = [{ t: 'Name', left: true }, { t: 'Ø Stunden', w: 17 }, ...ex.map(x => ({ t: `${x.title}\n${fmtDate(x.date)}`, w: 24 })),
    { t: 'Ø Arbeiten', w: 17 }, { t: 'berechnet', w: 18 }, { t: 'Note', w: 13, bold: true }, { t: 'gefehlt (entsch.)', w: 18 }, { t: 'verspätet', w: 17 }, { t: 'Material fehlte', w: 17 }];
  const o = ex.length;
  const end = table(d, 31, cols, rows, (r, i) => { const v = parseInt(rows[r]![i]!); if (!v) return null; return i === 5 + o ? RED : i === 6 + o ? YEL : null; });
  note(d, end, c);
  return out(d);
}
function note(d: jsPDF, y: number, c: Course) {
  const t = `Gewichtung: ${c.weightOral} % Stundennoten, ${100 - c.weightOral} % Arbeiten. Stundennoten: ++ = 1, + = 2, o = 3, − = 4, −− = 5. Fehlzeiten und Material fließen nicht in die Note ein.`;
  d.setFont(F, 'normal').setFontSize(8.5).setTextColor(...MUTE);
  const l = d.splitTextToSize(safe(t), W(d) - 30) as string[];
  if (y + 8 + l.length * 4 > H(d) - 14) { d.addPage(); y = 12; }
  d.text(l, 15, y + 7);
}
/** Statistik für Halbjahr oder Schuljahr, eine Zeile je Person */
export function listPdf(c: Course, s: Settings, p: 'h1' | 'h2' | 'y'): Blob {
  const y = yearCfg(s, c.year), yr = p === 'y', qs = periodQuarters(p), sub: Period[] = yr ? ['h1', 'h2'] : qs.map(q => `q${q}` as Period), h = periodHalves(p)[0]!, d = doc(true), safety = c.safetyOn && !yr;
  head(d, yr ? `Schuljahr ${c.year}` : `${PERIOD[p]} ${c.year}`, label(c), s);
  const cols: Col[] = [{ t: 'Name', left: true, w: yr ? undefined : 48 }, ...sub.map(k => ({ t: PERIOD[k], w: 18 })), { t: 'berechnet', w: 18 }, { t: 'Note', w: 13, bold: true },
    ...(p === 'h2' ? [{ t: 'Schuljahr berechnet', w: 18 }, { t: 'Schuljahr Note', w: 18, bold: true }] : []),
    { t: 'gefehlt (entsch.)', w: 18 }, { t: 'verspätet', w: 17 }, { t: 'Material fehlte', w: 17 }, ...(safety ? [{ t: 'Sicherheits-\nbelehrung', w: 21 }] : []), ...(yr ? [] : [{ t: 'Bemerkung', left: true }])];
  const fi = cols.findIndex(x => x.t.startsWith('gefehlt'));
  const rows = c.students.map(st => {
    const r = periodResult(c, y, st.id, p), z = yearResult(c, y, st.id), t = stats(c, y, st.id, qs), sd = c.safety[st.id]?.[h];
    return [st.first ? `${st.last}, ${st.first}` : st.last, ...sub.map(k => fmtNote(periodResult(c, y, st.id, k).eff)), fmtNote(r.calc), fmtFinal(r.set),
      ...(p === 'h2' ? [fmtNote(z.calc), fmtFinal(z.set)] : []), absTxt(t.absent, t.excused), String(t.late), String(t.material), ...(safety ? [sd ? fmtDate(sd) : 'fehlt'] : []), ...(yr ? [] : [c.comments[st.id]?.[h] ?? ''])];
  });
  const end = table(d, 31, cols, rows, (r, i) => {
    const v = rows[r]![i]!;
    if (i === fi) return parseInt(v) ? RED : null;
    if (i === fi + 1) return parseInt(v) ? YEL : null;
    return safety && i === fi + 3 && v === 'fehlt' ? RED : null;
  });
  note(d, end, c);
  return out(d);
}
/** Rückmeldebogen, je Schülerin oder Schüler eine Seite. */
export function feedbackPdf(c: Course, s: Settings, p: Period, ids: string[]): Blob {
  const y = yearCfg(s, c.year), qs = periodQuarters(p), h = periodHalves(p).at(-1)!, d = doc();
  c.students.filter(st => ids.includes(st.id)).forEach((st, i) => {
    if (i) d.addPage();
    const r = periodResult(c, y, st.id, p), t = stats(c, y, st.id, qs), w = W(d);
    head(d, 'Rückmeldebogen', `${PERIOD[p]} ${c.year}`, s);
    d.setDrawColor(...LINE).setLineWidth(0.3).line(15, 30, w - 15, 30);
    d.setFont(F, 'bold').setFontSize(15).setTextColor(...INK).text(safe([st.first, st.last].filter(Boolean).join(' ')), 15, 40);
    d.setFont(F, 'normal').setFontSize(11).setTextColor(...MUTE).text(safe(label(c)), 15, 46);
    const shown = r.set;
    d.setFontSize(10).text(shown != null ? `Note im ${p === 'y' ? 'Schuljahr' : p[0] === 'h' ? 'Halbjahr' : 'Quartal'}` : 'Rechnerischer Stand', w - 15, 36, { align: 'right' });
    d.setFont(F, 'bold').setFontSize(24).setTextColor(...INK).text(shown != null ? fmtFinal(shown) : fmtNote(r.calc) || 'offen', w - 15, 46, { align: 'right' });
    let Y = 58;
    const h2 = (x: string) => { d.setFont(F, 'bold').setFontSize(11.5).setTextColor(...INK).text(x, 15, Y); Y += 2; };
    h2('Leistungen');
    const rows = qs.map(q => { const x = quarterResult(c, y, st.id, q); return [`${q}. Quartal`, fmtNote(x.oral), fmtNote(x.written), x.set != null ? fmtFinal(x.set) : fmtNote(x.calc)]; });
    if (p === 'h2' || p === 'y') { const x = yearResult(c, y, st.id); rows.push(['Schuljahr', '', '', x.set != null ? fmtFinal(x.set) : fmtNote(x.calc)]); }
    Y = table(d, Y, [{ t: 'Zeitraum', left: true }, { t: 'Ø Stundennoten', w: 34 }, { t: 'Ø Arbeiten', w: 34 }, { t: 'Gesamt', w: 34, bold: true }], rows) + 9;
    const ex = examsIn(c, y, qs).filter(x => x.r[st.id] != null).sort((a, b) => (a.date < b.date ? -1 : 1));
    if (ex.length) {
      h2('Klausuren, Klassenarbeiten und Tests');
      Y = table(d, Y, [{ t: 'Datum', left: true, w: 28 }, { t: 'Art', left: true, w: 36 }, { t: 'Titel', left: true }, { t: 'Note', w: 34, bold: true }],
        ex.map(x => [fmtDate(x.date), x.kind, x.title, x.r[st.id] === 'x' ? 'gefehlt' : labelOf(x.r[st.id] as number)])) + 9;
    }
    h2('Anwesenheit und Material');
    Y = table(d, Y, [{ t: 'Stunden', w: 30 }, { t: 'pünktlich', w: 30 }, { t: 'verspätet', w: 30 }, { t: 'gefehlt (entsch.)', w: 30 }, { t: 'Material fehlte', w: 30 }, ...(c.safetyOn ? [{ t: 'Sicherheits-\nbelehrung', w: 30 }] : [])],
      [[String(t.recorded), String(t.present), String(t.late), absTxt(t.absent, t.excused), String(t.material), ...(c.safetyOn ? [c.safety[st.id]?.[h] ? fmtDate(c.safety[st.id]![h]!) : 'fehlt'] : [])]]) + 9;
    const need = (mm: number) => { if (Y + mm > H(d) - 16) { d.addPage(); Y = 20; } };
    const com = c.comments[st.id]?.[h]?.trim();
    d.setFont(F, 'normal').setFontSize(10.5);
    const cl = com ? (d.splitTextToSize(safe(com), w - 30) as string[]) : [];
    need(com ? Math.min(cl.length * 5 + 8, 60) : 36);
    h2('Bemerkung'); Y += 5;
    d.setFont(F, 'normal').setFontSize(10.5).setTextColor(...INK);
    if (com) for (const l of cl) { need(5); d.text(l, 15, Y); Y += 5; }
    else { d.setDrawColor(...LINE); for (let k = 0; k < 3; k++) { d.line(15, Y + 4, w - 15, Y + 4); Y += 9; } }
    need(34);
    const sy = Math.max(Y + 18, H(d) - 40);
    d.setDrawColor(...MUTE).setLineWidth(0.25).setFontSize(9).setTextColor(...MUTE);
    ([['Datum', 15, 45], ['Lehrkraft', 52, 118], ['Erziehungsberechtigte / Schüler*in', 125, w - 15]] as [string, number, number][]).forEach(([l, a, b]) => { d.line(a, sy, b, sy); d.text(l, a, sy + 4.5); });
  });
  return out(d);
}
