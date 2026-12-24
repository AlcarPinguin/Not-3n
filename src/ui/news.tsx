import { useState } from 'preact/hooks';
import { Sheet, useStore } from './base';

const num = (v: string) => v.split('.').reduce((a, x) => a * 1000 + Number(x), 0);
const List = ({ l }: { l: typeof __CHANGES__ }) => <>{l.map(c => <section key={c.v}><h3>Version {c.v} <small>{c.d}</small></h3><ul class="news">{c.l.map(x => <li key={x}>{x}</li>)}</ul></section>)}</>;

/** Nach einem Update einmal je Gerät: alle Änderungen seit der zuletzt gezeigten Version */
export function News() {
  const s = useStore(), [l] = useState(() => { const seen = num(s.state.settings.seenV ?? '1.5.1'); return __CHANGES__.filter(c => num(c.v) > seen); });
  if (!l.length || s.state.settings.seenV === __VERSION__) return null;
  const close = () => s.edit(x => { x.settings.seenV = __VERSION__; });
  return <Sheet title="Das ist neu" close={close} foot={<button class="btn main" onClick={close}>Verstanden</button>}><List l={l} /></Sheet>;
}
export const History = ({ close }: { close: () => void }) => <Sheet title="Änderungsverlauf" close={close}><List l={__CHANGES__} /></Sheet>;
