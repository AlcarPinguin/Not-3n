import type { Course, State } from './model';
import { migrate, newState } from './model';
import { flat, flatSettings, mergeState, snap, stamp, stampSettings, type Merged, type Snap } from './merge';
import { type Backend } from './db';
import { type Box, type Vault, createVault, makeBackup, openJson, readBackup, sealJson, unlock, wrap, WrongCode } from './crypto';

export type Phase = 'loading' | 'new' | 'locked' | 'open';
const ck = (id: string) => `course:${id}`;

const adopt = <T extends object>(o: T, n: T): T => { for (const k in o) if (!(k in n)) delete o[k]; return Object.assign(o, n); };
const adoptAll = <T extends { id: string }>(o: T[], n: T[]) => n.map(x => { const y = o.find(z => z.id === x.id); return y ? adopt(y, x) : x; });
const adoptCourse = (o: Course, n: Course) => adopt(o, { ...n, students: adoptAll(o.students, n.students), lessons: adoptAll(o.lessons, n.lessons), exams: adoptAll(o.exams, n.exams) });
export class NeedCode extends Error { constructor() { super('Für diese Datei wird das Passwort gebraucht.'); } }

/** Hält den entschlüsselten Zustand im Speicher und schreibt jede Änderung sofort verschlüsselt weg. */
export class Store {
  phase: Phase = 'loading';
  state!: State;
  error = '';
  private key: CryptoKey | null = null;
  private vault: Vault | null = null;
  private dirty = new Set<string>();
  private running: Promise<void> | null = null;
  /** zuletzt gesicherter Stand je Kurs, um Änderungen für den Abgleich zu erkennen */
  private seen = new Map<string, Snap>();
  private subs = new Set<() => void>();
  constructor(private db: Backend, private iter?: number) {}

  sub(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  emit() { this.subs.forEach(f => f()); }

  async init() {
    this.vault = ((await this.db.get('vault')) as Vault | undefined) ?? null;
    this.phase = this.vault ? 'locked' : 'new';
    this.emit();
  }
  async setup(code: string, state = newState()) {
    const { key, vault } = await createVault(code, this.iter);
    await this.replaceAll(key, vault, state);
  }
  private async replaceAll(key: CryptoKey, vault: Vault, state: State) {
    state.settings.seenV = __VERSION__; // neues Gerät oder neuer Stand: kein Hinweis auf alte Änderungen
    const now = Date.now(); for (const c of state.courses) stamp(c, undefined, now); stampSettings(state.settings, undefined, now); this.remember(state);
    const put: Record<string, unknown> = { vault, meta: await sealJson(key, this.meta(state), 'meta') };
    for (const c of state.courses) put[ck(c.id)] = await sealJson(key, c, ck(c.id));
    await this.db.write(put, (await this.db.keys()).filter(k => !(k in put)));
    this.key = key; this.vault = vault; this.state = state; this.dirty.clear(); this.error = '';
    this.phase = 'open'; this.emit();
  }
  private remember(s: State) { this.seen.clear(); this.seen.set('meta', snap(flatSettings(s.settings))); for (const c of s.courses) this.seen.set(ck(c.id), snap(flat(c))); }
  private meta(s: State) { return { v: s.v, settings: s.settings, order: s.courses.map(c => c.id) }; }

  async unlock(code: string) {
    const key = await unlock(this.vault!, code);
    const meta = await openJson(key, (await this.db.get('meta')) as Box, 'meta');
    const courses: Course[] = [];
    for (const id of meta.order) courses.push(await openJson(key, (await this.db.get(ck(id))) as Box, ck(id)));
    this.state = migrate({ v: meta.v, settings: meta.settings, courses });
    this.remember(this.state); this.key = key; this.phase = 'open'; this.emit();
  }
  async lock() {
    if (this.phase !== 'open') return;
    await this.flush();
    if (this.error) return; // nicht gespeicherte Daten nicht verwerfen
    this.key = null; this.state = undefined as unknown as State; this.seen.clear();
    this.phase = 'locked'; this.emit();
  }

  // Nach dem Sperren kommen keine Änderungen mehr an (z. B. „Rückgängig“ in einem alten Hinweis)
  course(c: Course, f: (c: Course) => void) { if (this.phase !== 'open') return; f(c); this.touch(ck(c.id)); }
  edit(f: (s: State) => void) { if (this.phase !== 'open') return; f(this.state); this.touch('meta'); }
  addCourse(c: Course) { this.state.courses.push(c); this.dirty.add(ck(c.id)); this.touch('meta'); }
  removeCourse(id: string) { if (this.phase !== 'open') return; this.state.courses = this.state.courses.filter(c => c.id !== id); (this.state.settings.gone ??= {})[id] = Date.now(); this.seen.delete(ck(id)); this.dirty.add(ck(id)); this.touch('meta'); }

  private touch(k: string) { this.dirty.add(k); this.emit(); void this.flush(); }

  /** Läuft nie doppelt; Änderungen während des Schreibens kommen in die nächste Runde. */
  flush(): Promise<void> {
    if (this.running) return this.running;
    this.running = (async () => {
      while (this.dirty.size && this.key) {
        const ks = [...this.dirty], put: Record<string, unknown> = {}, del: string[] = [];
        this.dirty.clear();
        try {
          for (const k of ks) {
            const v = k === 'meta' ? this.meta(this.state) : this.state.courses.find(c => ck(c.id) === k);
            if (k === 'meta') this.seen.set(k, stampSettings(this.state.settings, this.seen.get(k), Date.now())); else if (v) this.seen.set(k, stamp(v as Course, this.seen.get(k), Date.now()));
            if (v) put[k] = await sealJson(this.key, v, k); else del.push(k);
          }
          await this.db.write(put, del);
          if (this.error) { this.error = ''; this.emit(); }
        } catch (e) {
          ks.forEach(k => this.dirty.add(k));
          this.error = 'Die letzte Änderung konnte nicht gespeichert werden.';
          console.error(e); this.emit();
          return;
        }
      }
    })().finally(() => { this.running = null; });
    return this.running;
  }

  async changeCode(old: string, code: string) {
    await unlock(this.vault!, old);
    const v = await wrap(this.key!, code, this.iter);
    await this.db.write({ vault: v });
    this.vault = v;
  }
  /** Was in eine Datei geht: ohne Passwort der Abgleichdatei und ohne Angaben, die nur dieses Gerät betreffen */
  private out(): State { const { syncPw: _, lastSync: __, seenV: ___, ...settings } = this.state.settings; return { ...this.state, settings }; }
  async backup(now: string) { return makeBackup(this.key!, this.vault!, this.out(), now); }
  /** Abgleichdatei mit eigenem Passwort, jedes Mal mit neuem Schlüssel */
  async syncFile(pw: string, now: string) { const { key, vault } = await createVault(pw, this.iter); return makeBackup(key, vault, this.out(), now, true); }
  /** Führt eine Datei eines eigenen Geräts mit dem Stand hier zusammen. Ohne Passwort versucht es das gemerkte. */
  async merge(text: string, pw?: string): Promise<Merged> {
    const b = readBackup(text), known = pw ?? (b.sync ? this.state.settings.syncPw : undefined);
    if (b.sync && known == null) throw new NeedCode();
    let key = this.key!;
    if (known != null) try { key = await unlock(b.vault, known); } catch (e) { if (pw == null && e instanceof WrongCode) throw new NeedCode(); throw e; }
    let other: State;
    try { other = migrate(await openJson(key, b.data, 'backup')); } catch (e) { if (known == null && (e as Error).name === 'OperationError') throw new NeedCode(); throw e; }
    if (this.phase !== 'open') throw new Error('Die App wurde inzwischen gesperrt.');
    await this.flush();
    const old = this.state.courses.map(c => ck(c.id)), m = mergeState(this.state, other);
    // Offene Fenster halten diese Objekte fest: Inhalt austauschen, nicht die Objekte
    m.state.courses = m.state.courses.map(c => { const o = this.state.courses.find(x => x.id === c.id); return o && o !== c ? adoptCourse(o, c) : c; });
    this.state = m.state; this.remember(this.state);
    for (const k of ['meta', ...old, ...m.state.courses.map(c => ck(c.id))]) this.dirty.add(k);
    this.emit(); await this.flush();
    return m;
  }
  /** Ersetzt alles. Bei einer Sicherung gilt danach ihr Code, bei einer Abgleichdatei der neue Code für dieses Gerät. */
  async restore(text: string, code: string, own?: string) {
    const b = readBackup(text), key = await unlock(b.vault, code);
    const s = migrate(await openJson(key, b.data, 'backup'));
    await this.flush();
    if (!b.sync) return this.replaceAll(key, b.vault, s);
    s.settings.syncPw = code;
    if (own == null) { if (!this.key || !this.vault) throw new Error('Bitte einen Code für dieses Gerät festlegen.'); return this.replaceAll(this.key, this.vault, s); }
    const n = await createVault(own, this.iter); await this.replaceAll(n.key, n.vault, s);
  }
  /** Verbundene Abgleichdatei (nur Chrome und Edge). null löst die Verbindung. */
  async file(h?: unknown): Promise<unknown> { if (h === undefined) return this.db.get('file'); await (h ? this.db.write({ file: h }) : this.db.write({}, ['file'])); return h; }
  async wipe() { await this.flush(); await this.db.clear(); this.key = null; this.vault = null; this.state = undefined as unknown as State; this.dirty.clear(); this.error = ''; this.phase = 'new'; this.emit(); }
}
