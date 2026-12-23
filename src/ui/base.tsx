import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'preact/hooks';
import type { Store } from '../lib/store';
import { isDate } from '../lib/model';

export const Ctx = createContext<Store>(null as unknown as Store);
export function useStore() {
  const s = useContext(Ctx), [, f] = useReducer((n: number) => n + 1, 0);
  // vor dem ersten Zeichnen abonnieren, sonst geht eine Meldung aus dem Start verloren und die App bleibt leer
  useLayoutEffect(() => s.sub(() => f(undefined as never)), [s]);
  return s;
}

const P: Record<string, string> = {
  check: 'M5 12.5l4.5 4.5L19 7.5', clock: 'M12 7v5l3.5 2M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17z', x: 'M6.5 6.5l11 11M17.5 6.5l-11 11', plus: 'M12 5v14M5 12h14',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', kit: 'M13 3.5H5A1.8 1.8 0 003.2 5.3v13.4A1.8 1.8 0 005 20.5h8zM3.2 18.7A1.8 1.8 0 015 17h8M6.6 7.5h3.2M17 8.3l2-4.6 2 4.6v12.2h-4zM17 8.3h4M17 17.3h4', share: 'M12 15V4M8 7.5L12 3.5l4 4M6 11.5v8h12v-8',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7', left: 'M14.5 6l-6 6 6 6', right: 'M9.5 6l6 6-6 6', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', down: 'M6 9.5l6 6 6-6', edit: 'M5 19l1-4L16 5l3 3L9 18z', page: 'M7 3.5h7l4 4v13H7zM10 12h5M10 16h5',
};
export const Icon = ({ n, s = 22 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
);

/** Die 3 im Namen: drei Zeilen einer Klassenliste mit den Farben der Anwesenheit. */
export const Three = () => <svg class="three" viewBox="15 17 65 66" aria-hidden="true"><path d="M37 28H60a11 11 0 010 22H46M60 50a11 11 0 010 22H37" fill="none" stroke="currentColor" stroke-width="9.5" stroke-linecap="round" /><circle cx="22" cy="28" r="6" fill="#1e7d48" /><circle cx="31" cy="50" r="6" fill="#f4bd1c" /><circle cx="22" cy="72" r="6" fill="#c8302a" /></svg>;
export const Logo = () => <span class="logo" role="img" aria-label="Not-3n"><span aria-hidden="true">Not-</span><Three /><span aria-hidden="true">n</span></span>;

export function Seg<T extends string | number>({ value, opts, on, label }: { value: T; opts: [T, string][]; on: (v: T) => void; label: string }) {
  return <div class="seg" role="group" aria-label={label}>{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => on(v)}>{l}</button>)}</div>;
}
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ComponentChildren }) => (
  <label class="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);
export const Switch = ({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (b: boolean) => void }) => (
  <button type="button" class="switch" role="switch" aria-checked={on} onClick={() => set(!on)}><span><b>{label}</b>{hint && <small>{hint}</small>}</span><i /></button>
);
/** Textfeld, das erst beim Verlassen (oder Enter) speichert. */
export function Text({ value, on, area, ...p }: { value: string; on: (v: string) => void; area?: boolean } & { maxLength?: number; placeholder?: string }) {
  const [v, set] = useState(value), last = useRef({ v, on, value }), seen = useRef(value);
  last.current = { v, on, value };
  useEffect(() => { if (seen.current !== value) { seen.current = value; set(value); } }, [value]);
  const commit = () => { const c = last.current; if (c.v !== c.value) c.on(c.v); };
  useEffect(() => commit, []); // auch beim Schließen nichts verlieren
  useEffect(() => { const h = () => commit(); addEventListener('app-commit', h); return () => removeEventListener('app-commit', h); }, []);
  const q = { value: v, onInput: (e: Event) => set((e.currentTarget as HTMLInputElement).value), onBlur: commit, autocomplete: 'off' };
  return area ? <textarea rows={5} {...(p as object)} {...q} /> : <input {...p} {...q} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

/** Datumsfeld, das bei leerer oder ungültiger Eingabe (iPad: „Zurücksetzen“) wieder den gültigen Wert zeigt. */
export const DateIn = ({ value, on }: { value: string; on: (v: string) => void }) => (
  <input type="date" value={value} onChange={e => { const t = e.currentTarget; if (isDate(t.value)) on(t.value); else t.value = value; }} />
);

export function Sheet({ title, close, children, foot, wide }: { title: string; close: () => void; children: ComponentChildren; foot?: ComponentChildren; wide?: boolean }) {
  const r = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => { const d = r.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={r} class={wide ? 'sheet wide' : 'sheet'} aria-label={title} onCancel={e => { e.preventDefault(); close(); }} onClick={e => { if (e.target === r.current) close(); }}>
      <div class="sheet-in">
        <header><h2>{title}</h2><button type="button" class="icon" aria-label="Schließen" onClick={close}><Icon n="x" /></button></header>
        <div class="sheet-body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </dialog>
  );
}

interface Ask { title: string; text: string; ok: string; danger?: boolean; done: (b: boolean) => void }
let setAsk: (a: Ask | null) => void = () => {}, setToast: (t: { msg: string; undo?: () => void } | null) => void = () => {};
export const ask = (title: string, text: string, ok: string, danger = false) => new Promise<boolean>(done => setAsk({ title, text, ok, danger, done }));
export const toast = (msg: string, undo?: () => void) => setToast({ msg, undo });
export function Overlays() {
  const s = useStore(), open = s.phase === 'open';
  const [a, sa] = useState<Ask | null>(null), [t, st] = useState<{ msg: string; undo?: () => void } | null>(null);
  setAsk = sa; setToast = st;
  useEffect(() => { if (!t) return; const h = setTimeout(() => st(null), t.undo ? 7000 : 3500); return () => clearTimeout(h); }, [t]);
  // Rückfragen und Hinweise enthalten Namen: beim Sperren sofort schließen
  useLayoutEffect(() => { if (open) return; st(null); sa(o => { o?.done(false); return null; }); }, [open]);
  const end = (b: boolean) => { a?.done(b); sa(null); };
  return <>
    {a && <Sheet key={a.title} title={a.title} close={() => end(false)} foot={<><button class="btn" onClick={() => end(false)}>Abbrechen</button><button class={a.danger ? 'btn danger' : 'btn main'} onClick={() => end(true)}>{a.ok}</button></>}><p>{a.text}</p></Sheet>}
    <div class="toast-wrap" role="status">{t && <div class="toast">{t.msg}{t.undo && <button onClick={() => { t.undo!(); st(null); }}>Rückgängig</button>}</div>}</div>
  </>;
}
