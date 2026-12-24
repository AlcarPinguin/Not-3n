// Baut eine umfangreiche Beispielsicherung mit erfundenen Namen zum Testen. Aufruf: node scripts/beispiel.mjs <Datei> [Datum]
import { createVault, makeBackup } from '../src/lib/crypto';
import { GRADES, quarterResult, halfResult, yearResult, suggest } from '../src/lib/grades';
import { addStudents, defaultYearCfg, newCourse, newState, quarterOf, type Course, type FinalKey, type Quarter } from '../src/lib/model';
import { startLesson, syncPlan } from '../src/lib/plan';
import { CRIT } from '../src/lib/reasons';

const LAST = 'Adler,Albrecht,Bachmann,Brandt,Çelik,Costa,Dietz,Dombrowski,Eckert,Engel,Franke,Fuchs,Gashi,Großmann,Hartwig,Hoppe,Ivanov,Jansen,Jung,Keller,Kowalczyk,Lindner,Lorenz,Marx,Müller,Nguyễn,Novak,Okafor,Otto,Peters,Pohl,Quast,Richter,Şahin,Schäfer-Löwenstein,Thiele,Ulrich,Vogt,von der Heide,Weiß,Yıldız,Zimmermann'.split(',');
const FIRST = 'Ada,Amelie,Anton,Arta,Ben,Clara,David,Deniz,Elif,Ella,Emil,Emre,Finn,Greta,Hanna,Ida,Jonas,Jule,Karl,Kira,Lena,Leni,Linh,Lotta,Luis,Łukasz,Mara,Marie,Maximilian Alexander,Mila,Moritz,Nele,Noah,Ole,Paul,Rafael,Sophie,Theo,Till,Tom,Zoe'.split(',');
const TOPICS: Record<string, string[]> = {
  Chemie: ['Stoffe und Eigenschaften', 'Trennverfahren', 'Atombau', 'Periodensystem', 'Ionenbindung', 'Salze im Alltag', 'Säuren und Laugen', 'Indikatoren', 'Neutralisation'],
  Biologie: ['Zelle', 'Mikroskopieren', 'Fotosynthese', 'Zellatmung', 'Enzyme', 'Ökosystem Wald', 'Nahrungsnetze'],
  Mathematik: ['Brüche', 'Terme', 'Gleichungen', 'Dreiecke', 'Prozente', 'Wahrscheinlichkeit'],
};
export async function beispiel(code: string, day: string) {
  let seed = 20261224; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
  const st = newState(), Y = '2026/27', P = '2025/26';
  st.settings = { ...st.settings, year: Y, years: { [Y]: defaultYearCfg(Y), [P]: defaultYearCfg(P) }, school: 'Musterschule', teacher: 'M. Beispiel', lastBackup: day };
  const names = (n: number) => { const s = new Set<string>(); while (s.size < n) s.add(`${pick(LAST)};${pick(FIRST)}`); return [...s].map(x => { const [last, first] = x.split(';'); return { last: last!, first: first! }; }); };
  const mk = (year: string, name: string, subject: string, n: number, safetyOn: boolean, p: Partial<Course> = {}) => { const c = newCourse(year, { name, subject, safetyOn, ...p }); if (n) addStudents(c, names(n), `${year.slice(0, 4)}-08-01`); st.courses.push(c); return c; };
  const a = mk(Y, '9a', 'Chemie', 28, true), q = mk(Y, 'Q1', 'Biologie GK', 19, true, { weightOral: 60 }), m = mk(Y, '7c', 'Mathematik', 30, false, { weightOral: 40, halfMode: 'pooled' }), e = mk(Y, 'EF', 'Chemie GK', 14, true), old = mk(P, '8a', 'Chemie', 26, true);
  mk(Y, 'AG', 'Forschen', 0, true);
  const slots = (l: [Course, number, number, (0 | 1)?][]) => l.map(([c, d, p, w]) => ({ c: c.id, d, p, ...(w == null ? {} : { w }) }));
  // Erfundener Stundenplan
  st.settings.plans = {
    [Y]: { from: '2026-09-02', slots: slots([[a, 1, 3], [a, 4, 1], [a, 4, 2], [q, 2, 5], [q, 5, 3], [q, 5, 4], [m, 1, 5], [m, 3, 2], [m, 5, 1], [e, 2, 1], [e, 2, 2], [e, 3, 7, 0], [e, 3, 7, 1]]) },
    [P]: { from: '2025-08-27', slots: slots([[old, 2, 3], [old, 4, 4]]) },
  };
  syncPlan(st, day);
  // Weihnachten bis Sommer im Vorjahr: die eingebauten Ferien reichen nicht so weit zurück
  const FREE = [['2025-10-13', '2025-10-25', 'Herbstferien'], ['2025-12-22', '2026-01-06', 'Weihnachtsferien'], ['2026-03-30', '2026-04-11', 'Osterferien'], ['2026-07-20', '2026-09-01', 'Sommerferien']];
  st.settings.free = FREE.slice(0, 3).map(([from, to, name]) => ({ from: from!, to: to!, name: name! }));
  old.lessons = old.lessons.filter(l => !FREE.some(f => f[0]! <= l.date && l.date <= f[1]!));
  for (const c of st.courses) {
    if (!c.students.length) continue;
    const skill = new Map(c.students.map(s => [s.id, 1.2 + rnd() * 3.2])), cfg = st.settings.years[c.year]!, T = TOPICS[c.subject.split(' ')[0]!]!;
    c.lessons.forEach((l, i) => {
      if (c.year === Y && i >= c.lessons.length - 1) return; // letzte Stunde bleibt leer
      if (i % 11 === 7) { l.off = true; l.topic = 'Konferenz'; return; }
      startLesson(c, l); l.topic = T[Math.floor(i / 3) % T.length]!;
      for (const s of c.students) {
        const x = l.e[s.id]!, r = rnd(); if (r < 0.05) { x.a = 'x'; x.ex = rnd() < 0.7; } else if (r < 0.1) x.a = 'l';
        if (x.a === 'x') continue;
        if (rnd() < 0.06) x.mm = true;
        if (rnd() < 0.4) {
          x.g = Math.min(5, Math.max(1, Math.round(skill.get(s.id)! + (rnd() - 0.5) * 2)));
          if (rnd() < 0.3) { const lv = x.g < 3 ? '+' : x.g > 3 ? '-' : '0', cr = CRIT.map(k => k[0]); x.k = { r: [...new Set([pick(cr) + lv, ...(rnd() < 0.3 ? [pick(cr) + lv] : [])])], ...(rnd() < 0.2 ? { t: pick(['Beim Versuch besonders aufgefallen', 'Hat anderen geholfen', 'Hausaufgabe vorgestellt', 'War abgelenkt']) } : {}) }; }
        }
      }
    });
    const kind = c.name === 'Q1' || c.name === 'EF' ? 'Klausur' : c.subject === 'Mathematik' ? 'Klassenarbeit' : 'Test', y0 = c.year.slice(0, 4), y1 = String(Number(y0) + 1);
    [`${y0}-10-06`, `${y0}-12-03`, ...(c === old ? [`${y1}-03-10`, `${y1}-06-09`] : [])].forEach((date, i) => {
      const x: Course['exams'][number] = { id: `arbeit-${c.name}-${i + 1}`, title: `${kind} ${i + 1}`, kind, date, weight: 1, r: {} };
      for (const s of c.students) { const t = skill.get(s.id)! + (rnd() - 0.45) * 1.6; x.r[s.id] = rnd() < 0.04 ? 'x' : GRADES.reduce((b, g) => (Math.abs(g[1] - t) < Math.abs(b - t) ? g[1] : b), 0.7); if (rnd() < 0.12) (x.n ??= {})[s.id] = { r: [`sch${t < 2.5 ? '+' : t > 3.5 ? '-' : '0'}`] }; }
      c.exams.push(x);
    });
    c.exams.push({ id: `referat-${c.name}`, title: 'Referat', kind: 'Referat', date: `${y0}-11-17`, weight: 0.5, r: Object.fromEntries(c.students.slice(0, 5).map(s => [s.id, pick([1, 1.3, 2, 2.7, 3])])) });
    c.exams.sort((x, z) => (x.date < z.date ? -1 : 1));
    if (c.safetyOn) c.students.forEach((s, i) => { if (i % 8 !== 3) c.safety[s.id] = { 1: `${y0}-09-08`, ...(c === old ? { 2: `${y1}-02-10` } : {}) }; });
    const set = (k: FinalKey, v: (id: string) => number | null) => { for (const s of c.students) { const n = suggest(v(s.id), k); if (n != null) (c.finals[s.id] ??= {})[k] = n; } };
    const last = c === old ? 4 : quarterOf(day, cfg) - 1;
    for (let n = 1; n <= last; n++) set(`q${n}` as FinalKey, id => quarterResult(c, cfg, id, n as Quarter).eff);
    if (c === old) { set('h1', id => halfResult(c, cfg, id, 1).eff); set('h2', id => halfResult(c, cfg, id, 2).eff); set('y', id => yearResult(c, cfg, id).eff); }
    c.students.slice(0, 3).forEach((s, i) => { c.comments[s.id] = { 1: ['Arbeitet zuverlässig mit und stellt gute Fragen.', 'Sollte sich häufiger von sich aus melden.', 'Experimentiert sorgfältig. Beim Auswerten hilft mehr Übung.'][i]! }; });
  }
  const { key, vault } = await createVault(code);
  return { json: await makeBackup(key, vault, st, `${day}T06:00:00.000Z`), st };
}
