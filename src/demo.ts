import { addLesson, addStudents, defaultYearCfg, newCourse, newState, type Course, type State } from './lib/model';
import { GRADES } from './lib/grades';
// Erfundene Namen für Vorschau und Tests
const A = 'Adler,Mila;Bachmann,Jonas;Çelik,Deniz;Dombrowski,Lena;Eckert,Paul;Fuchs,Amelie;Großmann,Till;Hartwig,Nele;Ivanov,Kira;Jansen,Ole;Kowalczyk,Łukasz;Lindner,Sophie;Müller,Ben;Nguyễn,Linh;Okafor,Ada;Peters,Finn;Quast,Ida;Richter,Emil;Şahin,Elif;Thiele,Marie;Ulrich,Noah;Vogt,Clara;von der Heide,Anton;Weiß,Greta;Yıldız,Emre;Zimmermann,Lotta';
const B = 'Albrecht,Theo;Brandt,Leni;Costa,Rafael;Dietz,Hanna;Engel,Moritz;Franke,Zoe;Gashi,Arta;Hoppe,Luis;Jung,Mara;Keller,Tom;Lorenz,Ella;Marx,David;Novak,Ema;Otto,Jule;Pohl,Karl';
export function demo(date = '2026-12-23'): State {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const s = newState(); s.settings = { ...s.settings, year: '2026/27', years: { '2026/27': defaultYearCfg('2026/27') }, school: 'Musterschule', teacher: 'M. Beispiel', lastBackup: date };
  const mk = (name: string, subject: string, list: string, days: string[], safetyOn: boolean, kind: string): Course => {
    const c = newCourse('2026/27', { name, subject, safetyOn, weightOral: 50 });
    addStudents(c, list.split(';').map(x => { const [last, first] = x.split(','); return { last: last!, first: first! }; }));
    const skill = new Map(c.students.map(x => [x.id, 1.4 + rnd() * 2.8]));
    const topics = ['Stoffe und Eigenschaften', 'Trennverfahren', 'Atombau', 'Periodensystem', 'Ionenbindung', 'Salze im Alltag', 'Säuren und Laugen', 'Indikatoren', 'Neutralisation'];
    days.forEach((d, i) => {
      const l = addLesson(c, d); l.topic = topics[i % topics.length]!;
      const now = i === days.length - 1;
      for (const x of c.students) {
        const e = l.e[x.id]!, r = rnd();
        if (r < 0.06) { e.a = 'x'; e.ex = rnd() < 0.7; } else if (r < 0.12) e.a = 'l';
        if (e.a !== 'x' && rnd() < 0.07) e.mm = true;
        if (e.a !== 'x' && rnd() < (now ? 0.35 : 0.55)) e.g = Math.min(5, Math.max(1, Math.round(skill.get(x.id)! + (rnd() - 0.5) * 1.8)));
      }
    });
    [['2026-10-08', 1], ['2026-12-10', 2]].forEach(([d, n]) => {
      const r: Record<string, number | 'x'> = {};
      for (const x of c.students) { const t = skill.get(x.id)! + (rnd() - 0.4) * 1.5; r[x.id] = rnd() < 0.04 ? 'x' : GRADES.reduce((b, g) => (Math.abs(g[1] - t) < Math.abs(b - t) ? g[1] : b), 0.7); }
      c.exams.push({ id: `${name}${n}`, title: `${kind} ${n}`, kind, date: d as string, weight: 1, r });
    });
    if (safetyOn) c.students.forEach((x, i) => { if (i % 9 !== 4) c.safety[x.id] = { 1: '2026-09-03' }; });
    return c;
  };
  const D = ['2026-09-03', '2026-09-10', '2026-09-17', '2026-09-24', '2026-10-01', '2026-10-15', '2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-17', date];
  s.courses = [mk('9a', 'Chemie', A, D, true, 'Test'), mk('Q1', 'Chemie GK', B, D.slice(2), true, 'Klausur'), mk('7c', 'Mathematik', B.split(';').reverse().join(';'), D.slice(4), false, 'Klassenarbeit')];
  // Q1 hat heute eine geplante, noch leere Stunde
  s.courses[1]!.lessons.pop();
  const [a, b, d] = s.courses.map(c => c.id) as [string, string, string];
  s.settings.plans = { '2026/27': { from: date, slots: ([[a, 1, 1], [a, 1, 2], [a, 4, 3], [b, 3, 4], [b, 4, 8], [b, 4, 9], [d, 2, 3], [d, 5, 1], [d, 5, 2], [a, 3, 5]] as [string, number, number][]).map(([c, w, p]) => ({ c, d: w, p })) } };
  // Beispiele für begründete Noten
  const R = [['mit+', 'bei+'], ['pra+'], ['mit0', 'spr0'], ['wis-'], ['mit-'], ['anw+', 'st1'], ['spr-'], ['pra0']];
  s.courses.slice(0, 2).forEach(c => c.students.forEach((x, i) => { let k = i; for (const l of c.lessons) { const e = l.e[x.id]; if (!e?.g || k++ % 3) continue; const f = R.filter(q => (e.g! < 3 ? /\+|1/ : e.g! > 3 ? /-/ : /0/).test(q.join(''))), r = f[(i + k) % f.length]; if (r) e.k = { r, ...(k % 4 === 1 ? { t: 'Beim Versuch besonders aufgefallen' } : {}) }; } }));
  s.courses[0]!.comments[s.courses[0]!.students[0]!.id] = { 1: 'Mila beteiligt sich regelmäßig und experimentiert sorgfältig. Beim Aufstellen von Reaktionsgleichungen hilft weiteres Üben.' };
  return s;
}
