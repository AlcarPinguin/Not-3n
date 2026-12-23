export interface Backend {
  get(k: string): Promise<unknown>;
  keys(): Promise<string[]>;
  /** alles oder nichts */
  write(put: Record<string, unknown>, del?: string[]): Promise<void>;
  clear(): Promise<void>;
}
const NAME = 'notenbuch';
const req = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export function idb(): Backend {
  let p: Promise<IDBDatabase> | null = null;
  const open = () => (p ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => {
      // iPadOS kann die Verbindung im Hintergrund schließen: dann beim nächsten Zugriff neu öffnen
      r.result.onclose = () => { p = null; };
      ok(r.result);
    };
    r.onerror = () => { p = null; no(r.error); };
  }));
  const tx = async (mode: IDBTransactionMode) => {
    try { return (await open()).transaction('kv', mode, mode === 'readwrite' ? { durability: 'strict' } : undefined); }
    catch { p = null; return (await open()).transaction('kv', mode); }
  };
  const done = (t: IDBTransaction) => new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
  return {
    get: async k => req((await tx('readonly')).objectStore('kv').get(k)),
    keys: async () => (await req((await tx('readonly')).objectStore('kv').getAllKeys())) as string[],
    write: async (put, del = []) => {
      const t = await tx('readwrite'), s = t.objectStore('kv'), d = done(t);
      for (const k of del) s.delete(k);
      for (const k in put) s.put(put[k], k);
      return d;
    },
    clear: async () => { const t = await tx('readwrite'), d = done(t); t.objectStore('kv').clear(); return d; },
  };
}
/** Nur für Vorschau und Tests: nichts wird gespeichert. */
export function memory(): Backend {
  const m = new Map<string, unknown>();
  return {
    get: async k => m.get(k), keys: async () => [...m.keys()],
    write: async (put, del = []) => { del.forEach(k => m.delete(k)); for (const k in put) m.set(k, structuredClone(put[k])); },
    clear: async () => m.clear(),
  };
}
