import { describe, expect, it } from 'vitest';
import { addLesson, addStudents, migrate, newCourse, newState, removeStudent, type Course, type State } from '../src/lib/model';
import { flat, mergeState, stamp, stampSettings, type Snap } from '../src/lib/merge';
import { startLesson, updatePlan } from '../src/lib/plan';
import { Store } from '../src/lib/store';
import { weak } from '../src/lib/crypto';
import { memory } from '../src/lib/db';

/** Gerät mit eigener Uhr, das wie der Speicher nach jeder Änderung Zeitpunkte vergibt */
class Dev {
  seen = new Map<string, Snap>(); set?: Snap;
  constructor(public s: State, public now: number) { this.see(); }
  see() { this.seen.clear(); for (const c of this.s.courses) this.seen.set(c.id, stamp(c, undefined, this.now)); this.set = stampSettings(this.s.settings, undefined, this.now); }
  do(f: (c: Course, s: State) => void) { this.now += 10; f(this.s.courses[0]!, this.s); for (const c of this.s.courses) this.seen.set(c.id, stamp(c, this.seen.get(c.id), this.now)); this.set = stampSettings(this.s.settings, this.set, this.now); }
  get c() { return this.s.courses[0]!; }
  file(): State { return structuredClone(this.s); }
  take(o: State) { const m = mergeState(this.s, o); this.s = m.state; this.see(); return m; }
}
const pair = (plan = false) => {
  const s = newState(); s.settings.year = '2026/27'; const c = newCourse('2026/27', { name: '9a' }); s.courses.push(c);
  addStudents(c, [{ last: 'Müller', first: 'Ben' }, { last: 'Adler', first: 'Mila' }]);
  if (plan) s.settings.plans = { '2026/27': { from: '2027-01-11', slots: [{ c: c.id, d: 1, p: 1 }, { c: c.id, d: 1, p: 2 }, { c: c.id, d: 4, p: 3 }] } };
  const a = new Dev(s, 1e12); return [a, new Dev(a.file(), 1e12)] as const;
};
const sync = (a: Dev, b: Dev) => { const m = b.take(a.file()); a.take(b.file()); expect(Object.fromEntries(flat(a.c))).toEqual(Object.fromEntries(flat(b.c))); return m; };
const [A, M] = [0, 1]; // Adler, Müller

describe('Abgleich zwischen Geräten', () => {
  it('führt Änderungen beider Geräte an derselben Stunde zusammen', () => {
    const [a, b] = pair(); a.do(c => { addLesson(c, '2027-01-14'); }); sync(a, b);
    a.do(c => { c.lessons[0]!.e[c.students[M]!.id]!.g = 1; }); b.do(c => { c.lessons[0]!.e[c.students[A]!.id] = { a: 'x' }; }); sync(a, b);
    expect(a.c.lessons[0]!.e[a.c.students[M]!.id]!.g).toBe(1); expect(a.c.lessons[0]!.e[a.c.students[A]!.id]!.a).toBe('x');
  });
  it('nimmt bei demselben Wert die spätere Änderung und ist danach stabil', () => {
    const [a, b] = pair(); a.do(c => { c.exams.push({ id: 'x1', title: 'Test 1', kind: 'Test', date: '2027-01-10', weight: 1, r: {} }); }); sync(a, b);
    a.do(c => { c.exams[0]!.r[c.students[A]!.id] = 2; }); b.do(() => {}); b.do(c => { c.exams[0]!.r[c.students[A]!.id] = 3; }); sync(a, b);
    expect(a.c.exams[0]!.r[a.c.students[A]!.id]).toBe(3); expect(sync(a, b).changed).toBe(0);
    // auch mit nachgehender Uhr gewinnt, wer den anderen Stand schon gesehen hat
    a.now -= 1e6; a.do(c => { c.exams[0]!.r[c.students[A]!.id] = 4; }); sync(a, b); expect(b.c.exams[0]!.r[b.c.students[A]!.id]).toBe(4);
  });
  it('dieselbe geplante Stunde wird auf beiden Geräten nur eine Spalte, Einträge gehen nicht verloren', () => {
    const [a, b] = pair(true); a.do((_, s) => { updatePlan(s, '2027-01-11'); }); a.do(c => { startLesson(c, c.lessons[0]!); c.lessons[0]!.e[c.students[A]!.id] = { a: 'x' }; });
    b.now += 1000; b.do((_, s) => { updatePlan(s, '2027-01-11'); }); sync(a, b);
    expect(b.c.lessons.length).toBe(1); expect(b.c.lessons[0]!.plan).toBeUndefined(); expect(b.c.lessons[0]!.e[b.c.students[A]!.id]!.a).toBe('x');
    // beide erfassen getrennt: Voreinstellung „anwesend“ überschreibt keine echte Fehlzeit
    a.do((_, s) => { updatePlan(s, '2027-01-14'); }); a.do(c => { startLesson(c, c.lessons[1]!); c.lessons[1]!.e[c.students[A]!.id] = { a: 'x' }; });
    b.do((_, s) => { updatePlan(s, '2027-01-14'); }); b.do(c => { startLesson(c, c.lessons[1]!); c.lessons[1]!.e[c.students[M]!.id] = { a: 'p', g: 2 }; }); sync(a, b);
    expect(a.c.lessons.length).toBe(2); expect(a.c.lessons[1]!.e[a.c.students[A]!.id]!.a).toBe('x'); expect(a.c.lessons[1]!.e[a.c.students[M]!.id]!.g).toBe(2);
  });
  it('Planwechsel auf einem Gerät löscht keine Noten des anderen', () => {
    const [a, b] = pair(true); a.do((_, s) => { updatePlan(s, '2027-01-14'); }); sync(a, b);
    a.do(c => { const l = c.lessons.find(x => x.date === '2027-01-14')!; startLesson(c, l); l.e[c.students[M]!.id] = { a: 'p', g: 1 }; });
    b.now += 500; b.do((_, s) => { s.settings.plans!['2026/27']!.slots = [{ c: s.courses[0]!.id, d: 1, p: 1 }]; s.settings.replan = true; updatePlan(s, '2027-01-14'); }); expect(b.c.lessons.length).toBe(1);
    sync(a, b); expect(b.c.lessons.find(l => l.date === '2027-01-14')!.e[b.c.students[M]!.id]!.g).toBe(1);
    expect(a.s.settings.plans!['2026/27']!.slots.length).toBe(1); expect(a.s.settings.replan).toBe(true);
  });
  it('Löschen wirkt auf beiden Geräten', () => {
    const [a, b] = pair(); a.do(c => { addLesson(c, '2027-01-13'); addLesson(c, '2027-01-14'); }); sync(a, b);
    const id = a.c.students[M]!.id; a.do(c => { removeStudent(c, id); c.lessons.shift(); }); b.do(c => { c.lessons[1]!.e[id]!.g = 3; }); sync(a, b);
    expect(b.c.students.length).toBe(1); expect(b.c.lessons.length).toBe(1); expect(JSON.stringify(b.s)).not.toContain('Müller'); expect(Object.keys(b.c.lessons[0]!.e)).toHaveLength(1);
    b.do((_, s) => { s.settings.gone = { [s.courses[0]!.id]: 5 }; s.courses = []; }); const m = a.take(b.file()); expect(m.removed).toEqual(['9a']); expect(a.s.courses).toEqual([]);
  });
  it('läuft verschlüsselt über zwei Speicher, auch nach Codewechsel, und verlangt bei fremder Datei den Code', async () => {
    const [d1, d2, d3] = [memory(), memory(), memory()], a = new Store(d1, 1000), b = new Store(d2, 1000), z = new Store(d3, 1000);
    await a.init(); await a.setup('geheim1'); const c = newCourse('2026/27', { name: '9a' }); addStudents(c, [{ last: 'Müller', first: 'Ben' }]); a.addCourse(c); await a.flush();
    await b.init(); await b.restore(await a.backup('x'), 'geheim1'); await a.changeCode('geheim1', 'anders2');
    a.course(c, () => { addLesson(c, '2027-01-14').e[c.students[0]!.id]!.g = 2; }); await a.flush();
    const f = await a.backup('x'); expect(f).not.toContain('Müller'); const m = await b.merge(f); expect(m.changed).toBeGreaterThan(0); expect(b.state.courses[0]!.lessons[0]!.e[c.students[0]!.id]!.g).toBe(2);
    await b.lock(); await b.unlock('geheim1'); expect(b.state.courses[0]!.lessons.length).toBe(1);
    b.removeCourse(c.id); await b.flush(); await a.merge(await b.backup('x')); expect(a.state.courses.length).toBe(0); expect(await d1.keys()).toEqual(['vault', 'meta']);
    await z.init(); await z.setup('fremd33'); await expect(z.merge(f)).rejects.toThrow('Passwort gebraucht'); await expect(z.merge(f, 'falsch')).rejects.toThrow('nicht richtig'); expect((await z.merge(f, 'anders2')).added).toEqual(['9a']);
  });
  it('bleibt auch bei einem vollen Schuljahr klein und schnell', () => {
    const [a, b] = pair(); a.do(c => { addStudents(c, Array.from({ length: 30 }, (_, i) => ({ last: `N${i}`, first: 'V' }))); for (let i = 0; i < 120; i++) addLesson(c, `2027-0${1 + (i % 6)}-1${i % 9}`); });
    const t0 = performance.now(); a.do(c => { c.lessons[3]!.topic = 'neu'; }); const t1 = performance.now(); sync(a, b); const t2 = performance.now();
    console.log(`Stempeln ${Math.round(t1 - t0)} ms, Abgleich beider Seiten ${Math.round(t2 - t1)} ms, Kurs ${Math.round(JSON.stringify(a.c).length / 1024)} KB, davon Zeitpunkte ${Math.round(JSON.stringify(a.c.t).length / 1024)} KB`); expect(t1 - t0).toBeLessThan(200);
  });
});
describe('Abgleichdatei mit Passwort', () => {
  const start = async () => { const db = memory(), a = new Store(db, 1000); await a.init(); await a.setup('geheim1'); const c = newCourse('2026/27', { name: '9a' }); addStudents(c, [{ last: 'Müller', first: 'Ben' }]); a.addCourse(c); a.edit(s => { s.settings.syncPw = 'Kreide im Regen'; }); await a.flush(); return { a, c, db }; };
  it('öffnet sich nur mit dem Passwort und verrät es nicht', async () => {
    const { a, c } = await start(), f = await a.syncFile('Kreide im Regen', 'x'), f2 = await a.syncFile('Kreide im Regen', 'x'); expect(f).not.toMatch(/Müller|Kreide/); expect(JSON.parse(f).vault.salt).not.toBe(JSON.parse(f2).vault.salt); expect(JSON.parse(f).data.iv).not.toBe(JSON.parse(f2).data.iv);
    const b = new Store(memory(), 1000); await b.init(); await expect(b.restore(f, 'geheim1', 'eigener Code')).rejects.toThrow('nicht richtig'); await b.restore(f, 'Kreide im Regen', 'eigener Code');
    expect(b.state.courses[0]!.name).toBe('9a'); await b.lock(); await expect(b.unlock('Kreide im Regen')).rejects.toThrow(); await b.unlock('eigener Code'); expect(b.state.settings.syncPw).toBe('Kreide im Regen');
    b.course(b.state.courses[0]!, x => { addLesson(x, '2027-01-14'); }); await b.flush(); const l = a.state.courses[0]!; await a.merge(await b.syncFile('Kreide im Regen', 'x')); expect(a.state.courses[0]).toBe(l); expect(c.lessons.length).toBe(1);
    // gemerktes Passwort steht in keiner Datei, auch nicht in der Sicherung
    const z = new Store(memory(), 1000); await z.init(); await z.restore(await a.backup('x'), 'geheim1'); expect(JSON.stringify(z.state)).not.toContain('Kreide');
  });
  it('erkennt jede Veränderung der Datei', async () => {
    const { a } = await start(), f = JSON.parse(await a.syncFile('Kreide im Regen', 'x')), flip = (t: string) => (t[5] === 'A' ? `${t.slice(0, 5)}B${t.slice(6)}` : `${t.slice(0, 5)}A${t.slice(6)}`), before = JSON.stringify(a.state);
    for (const m of [{ ...f, data: { ...f.data, ct: flip(f.data.ct) } }, { ...f, data: { ...f.data, iv: flip(f.data.iv) } }, { ...f, vault: { ...f.vault, salt: flip(f.vault.salt) } }, { ...f, vault: { ...f.vault, iter: 1001 } }, { ...f, vault: { ...f.vault, iter: 1e12 } }, { ...f, format: 'x' }]) await expect(a.merge(JSON.stringify(m), 'Kreide im Regen')).rejects.toThrow();
    await expect(a.merge('<html>')).rejects.toThrow('keine Datei'); expect(JSON.stringify(a.state)).toBe(before);
  });
  it('weist eingeschleuste Schlüssel und kaputte Inhalte ab', () => {
    const c = newCourse('2026/27', { name: '9a' }), s = { ...newState(), courses: [c] }, bad = (f: (x: any) => void) => { const x = structuredClone(s) as any; f(x); return () => migrate(x); };
    expect(migrate(structuredClone(s) as State)).toBeTruthy();
    expect(bad(x => { x.courses[0] = JSON.parse(JSON.stringify(c).replace('"finals":{}', '"finals":{"__proto__":{"x":1}}')); })).toThrow('beschädigt');
    for (const f of [(x: any) => { x.courses[0].id = '../x'; }, (x: any) => { x.courses[0].lessons = {}; }, (x: any) => { x.courses[0].students = [{ id: 'a', last: 5, first: '' }]; }, (x: any) => { x.courses[0].lessons = [{ id: 'a', date: 'nie', e: {} }]; }]) expect(bad(f)).toThrow('beschädigt');
  });
  it('lehnt schwache Codes ab', () => { for (const w of ['12345678', '123456789012', 'aaaaaaaaaa', 'Passwort123', 'kurz']) expect(weak(w, 8)).toBeTruthy(); expect(weak('Tafel und Kreide', 10)).toBeNull(); });
});
