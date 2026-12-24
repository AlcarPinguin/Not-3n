import 'fake-indexeddb/auto';
import { cluster, said, strong, weak } from '../src/lib/reasons';
import { describe, expect, it } from 'vitest';
import { addLesson, addStudents, defaultYearCfg, newCourse, newState, pseudonymize, quarterOf, removeStudent, yearOf, type Course } from '../src/lib/model';
import { composition, fmtFinal, halfResult, periodHalves, periodQuarters, periodResult, quarterResult, stats, suggest, symCounts, yearResult } from '../src/lib/grades';
import { applyMapping, decode, detailCsv, guessMapping, listCsvFor, lessonsCsv, parseCsv, quarterCsv, toCsv } from '../src/lib/csv';
import { updatePlan, currentCourse, dropFree, holiday, isoWeek, resetPlan, startLesson, syncPlan } from '../src/lib/plan';
import { idb, memory } from '../src/lib/db';
import { Store } from '../src/lib/store';

const Y = defaultYearCfg('2026/27');
const mk = (p: Partial<Course> = {}) => { const c = newCourse('2026/27', p); addStudents(c, [{ last: 'Muster', first: 'Mia' }]); return { c, id: c.students[0]!.id }; };
const lesson = (c: Course, d: string, id: string, g?: number, a: 'p' | 'l' | 'x' = 'p') => { addLesson(c, d).e[id] = { a, g }; };
const exam = (c: Course, date: string, id: string, v: number | 'x', o = {}) => c.exams.push({ id: date + v, title: 'T', kind: 'Test', date, weight: 1, r: { [id]: v }, ...o });

describe('Kalender', () => {
  it('ordnet Schuljahr und Quartal zu', () => {
    expect(yearOf('2026-12-23')).toBe('2026/27'); expect(yearOf('2027-07-31')).toBe('2026/27'); expect(yearOf('2099-09-01')).toBe('2099/00');
    expect(['2026-09-01', '2026-11-14', '2026-11-15', '2027-02-01', '2027-04-15'].map(d => quarterOf(d, Y))).toEqual([1, 1, 2, 3, 4]);
  });
});
describe('Noten', () => {
  it('mittelt Stundennoten 1..5 und lässt Fehlstunden und Leere aus', () => {
    const { c, id } = mk(); lesson(c, '2026-09-01', id, 1); lesson(c, '2026-09-02', id, 4); lesson(c, '2026-09-03', id); lesson(c, '2026-09-04', id, 5, 'x');
    expect(quarterResult(c, Y, id, 1).calc).toBe(2.5);
    expect(stats(c, Y, id, [1])).toMatchObject({ recorded: 4, present: 3, absent: 1, graded: 2 });
  });
  it('gewichtet Stunden und Arbeiten, fehlt ein Teil zählt der andere allein', () => {
    const { c, id } = mk({ weightOral: 60 }); lesson(c, '2026-09-01', id, 2);
    expect(quarterResult(c, Y, id, 1).calc).toBe(2);
    exam(c, '2026-09-10', id, 4); expect(quarterResult(c, Y, id, 1).calc).toBeCloseTo(2.8);
    exam(c, '2026-09-11', id, 1, { weight: 2 }); expect(quarterResult(c, Y, id, 1).written).toBeCloseTo(2);
    exam(c, '2026-09-12', id, 'x'); expect(quarterResult(c, Y, id, 1).written).toBeCloseTo(2);
  });
  it('Halbjahr: Mittel der Quartale oder alle Einzelnoten, festgelegte Note gilt', () => {
    const { c, id } = mk(); lesson(c, '2026-09-01', id, 1); lesson(c, '2026-12-01', id, 3); lesson(c, '2026-12-02', id, 5);
    expect(halfResult(c, Y, id, 1).calc).toBe(2.5);
    c.halfMode = 'pooled'; expect(halfResult(c, Y, id, 1).calc).toBe(3);
    c.halfMode = 'quarters'; c.finals[id] = { q1: 2 }; expect(halfResult(c, Y, id, 1).calc).toBe(3);
    c.finals[id]!.h1 = 2; lesson(c, '2027-03-01', id, 4); expect(yearResult(c, Y, id).calc).toBe(3);
  });
  it('schlägt Noten vor', () => {
    expect(fmtFinal(suggest(2.36, 'q1'))).toBe('2−'); expect(fmtFinal(suggest(2.36, 'h1'))).toBe('2'); expect(fmtFinal(suggest(2.5, 'h1'))).toBe('3'); expect(suggest(null, 'h1')).toBeNull();
  });
});
describe('Schülerliste', () => {
  it('trägt Neue nur ab heute ein, überspringt Doppelte, löscht vollständig', () => {
    const { c, id } = mk({ safetyOn: true }); lesson(c, '2026-09-01', id, 1); lesson(c, '2026-10-01', id, 1); exam(c, '2026-09-10', id, 2); c.finals[id] = { q1: 1 };
    expect(addStudents(c, [{ last: 'muster', first: 'Mia' }, { last: 'Ärger', first: 'Al' }], '2026-10-01')).toBe(1);
    const n = c.students[0]!; expect(n.last).toBe('Ärger'); expect(c.lessons.map(l => !!l.e[n.id])).toEqual([false, true]);
    removeStudent(c, id); expect(JSON.stringify(c)).not.toContain(id);
  });
});
describe('Kürzel', () => {
  it('ersetzt Namen überall und verrät die Reihenfolge nicht', () => {
    const { c } = mk({ safetyOn: true }); addStudents(c, [{ last: 'Adam', first: 'Ole' }, { last: 'Zorn', first: 'Mia' }]);
    const [ole, m1, m2] = c.students; expect(new Set(c.students.map(s => s.code)).size).toBe(3); expect(ole!.code).toMatch(/^[A-Z]\d[A-Z]{2}\d$/);
    c.comments[m2!.id] = { 1: 'Mia arbeitet mit Oles Gruppe und Herrn Adam. Miau bleibt.' }; lesson(c, '2026-09-01', m1!.id, 2);
    const p = pseudonymize(c); expect(p.comments[m2!.id]![1]).toBe(`${m2!.code} arbeitet mit ${ole!.code} Gruppe und Herrn ${ole!.code}. Miau bleibt.`);
    expect(p.students.map(s => s.last)).toEqual(c.students.map(s => s.code).sort());
    for (const t of [quarterCsv(p, Y, 1), listCsvFor(p, Y, 'h1'), lessonsCsv(p, Y)]) expect(t).not.toMatch(/Muster|Adam|Zorn|Mia\b|Ole/);
    expect(c.students[0]!.last).toBe('Adam');
  });
});
describe('Berichte', () => {
  it('zeigt die wirksamen Anteile und zählt Stundennoten', () => {
    const { c, id } = mk(); lesson(c, '2026-09-01', id, 1); lesson(c, '2026-12-01', id, 3); exam(c, '2026-12-02', id, 2); lesson(c, '2026-12-03', id, 5, 'x');
    expect(composition(c, Y, id, 'h1').map(p => [p.wOral, p.eff])).toEqual([[100, 1], [50, 2.5]]);
    expect(composition(c, Y, id, 'y').length).toBe(2); expect(symCounts(c, Y, id, [1, 2])).toEqual([1, 0, 1, 0, 0]);
    expect(periodResult(c, Y, id, 'q2').calc).toBe(2.5); expect(periodQuarters('h2')).toEqual([3, 4]); expect(periodHalves('q3')).toEqual([2]);
    c.halfMode = 'pooled'; expect(composition(c, Y, id, 'q2').map(p => p.eff)).toEqual([2.5]); expect(composition(c, Y, id, 'h1').map(p => p.eff)).toEqual([halfResult(c, Y, id, 1).calc]);
    const r = parseCsv(detailCsv(c, Y, 'h1')); expect(r[1]!.length).toBe(r[0]!.length); expect(parseCsv(lessonsCsv(c, Y, [2], [id])).length).toBe(3);
  });
});
describe('Stundenplan', () => {
  const mkPlan = (slots: [number, number, (0 | 1)?][], from: string, o = {}) => {
    const { c, id } = mk(); const st = newState(); st.courses = [c]; Object.assign(st.settings, o);
    st.settings.plans = { '2026/27': { from, slots: slots.map(([d, p, w]) => ({ c: c.id, d, p, w })) } }; return { st, c, id, plan: st.settings.plans['2026/27']! };
  };
  const L = (c: Course) => c.lessons.map(l => `${l.date.slice(5)}/${l.p}x${l.n}`);
  it('kennt Kalenderwochen, Feiertage und Ferien', () => {
    expect(['2026-12-14', '2026-12-28', '2027-01-03', '2027-01-04'].map(isoWeek)).toEqual([51, 53, 53, 1]);
    expect(['2027-03-26', '2027-03-29', '2027-05-06', '2027-05-17', '2026-10-03', '2026-10-05'].map(holiday)).toEqual(['Karfreitag', 'Ostermontag', 'Christi Himmelfahrt', 'Pfingstmontag', 'Tag der Deutschen Einheit', null]);
  });
  it('legt für das ganze Quartal je Termin eine Spalte an, Doppelstunden zusammen, ohne freie Tage', () => {
    const { st, c } = mkPlan([[2, 3], [4, 5], [4, 6], [4, 8]], '2026-11-15');
    syncPlan(st, '2027-01-31'); const all = L(c);
    expect(all.slice(0, 4)).toEqual(['11-17/3x1', '11-19/5x2', '11-19/8x1', '11-24/3x1']); expect(all).not.toContain('12-24/5x2'); expect(all).toContain('01-07/5x2'); expect(all.length).toBe(9 + 2 * 9);
    expect(syncPlan(st, '2027-01-31')).toEqual({ courses: [], moved: false });
    st.settings.split = true; resetPlan(st, '2026/27', '2027-01-28'); syncPlan(st, '2027-01-31'); expect(L(c).slice(-3)).toEqual(['01-28/5x1', '01-28/6x1', '01-28/8x1']);
  });
  it('beachtet gerade und ungerade Wochen und das Schuljahresende', () => {
    const { st, c } = mkPlan([[1, 1, 0], [1, 2, 1]], '2027-07-01', { ownFree: true }); syncPlan(st, '2027-09-30'); expect(L(c)).toEqual(['07-05/2x1', '07-12/1x1', '07-19/2x1', '07-26/1x1']);
  });
  it('entfernt Spalten, die eine ältere Version in den Ferien angelegt hat, und lässt Erfasstes stehen', () => {
    const { st, c, plan } = mkPlan([[3, 1], [4, 1], [5, 1]], '2026-12-16', { ownFree: true }); syncPlan(st, '2026-12-24'); expect(L(c)).toEqual(['12-16/1x1', '12-17/1x1', '12-18/1x1', '12-23/1x1', '12-24/1x1']);
    c.lessons[3]!.topic = 'Nachholtermin'; delete st.settings.ownFree; expect(updatePlan(st, '2026-12-24').courses).toEqual([c]); expect(L(c)).toEqual(['12-16/1x1', '12-17/1x1', '12-18/1x1', '12-23/1x1']);
    updatePlan(st, '2027-01-08'); expect(L(c).slice(4)).toEqual(['01-07/1x1', '01-08/1x1']); expect(plan.done).toBe('2027-01-08'); expect(updatePlan(st, '2027-01-08')).toEqual({ courses: [], moved: false });
  });
  it('leere Stunden zählen nicht, die erste Eingabe setzt alle auf anwesend', () => {
    const { st, c, id } = mkPlan([[2, 3]], '2026-12-01'); syncPlan(st, '2026-12-15'); expect(stats(c, Y, id, [2]).recorded).toBe(0);
    addStudents(c, [{ last: 'Neu', first: 'Ida' }], '2026-12-01'); expect(c.lessons.every(l => !Object.keys(l.e).length)).toBe(true);
    startLesson(c, c.lessons[0]!); expect(stats(c, Y, id, [2])).toMatchObject({ recorded: 1, present: 1 }); c.lessons[0]!.off = true; expect(stats(c, Y, id, [2]).recorded).toBe(0);
  });
  it('erhält Erfasstes, Entfallenes und eigene Stunden bei Planänderung', () => {
    const { st, c, plan } = mkPlan([[2, 3]], '2026-12-01'); addLesson(c, '2026-12-08'); syncPlan(st, '2026-12-22'); expect(c.lessons.length).toBe(4);
    startLesson(c, c.lessons[0]!); c.lessons[2]!.off = true; plan.slots[0]!.d = 3; resetPlan(st, '2026/27', '2026-12-01'); syncPlan(st, '2026-12-22');
    expect(c.lessons.map(l => l.date.slice(8))).toEqual(['01', '02', '08', '09', '15', '16']);
    st.settings.free = [{ from: '2026-12-09', to: '2026-12-09', name: 'Konferenz' }]; expect(dropFree(st)).toEqual([c]); expect(c.lessons.length).toBe(5);
  });
  it('findet den laufenden Kurs', () => {
    const { st, c } = mkPlan([[2, 3]], '2026-12-01'); const f = (t: string, d = '2026-12-15') => currentCourse(st.settings, '2026/27', d, t);
    expect([f('09:49'), f('09:50'), f('10:44'), f('10:45'), f('10:10', '2026-12-16')]).toEqual([null, c.id, c.id, null, null]);
  });
});
describe('CSV', () => {
  const imp = (t: string) => { const r = parseCsv(t); return applyMapping(r, guessMapping(r)); };
  it('liest gängige Listen', () => {
    const want = [{ last: 'Yılmaz', first: 'Ece' }, { last: 'Müller', first: 'Jan Ole' }];
    expect(imp('Nachname;Vorname;Klasse\r\nYılmaz;Ece;9a\r\nMüller;Jan Ole;9a\r\n')).toEqual(want);
    expect(imp('Vorname,Name\nEce,Yılmaz\nJan Ole,Müller')).toEqual(want);
    expect(imp('Nr\tVorname\tFamilienname\n1\tEce\tYılmaz\n2\tJan Ole\tMüller')).toEqual(want);
    expect(imp('Name\n"Yılmaz, Ece"\n"Müller, Jan Ole"')).toEqual(want);
    expect(imp('1;Yılmaz;Ece\n2;Müller;Jan Ole')).toEqual(want);
    expect(imp('Ece Yılmaz\nJan Ole Müller')).toEqual(want);
    expect(imp('Mia von der Heide\nBo Li')).toEqual([{ last: 'von der Heide', first: 'Mia' }, { last: 'Li', first: 'Bo' }]);
  });
  it('erkennt Windows-1252', () => { expect(decode(new Uint8Array([0x4d, 0xfc, 0x6c]).buffer)).toBe('Mül'); });
  it('entschärft Formeln und maskiert Trennzeichen', () => { expect(toCsv([['=A1', '+', 'a;b', 'x"y', 2.5]])).toBe('\uFEFF\'=A1;\'+;"a;b";"x""y";2,5\r\n'); });
  it('exportiert gleich lange Zeilen', () => {
    const { c, id } = mk({ safetyOn: true }); lesson(c, '2026-09-01', id, 2); exam(c, '2026-09-10', id, 2.3);
    for (const t of [quarterCsv(c, Y, 1), listCsvFor(c, Y, 'h1'), listCsvFor(c, Y, 'h2'), listCsvFor(c, Y, 'y'), listCsvFor(c, Y, 'q1'), lessonsCsv(c, Y)]) { const r = parseCsv(t); expect(r.length).toBe(2); expect(r[0]!.length).toBe(r[1]!.length); }
  });
});
describe('Speicher', () => {
  it('speichert verschlüsselt, sperrt, öffnet, weist falschen Code ab', async () => {
    const db = idb(), s = new Store(db, 1000); await s.init(); expect(s.phase).toBe('new');
    await s.setup('geheim1'); const c = newCourse('2026/27', { name: 'Kursname9' }); s.addCourse(c);
    for (let i = 0; i < 20; i++) s.course(c, x => { addStudents(x, [{ last: 'Schüler' + i, first: 'A' }]); });
    await s.lock(); expect(s.state).toBeUndefined();
    let dump = ''; for (const k of await db.keys()) dump += JSON.stringify(await db.get(k), (_, v) => (v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v));
    expect(dump).not.toMatch(/Kursname9|Sch.{1,2}ler/);
    const t = new Store(idb(), 1000); await t.init(); expect(t.phase).toBe('locked');
    await expect(t.unlock('falsch')).rejects.toThrow('nicht richtig'); await t.unlock('geheim1'); expect(t.state.courses[0]!.students.length).toBe(20);
    await t.changeCode('geheim1', 'neuer2'); t.removeCourse(c.id); await t.lock(); await expect(t.unlock('geheim1')).rejects.toThrow(); await t.unlock('neuer2'); expect(t.state.courses).toEqual([]);
    expect(await db.keys()).toEqual(['meta', 'vault']);
  });
  it('sichert und stellt auf einem anderen Gerät wieder her', async () => {
    const a = new Store(memory(), 1000); await a.init(); await a.setup('code-a'); a.addCourse(mk({ name: '9a' }).c); const f = await a.backup('2026-12-23'); expect(f).not.toContain('Muster');
    const b = new Store(memory(), 1000); await b.init(); await expect(b.restore(f, 'x')).rejects.toThrow(); expect(b.phase).toBe('new');
    await b.restore(f, 'code-a'); expect(b.state).toEqual(a.state); await b.lock(); await b.unlock('code-a'); expect(b.state.courses[0]!.name).toBe('9a');
    await expect(b.restore('{}', 'x')).rejects.toThrow('keine Datei von Not-3n');
  });
  it('meldet Schreibfehler, behält die Daten und versucht es erneut', async () => {
    const m = memory(); const s = new Store(m, 1000); await s.init(); await s.setup('abcdef'); const w = m.write; m.write = async () => { throw new Error('voll'); };
    const c = newCourse('2026/27', { name: 'A' }); s.addCourse(c); await s.flush(); expect(s.error).not.toBe(''); await s.lock(); expect(s.phase).toBe('open');
    m.write = w; await s.flush(); expect(s.error).toBe(''); await s.lock(); await s.unlock('abcdef'); expect(s.state.courses.length).toBe(1);
  });
  it('neuer Zustand ist gültig', () => { expect(newState().courses).toEqual([]); });
});
describe('Kürzel in Bemerkungen', () => {
  it('ersetzt direkt aufeinander folgende Namen, Genitiv und Satzanfang, aber keine Wortteile', () => {
    const c = newCourse('2026/27', { name: '9a' }); addStudents(c, [{ last: 'Müller', first: 'Ben' }, { last: 'Adler', first: 'Mila' }]);
    const [m, b] = [c.students.find(s => s.first === 'Mila')!, c.students.find(s => s.first === 'Ben')!];
    c.comments[b.id] = { 1: 'Ben Ben und Mila Adler, Milas Bennett (Müller)' };
    expect(pseudonymize(c).comments[b.id]![1]).toBe(`${b.code} ${b.code} und ${m.code}, ${m.code} Bennett (${b.code})`);
  });
});
describe('Kommentare zu Noten', () => {
  it('bündelt nach Kriterium, ersetzt Namen und bleibt aus Schülerbögen heraus', () => {
    const c = newCourse('2026/27', { name: '9a' }); addStudents(c, [{ last: 'Müller', first: 'Ben' }]); const b = c.students[0]!, y = defaultYearCfg('2026/27');
    for (const [d, g, k] of [['2026-09-03', 1, { r: ['mit+'], t: 'Ben top' }], ['2026-09-10', 5, { r: ['mit-', 'wis-'] }], ['2026-09-17', 2, { r: ['mit+'] }]] as const) addLesson(c, d).e[b.id] = { a: 'p', g, k: { ...k, r: [...k.r] } };
    c.exams.push({ id: 'x', title: 'Test 1', kind: 'Test', date: '2026-09-12', weight: 1, r: { [b.id]: 5 }, n: { [b.id]: { t: 'Müller fehlte vorher' } } });
    const s = said(c, y, b.id, 'q1'); expect(s.map(x => x.date)).toEqual(['2026-09-03', '2026-09-10', '2026-09-12', '2026-09-17']);
    expect(cluster(s)).toEqual([{ crit: 'Mitarbeit', n: [2, 0, 1] }, { crit: 'Kenntnisse', n: [0, 0, 1] }]); expect(strong(cluster(s))).toEqual(['Mitarbeit (2)']); expect(weak(cluster(s))).toEqual(['Kenntnisse (1)']);
    const p = pseudonymize(c), out = detailCsv(p, y, 'q1') + lessonsCsv(p, y); expect(out).toContain(`${b.code} top`); expect(out + JSON.stringify(p.lessons) + JSON.stringify(p.exams)).not.toMatch(/Ben|Müller/); expect(c.lessons[0]!.e[b.id]!.k!.t).toBe('Ben top');
  });
});
