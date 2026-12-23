import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Note } from '../lib/model';
import { choices, isEmpty, reason } from '../lib/reasons';
import { Field, Icon, Text } from './base';

/** Begründung auswählen und eigenen Text schreiben. Leer wird zu undefined. */
export function NoteEdit({ note, grade, on }: { note?: Note; grade: number; on: (n?: Note) => void }) {
  const set = (n: Note) => { const v: Note = { ...(n.r?.length ? { r: n.r } : {}), ...(n.t ? { t: n.t } : {}) }; on(isEmpty(v) ? undefined : v); }, r = note?.r ?? [];
  return <div class="note">
    <select aria-label="Begründung auswählen" value="" onChange={e => { const v = e.currentTarget.value; e.currentTarget.value = ''; if (v && !r.includes(v)) set({ ...note, r: [...r, v] }); }}>
      <option value="">{r.length ? 'Weitere Begründung wählen' : 'Begründung wählen'}</option>
      {choices(grade).map(([g, l]) => <optgroup key={g} label={g}>{l.filter(x => !r.includes(x.id)).map(x => <option key={x.id} value={x.id}>{x.text}</option>)}</optgroup>)}
    </select>
    {!!r.length && <ul class="chips">{r.map(i => <li key={i}><button aria-label={`${reason(i)?.text} entfernen`} onClick={() => set({ ...note, r: r.filter(x => x !== i) })}>{reason(i)?.text}<Icon n="x" s={16} /></button></li>)}</ul>}
    <Field label="Eigener Kommentar"><Text value={note?.t ?? ''} maxLength={300} placeholder="freiwillig" on={v => set({ ...note, t: v.trim() })} /></Field>
  </div>;
}
/** Kleines Fenster am unteren Rand. Es sperrt die Liste nicht, die nächste Note lässt sich sofort antippen. */
export function NotePop({ title, close, foot, children }: { title: string; close: () => void; foot?: ComponentChildren; children: ComponentChildren }) {
  const [up, setUp] = useState(0);
  // über der Bildschirmtastatur bleiben
  useEffect(() => { const v = window.visualViewport; if (!v) return; const f = () => setUp(Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))); v.addEventListener('resize', f); v.addEventListener('scroll', f); return () => { v.removeEventListener('resize', f); v.removeEventListener('scroll', f); }; }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return <div class="pop" role="dialog" aria-label={title} style={up > 60 ? { bottom: `${up}px` } : undefined}><div class="pop-h"><b>{title}</b><span class="btns">{foot}<button class="btn small main" onClick={close}>Fertig</button></span></div>{children}</div>;
}
