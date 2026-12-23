// Detailberichte für Lehrkräfte und Beratungsbogen für Schülerinnen und Schüler
import type { jsPDF } from 'jspdf';
import type { Course, Settings, Student } from './model';
import { fmtDate, fmtShort, fullName, quarterOf, yearCfg } from './model';
import { PERIOD, SYM, composition, examMean, examsIn, fmtFinal, fmtNote, labelOf, lessonsIn, num, periodHalves, periodQuarters, periodResult, quarterResult, stats, suggest, symCounts, type Period } from './grades';
import { cluster, mixed, noteText, said, strong, weak, type Said } from './reasons';
import { F, H, INK, LINE, MUTE, RED, W, YEL, absTxt, doc, head, label, out, safe, table, type Col, type RGB } from './pdf';

const GREEN: RGB = [223, 242, 230], BLUE: RGB = [36, 70, 168], BLUEW: RGB = [205, 214, 243], GREY: RGB = [228, 233, 240];
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '–');
const avg = (l: (number | null)[]) => { const v = l.filter((n): n is number => n != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const bucket = (n: number) => Math.min(6, Math.max(1, Math.round(n + 1e-9)));
function h2(d: jsPDF, t: string, y: number, need = 30): number {
  if (y + need > H(d) - 16) { d.addPage(); y = 18; }
  d.setFont(F, 'bold').setFontSize(11.5).setTextColor(...INK).text(safe(t), 15, y);
  return y + 2;
}
function facts(d: jsPDF, y: number, list: [string, string][]) {
  const w = (W(d) - 30) / list.length;
  list.forEach(([k, v], i) => {
    d.setFont(F, 'normal').setFontSize(8.5).setTextColor(...MUTE).text(safe(k), 15 + i * w, y);
    d.setFont(F, 'bold').setFontSize(14).setTextColor(...INK).text(safe(v), 15 + i * w, y + 6.5);
  });
  return y + 15;
}
/** Säulen mit Anzahl darüber und Beschriftung darunter */
function columns(d: jsPDF, x: number, y: number, w: number, labels: string[], n: number[]) {
  const max = Math.max(1, ...n), s = w / n.length;
  n.forEach((v, i) => {
    const h = (v / max) * 17, cx = x + i * s + s / 2;
    d.setFillColor(...(v ? BLUE : GREY)).rect(cx - s * 0.32, y + 21 - Math.max(h, 0.4), s * 0.64, Math.max(h, 0.4), 'F');
    d.setFont(F, 'bold').setFontSize(8.5).setTextColor(...INK).text(String(v), cx, y + 19.5 - h, { align: 'center' });
    d.setFont(F, 'normal').setTextColor(...MUTE).text(labels[i]!, cx, y + 25, { align: 'center' });
  });
}

const NUMS = [{ t: 'gelungen', w: 28 }, { t: 'teilweise', w: 28 }, { t: 'Entwicklungsbedarf', w: 36 }];
/** Begründungen nach Kriterium gebündelt. Farbig ist nur, was vorkommt. */
function reasonTable(d: jsPDF, y: number, list: Said[]) {
  const k = cluster(list); if (!k.length) return y;
  return table(d, y, [{ t: 'Kriterium', left: true }, ...NUMS], k.map(r => [r.crit, ...r.n.map(n => (n ? String(n) : ''))]), (a, b) => (b && k[a]!.n[b - 1] ? [GREEN, YEL, RED][b - 1]! : null), 9.5, 1.5) + 6;
}

/** Ganzer Kurs: Kennzahlen, Verteilung, Tabelle je Schüler, Matrix aller Stunden, Stundenprotokoll, Arbeiten */
export function coursePdf(c: Course, s: Settings, p: Period): Blob {
  const y = yearCfg(s, c.year), qs = periodQuarters(p), d = doc(true), ls = lessonsIn(c, y, qs), ex = examsIn(c, y, qs);
  const R = c.students.map(st => ({ st, r: periodResult(c, y, st.id, p), t: stats(c, y, st.id, qs), n: symCounts(c, y, st.id, qs) }));
  const sum = (f: (x: (typeof R)[number]) => number) => R.reduce((a, x) => a + f(x), 0), rec = sum(x => x.t.recorded), abs = sum(x => x.t.absent), here = rec - abs;
  head(d, `Detailbericht ${PERIOD[p]} ${c.year}`, label(c), s);
  let Y = facts(d, 36, [['Schülerinnen und Schüler', String(c.students.length)], ['Stunden', String(ls.length)], ['Arbeiten', String(ex.length)], ['Kursdurchschnitt', fmtNote(avg(R.map(x => x.r.eff))) || '–'],
    ['Anwesenheit', pct(here, rec)], ['davon verspätet', pct(sum(x => x.t.late), here)], ['Material dabei', pct(here - sum(x => x.t.material), here)]]);
  const half = (W(d) - 40) / 2, eff = R.map(x => x.r.eff).filter((n): n is number => n != null);
  h2(d, 'Gesamtnoten, gerundet', Y); d.setFont(F, 'bold').setFontSize(11.5).setTextColor(...INK).text('Alle Stundennoten', 25 + half, Y);
  columns(d, 15, Y + 3, half, ['1', '2', '3', '4', '5', '6'], [1, 2, 3, 4, 5, 6].map(k => eff.filter(n => bucket(n) === k).length));
  columns(d, 25 + half, Y + 3, half, SYM, SYM.map((_, i) => sum(x => x.n[i]!)));
  Y = h2(d, 'Auswertung je Person', Y + 38);
  const rows = R.map(({ st, r, t, n }) => [fullName(st), ...qs.map(q => fmtNote(quarterResult(c, y, st.id, q).eff)), fmtNote(r.oral), ...n.map(k => (k ? String(k) : '')), fmtNote(r.written), fmtNote(r.calc), fmtFinal(r.set),
    pct(t.recorded - t.absent, t.recorded), absTxt(t.absent, t.excused), String(t.late), String(t.material)]);
  const cols: Col[] = [{ t: 'Name', left: true }, ...qs.map(q => ({ t: `Q${q}`, w: 12 })), { t: 'Ø Stunden', w: 16 }, ...SYM.map(t => ({ t, w: 8 })), { t: 'Ø Arbeiten', w: 17 }, { t: 'berechnet', w: 17 }, { t: 'Note', w: 12, bold: true }, { t: 'anwesend', w: 17 }, { t: 'gefehlt (entsch.)', w: 17 }, { t: 'verspätet', w: 17 }, { t: 'Material fehlte', w: 16 }];
  const fi = cols.length - 3;
  Y = table(d, Y, cols, rows, (a, b) => (b === fi && parseInt(rows[a]![b]!) ? RED : b === fi + 1 && parseInt(rows[a]![b]!) ? YEL : null), 9, 1.3) + 10;

  const S = c.students.map(st => ({ st, l: said(c, y, st.id, p) })).filter(x => x.l.length);
  if (S.length) {
    Y = reasonTable(d, h2(d, 'Begründungen der Noten nach Kriterium', Y, 45), S.flatMap(x => x.l));
    Y = h2(d, 'Begründungen je Person', Y + 3, 35);
    Y = table(d, Y, [{ t: 'Name', left: true, w: 48 }, { t: 'Überwiegend gelungen', left: true, w: 52 }, { t: 'Teilweise', left: true, w: 52 }, { t: 'Entwicklungsbedarf', left: true, w: 52 }, { t: 'Eigene Kommentare', left: true }],
      S.map(({ st, l }) => { const k = cluster(l); return [fullName(st), strong(k).join(', '), mixed(k).join(', '), weak(k).join(', '), l.filter(x => x.note.t).map(x => `${x.date ? fmtShort(x.date) : x.what} ${x.note.t}`).join('\n')]; }), (a, b) => { const k = cluster(S[a]!.l); return b === 1 && strong(k).length ? GREEN : b === 2 && mixed(k).length ? YEL : b === 3 && weak(k).length ? RED : null; }, 9, 1.4) + 10;
  }
  // Matrix in Blöcken, die auf die Seitenbreite passen
  const N = 22;
  for (let i = 0; i < ls.length; i += N) {
    const part = ls.slice(i, i + N);
    d.addPage(); Y = h2(d, `Einzelne Stunden${ls.length > N ? `, ${i / N + 1}. Teil` : ''}`, 18);
    const cell = c.students.map(st => part.map(l => l.e[st.id]));
    const m = c.students.map((st, k) => [fullName(st), ...cell[k]!.map(e => (!e ? '' : e.a === 'x' ? (e.ex ? 'e' : 'f') : `${e.g ? SYM[e.g - 1] : ''}${e.mm ? ' M' : ''}`.trim()))]);
    Y = table(d, Y, [{ t: 'Name', left: true, w: 46 }, ...part.map(l => ({ t: fmtShort(l.date), w: 10 }))], m, (a, b) => { const e = b ? cell[a]![b - 1] : null; return !e ? null : e.a === 'x' ? RED : e.a === 'l' ? YEL : GREEN; }, 8, 1.2);
    d.setFont(F, 'normal').setFontSize(8).setTextColor(...MUTE).text('Grün anwesend, gelb verspätet, rot abwesend (e entschuldigt, f unentschuldigt), M Material fehlte.', 15, Y + 5); Y += 14;
  }
  if (ls.length) {
    Y = h2(d, 'Stundenprotokoll', Y, 40);
    Y = table(d, Y, [{ t: 'Datum', left: true, w: 24 }, { t: 'Quartal', w: 16 }, { t: 'Thema', left: true }, { t: 'anwesend', w: 20 }, { t: 'verspätet', w: 20 }, { t: 'gefehlt', w: 18 }, { t: 'ohne Material', w: 24 }, { t: 'Noten', w: 16 }, { t: 'Ø', w: 16 }], ls.map(l => {
      const e = c.students.map(x => l.e[x.id]).filter(x => !!x), g = e.filter(x => x.a !== 'x' && x.g).map(x => x.g!);
      return [fmtDate(l.date), String(quarterOf(l.date, y)), l.topic, String(e.filter(x => x.a === 'p').length), String(e.filter(x => x.a === 'l').length), String(e.filter(x => x.a === 'x').length), String(e.filter(x => x.a !== 'x' && x.mm).length), String(g.length), fmtNote(avg(g))];
    }), undefined, 9, 1.3) + 10;
  }
  if (ex.length) {
    Y = h2(d, 'Klausuren, Klassenarbeiten und Tests', Y, 40);
    Y = table(d, Y, [{ t: 'Datum', left: true, w: 24 }, { t: 'Titel', left: true }, { t: 'Art', left: true, w: 32 }, { t: 'Gewicht', w: 16 }, { t: 'Ø', w: 14, bold: true }, ...[1, 2, 3, 4, 5, 6].map(n => ({ t: String(n), w: 10 })), { t: 'gefehlt', w: 18 }, { t: 'offen', w: 16 }], ex.map(x => {
      const v = c.students.map(st => x.r[st.id]), g = v.filter((n): n is number => typeof n === 'number');
      return [fmtDate(x.date), x.title, x.kind, String(x.weight).replace('.', ','), fmtNote(examMean(x).mean), ...[1, 2, 3, 4, 5, 6].map(n => String(g.filter(k => bucket(k) === n).length)), String(v.filter(n => n === 'x').length), String(v.filter(n => n == null).length)];
    }), undefined, 9, 1.3) + 8;
    for (let i = 0; i < ex.length; i += 8) {
      const part = ex.slice(i, i + 8);
      Y = h2(d, 'Einzelergebnisse', Y, 40);
      Y = table(d, Y, [{ t: 'Name', left: true, w: 50 }, ...part.map(x => ({ t: `${x.title}\n${fmtDate(x.date)}`, w: 26 }))], c.students.map(st => [fullName(st), ...part.map(x => { const v = x.r[st.id]; return v === 'x' ? 'gefehlt' : v == null ? '' : labelOf(v); })]), undefined, 9, 1.2) + 8;
    }
  }
  return out(d);
}

/** Verlauf: Stundennoten als Punkte, Arbeiten als Quadrate, 1 oben */
function trend(d: jsPDF, c: Course, st: Student, ls: Course['lessons'], ex: Course['exams'], y: number) {
  const pts = [...ls.filter(l => l.e[st.id]?.g && l.e[st.id]!.a !== 'x').map(l => ({ d: l.date, v: l.e[st.id]!.g!, w: false })), ...ex.filter(x => typeof x.r[st.id] === 'number').map(x => ({ d: x.date, v: x.r[st.id] as number, w: true }))].sort((a, b) => (a.d < b.d ? -1 : 1));
  if (pts.length < 2) return y;
  y = h2(d, 'Verlauf', y, 58) + 4;
  const x0 = 23, w = W(d) - 38, h = 34, t = (s: string) => Date.parse(s), a = t(pts[0]!.d), b = t(pts[pts.length - 1]!.d), X = (s: string) => x0 + 3 + ((t(s) - a) / (b - a || 1)) * (w - 6), V = (v: number) => y + ((Math.max(1, v) - 1) / 5) * h;
  d.setFont(F, 'normal').setFontSize(8).setTextColor(...MUTE).setDrawColor(...LINE).setLineWidth(0.15);
  for (let n = 1; n <= 6; n++) { d.line(x0, V(n), x0 + w, V(n)); d.text(String(n), x0 - 3, V(n) + 1, { align: 'right' }); }
  d.text(fmtDate(pts[0]!.d), x0, y + h + 5); d.text(fmtDate(pts[pts.length - 1]!.d), x0 + w, y + h + 5, { align: 'right' });
  for (const q of pts) { if (q.w) d.setFillColor(...INK).rect(X(q.d) - 1.5, V(q.v) - 1.5, 3, 3, 'F'); else d.setFillColor(...BLUE).circle(X(q.d), V(q.v), 1.2, 'F'); }
  const m = x0 + w / 2 - 22; d.setFillColor(...BLUE).circle(m, y + h + 4, 1.2, 'F'); d.text('Stundennote', m + 3, y + h + 5); d.setFillColor(...INK).rect(m + 23.5, y + h + 2.5, 3, 3, 'F'); d.text('Arbeit', m + 28.5, y + h + 5);
  return y + h + 15;
}
/** Einzelne Personen mit jeder Stunde und jeder Arbeit */
export function studentPdf(c: Course, s: Settings, p: Period, ids: string[]): Blob {
  const y = yearCfg(s, c.year), qs = periodQuarters(p), d = doc(), ls = lessonsIn(c, y, qs), ex = examsIn(c, y, qs);
  c.students.filter(x => ids.includes(x.id)).forEach((st, i) => {
    if (i) d.addPage();
    const r = periodResult(c, y, st.id, p), t = stats(c, y, st.id, qs), n = symCounts(c, y, st.id, qs), here = t.recorded - t.absent;
    head(d, fullName(st), `Detailbericht ${PERIOD[p]} ${c.year}, ${label(c)}`, s);
    let Y = facts(d, 36, [['berechnet', fmtNote(r.calc) || '–'], ['festgelegt', fmtFinal(r.set) || '–'], ['Ø Stunden', fmtNote(r.oral) || '–'], ['Ø Arbeiten', fmtNote(r.written) || '–'], ['anwesend', pct(here, t.recorded)], ['Material dabei', pct(here - t.material, here)]]) + 2;
    Y = h2(d, 'Quartale', Y);
    Y = table(d, Y, [{ t: 'Quartal', left: true }, { t: 'Ø Stunden', w: 21 }, { t: 'Ø Arbeiten', w: 21 }, { t: 'berechnet', w: 21 }, { t: 'festgelegt', w: 21, bold: true }, { t: 'gefehlt (entsch.)', w: 21 }, { t: 'verspätet', w: 19 }, { t: 'Material fehlte', w: 21 }],
      qs.map(q => { const k = quarterResult(c, y, st.id, q), u = stats(c, y, st.id, [q]); return [`${q}. Quartal`, fmtNote(k.oral), fmtNote(k.written), fmtNote(k.calc), fmtFinal(k.set), absTxt(u.absent, u.excused), String(u.late), String(u.material)]; })) + 9;
    Y = trend(d, c, st, ls, ex, Y);
    Y = h2(d, 'Verteilung der Stundennoten', Y, 40); columns(d, 15, Y + 1, 100, SYM, n);
    if (c.safetyOn) { d.setFont(F, 'normal').setFontSize(9).setTextColor(...MUTE).text('Sicherheitsbelehrung', 130, Y + 8); d.setTextColor(...INK); periodHalves(p).forEach((h, k) => { const v = c.safety[st.id]?.[h]; d.text(`${h}. Halbjahr: ${v ? fmtDate(v) : 'fehlt'}`, 130, Y + 13.5 + k * 5); }); }
    Y += 36;
    const sd = said(c, y, st.id, p);
    if (sd.length) {
      Y = reasonTable(d, h2(d, 'Begründungen der Noten', Y, 45), sd);
      Y = table(d, Y, [{ t: 'Datum', left: true, w: 24 }, { t: 'Anlass', left: true, w: 46 }, { t: 'Note', w: 16, bold: true }, { t: 'Begründung und Kommentar', left: true }], sd.map(x => [x.date && fmtDate(x.date), x.what, x.grade, noteText(x.note)]), undefined, 9, 1.3) + 9;
    }
    const mine = ex.filter(x => x.r[st.id] != null);
    if (mine.length) {
      Y = h2(d, 'Klausuren, Klassenarbeiten und Tests', Y);
      Y = table(d, Y, [{ t: 'Datum', left: true, w: 24 }, { t: 'Titel', left: true }, { t: 'Art', left: true, w: 32 }, { t: 'Gewicht', w: 18 }, { t: 'Note', w: 20, bold: true }, { t: 'Ø Kurs', w: 20 }, { t: 'Abweichung', w: 22 }], mine.map(x => {
        const v = x.r[st.id]!, m = examMean(x).mean, k = typeof v === 'number' && m != null ? v - m : null;
        return [fmtDate(x.date), x.title, x.kind, String(x.weight).replace('.', ','), v === 'x' ? 'gefehlt' : labelOf(v), fmtNote(m), k == null ? '' : `${k > 0.005 ? '+' : k < -0.005 ? '−' : ''}${num(Math.abs(k))}`];
      })) + 9;
    }
    const own = ls.filter(l => l.e[st.id]);
    if (own.length) {
      Y = h2(d, 'Alle Stunden', Y, 40);
      const A = { p: 'anwesend', l: 'verspätet', x: 'gefehlt' };
      Y = table(d, Y, [{ t: 'Datum', left: true, w: 24 }, { t: 'Thema', left: true }, { t: 'Anwesenheit', left: true, w: 42 }, { t: 'Material', w: 24 }, { t: 'Note', w: 20, bold: true }],
        own.map(l => { const e = l.e[st.id]!; return [fmtDate(l.date), l.topic, A[e.a] + (e.a === 'x' ? (e.ex ? ', entschuldigt' : ', unentschuldigt') : ''), e.a === 'x' ? '' : e.mm ? 'fehlte' : 'dabei', e.a !== 'x' && e.g ? SYM[e.g - 1]! : '']; }),
        (a, b) => { const e = own[a]!.e[st.id]!; return b === 2 ? (e.a === 'x' ? RED : e.a === 'l' ? YEL : null) : b === 3 && e.a !== 'x' && e.mm ? RED : null; }, 9, 1.2) + 9;
    }
    for (const h of periodHalves(p)) {
      const k = c.comments[st.id]?.[h]; if (!k) continue;
      d.setFont(F, 'normal').setFontSize(10); const l = d.splitTextToSize(safe(k), W(d) - 30) as string[];
      Y = h2(d, `Bemerkung ${h}. Halbjahr`, Y, 10 + Math.min(l.length, 20) * 4.8) + 4;
      for (const z of l) { if (Y > H(d) - 18) { d.addPage(); Y = 18; } d.setFont(F, 'normal').setFontSize(10).setTextColor(...INK).text(z, 15, Y); Y += 4.8; } Y += 6;
    }
  });
  return out(d);
}

/** Notenwert als grobe Note mit Tendenz, für Schülerinnen und Schüler leichter lesbar als Dezimalzahlen */
const rough = (n: number | null) => fmtFinal(suggest(n, 'q1')) || '–';
/** Beratungsbogen: eine Seite, grobe Übersicht und Zusammensetzung der Note, keine Einzelstunden */
export function counselPdf(c: Course, s: Settings, p: Period, ids: string[]): Blob {
  const y = yearCfg(s, c.year), qs = periodQuarters(p), d = doc(), w = W(d) - 30;
  c.students.filter(x => ids.includes(x.id)).forEach((st, i) => {
    if (i) d.addPage();
    const r = periodResult(c, y, st.id, p), t = stats(c, y, st.id, qs), parts = composition(c, y, st.id, p), nEx = examsIn(c, y, qs).filter(x => typeof x.r[st.id] === 'number').length;
    head(d, 'Beratungsbogen', `${PERIOD[p]} ${c.year}`, s);
    d.setDrawColor(...LINE).setLineWidth(0.3).line(15, 30, 15 + w, 30);
    d.setFont(F, 'bold').setFontSize(15).setTextColor(...INK).text(safe([st.first, st.last].filter(Boolean).join(' ')), 15, 41);
    d.setFont(F, 'normal').setFontSize(11).setTextColor(...MUTE).text(safe(label(c)), 15, 47);
    d.setFontSize(10).text(r.set != null ? 'Note' : 'Aktueller Stand', 15 + w, 37, { align: 'right' });
    d.setFont(F, 'bold').setFontSize(26).setTextColor(...INK).text(r.set != null ? fmtFinal(r.set) : r.calc == null ? 'offen' : rough(r.calc), 15 + w, 48, { align: 'right' });
    let Y = h2(d, 'So setzt sich die Note zusammen', 62) + 4;
    const bw = w - 58;
    for (const q of parts) {
      d.setFont(F, 'normal').setFontSize(10.5).setTextColor(...INK).text(q.title, 15, Y + 6.2);
      const a = (bw * q.wOral) / 100; let x = 43;
      const seg = (len: number, txt: string, sh: string, col: RGB, fg: RGB) => {
        if (len <= 0) return; d.setFillColor(...col).rect(x, Y, len, 9.5, 'F'); d.setFont(F, 'bold').setFontSize(10).setTextColor(...fg);
        const tx = d.getTextWidth(txt) < len - 4 ? txt : d.getTextWidth(sh) < len - 2 ? sh : ''; if (tx) d.text(tx, x + 2.5, Y + 6.2); x += len;
      };
      seg(a, `Stunden ${q.wOral} %: ${rough(q.oral)}`, rough(q.oral), BLUE, [255, 255, 255]); seg(bw - a, `Arbeiten ${100 - q.wOral} %: ${rough(q.written)}`, rough(q.written), BLUEW, INK);
      d.setFont(F, 'bold').setFontSize(13).setTextColor(...INK).text(q.set ? fmtFinal(q.eff) : rough(q.eff), 15 + w, Y + 6.8, { align: 'right' });
      Y += 13;
    }
    d.setFont(F, 'normal').setFontSize(9).setTextColor(...MUTE);
    const how = !parts.length ? 'Es gibt noch keine Noten.' : [parts.length > 1 ? `Der Gesamtstand ist der Mittelwert ${c.halfMode === 'pooled' ? 'der Halbjahre' : p === 'y' ? 'der beiden Halbjahre, diese aus ihren Quartalen' : 'der Quartale'}.` : '', 'Die Werte sind auf Noten mit Tendenz gerundet.', parts.some(q => q.set) || (p === 'y' && (c.finals[st.id]?.h1 ?? c.finals[st.id]?.h2) != null) ? 'Festgelegte Noten zählen anstelle der berechneten.' : '', 'Fehlzeiten und Material fließen nicht in die Note ein.'].filter(Boolean).join(' ');
    const hl = d.splitTextToSize(how, w) as string[]; d.text(hl, 15, Y + 3); Y += 12 + hl.length * 4;
    Y = h2(d, 'Auf einen Blick', Y);
    Y = table(d, Y, [{ t: 'Stundennoten' }, { t: 'Arbeiten' }, { t: 'Stunden gesamt' }, { t: 'gefehlt' }, { t: 'verspätet' }, { t: 'Material fehlte' }], [[String(t.graded), String(nEx), String(t.recorded), String(t.absent), String(t.late), String(t.material)]], undefined, 11, 2) + 12;
    for (const [q, n] of [['Das gelingt gut', 2], ['Daran arbeiten wir', 2], ['Vereinbarung', 2]] as [string, number][]) {
      h2(d, q, Y, 26); d.setDrawColor(...LINE).setLineWidth(0.3); for (let k = 1; k <= n; k++) d.line(15, Y + k * 9 + 1, 15 + w, Y + k * 9 + 1); Y += n * 9 + 11;
    }
    const sy = Math.max(Y + 8, H(d) - 32); d.setDrawColor(...MUTE).setLineWidth(0.25).setFont(F, 'normal').setFontSize(9).setTextColor(...MUTE);
    ([['Datum', 15, 45], ['Lehrkraft', 52, 118], ['Schülerin / Schüler', 125, 15 + w]] as [string, number, number][]).forEach(([l, a, b]) => { d.line(a, sy, b, sy); d.text(l, a, sy + 4.5); });
  });
  return out(d);
}
