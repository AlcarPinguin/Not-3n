import { useState } from 'preact/hooks';
import { fmtDate, isDate, today } from '../lib/model';
import { DAYS, NRW, isoWeek, raster, type Plan } from '../lib/plan';
import { DateIn, Field, Icon, Seg, Sheet, Switch, toast, useStore } from './base';

const span = (x: { from: string; to: string }) => fmtDate(x.from) + (x.to !== x.from ? ` bis ${fmtDate(x.to)}` : '');
/** Stundenplan: Kurs wählen, dann Felder antippen. Spalten entstehen beim Schließen und danach täglich. */
export function PlanSheet({ close }: { close: () => void }) {
  const s = useStore(), g = s.state.settings, year = g.year, cs = s.state.courses.filter(c => c.year === year), r = raster(g);
  const [brush, setBrush] = useState(cs[0]?.id ?? ''), [w, setW] = useState<'all' | '0' | '1'>('all'), [f, setF] = useState({ from: '', to: '', name: '' });
  const plan: Plan = g.plans?.[year] ?? { from: today(), slots: [] };
  const edit = (fn: (p: Plan) => void) => { s.edit(x => { x.settings.replan = true; fn(((x.settings.plans ??= {})[year] ??= plan)); }); };
  const at = (d: number, p: number) => plan.slots.filter(x => x.d === d && x.p === p && cs.some(c => c.id === x.c));
  const tap = (d: number, p: number) => {
    if (!brush) return;
    const wk = w === 'all' ? undefined : (Number(w) as 0 | 1);
    edit(pl => {
      const here = pl.slots.find(x => x.d === d && x.p === p && x.c === brush && x.w === wk);
      // Im Feld bleibt nur, was sich mit der neuen Eintragung nicht überschneidet
      pl.slots = pl.slots.filter(x => !(x.d === d && x.p === p && (brush === 'x' || x.w == null || wk == null || x.w === wk)));
      if (!here && brush !== 'x') pl.slots.push(wk == null ? { c: brush, d, p } : { c: brush, d, p, w: wk });
    });
  };
  const own = !!g.ownFree, same = (x: { from: string; to: string }) => NRW.some(n => n.from === x.from && n.to === x.to), free = (g.free ?? []).filter(x => own || !same(x)).sort((a, b) => (a.from < b.from ? -1 : 1)), missing = NRW.filter(n => !free.some(x => x.from === n.from && x.to === n.to));
  const setFree = (l: typeof free) => { s.edit(x => { x.settings.replan = true; x.settings.free = own ? l : [...(x.settings.free ?? []).filter(same), ...l]; }); };
  const add = () => { const to = f.to || f.from; if (!isDate(f.from) || !isDate(to) || to < f.from) return toast('Bitte prüfe die Daten.'); setFree([...free, { from: f.from, to, name: f.name.trim() || 'Unterrichtsfrei' }]); setF({ from: '', to: '', name: '' }); };
  const setTime = (i: number, k: 0 | 1, v: string) => { if (!/^\d\d:\d\d$/.test(v)) return; s.edit(x => { const l = raster(x.settings).map(t => [...t] as [string, string]); l[i]![k] = v; x.settings.raster = l; }); };
  return <Sheet wide title={`Stundenplan ${year}`} close={close} foot={<button class="btn main" onClick={close}>Fertig</button>}>
    {!cs.length ? <p>Lege zuerst deine Kurse an. Danach ordnest du sie hier den Stunden zu.</p> : <>
      <section><p>Wähle einen Kurs und tippe auf seine Stunden. Noch einmal tippen entfernt ihn wieder.</p>
        <div class="brush" role="group" aria-label="Kurs zum Eintragen">{cs.map(c => <button key={c.id} aria-pressed={brush === c.id} onClick={() => setBrush(c.id)}><b>{c.name}</b> {c.subject}</button>)}<button aria-pressed={brush === 'x'} onClick={() => setBrush('x')}>Leeren</button></div>
        <Seg label="Rhythmus" value={w} on={setW} opts={[['all', 'jede Woche'], ['0', 'gerade KW'], ['1', 'ungerade KW']]} />
        <table class="plan"><thead><tr><th><span class="sr">Stunde</span></th>{DAYS.map(d => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>{r.map(([a, b], i) => <tr key={i}><th><b>{i + 1}.</b><small>{a}<br />{b}</small></th>{DAYS.map((d, k) => { const h = at(k + 1, i + 1); return <td key={d}><button class={h.length ? 'on' : ''} aria-label={`${d}, ${i + 1}. Stunde: ${h.map(x => cs.find(c => c.id === x.c)!.name).join(' und ') || 'frei'}`} onClick={() => tap(k + 1, i + 1)}>{h.map(x => { const c = cs.find(z => z.id === x.c)!; return <span key={x.c + x.w} class={x.c === brush ? 'me' : ''}><b>{c.name}</b><small>{x.w == null ? c.subject : x.w ? 'ungerade' : 'gerade'}</small></span>; })}</button></td>; })}</tr>)}</tbody></table>
        <small>Diese Woche ist KW {isoWeek(today())}, also {isoWeek(today()) % 2 ? 'ungerade' : 'gerade'}.</small></section>
      <section><Field label="Plan gilt ab" hint="Ab diesem Datum legt die App Spalten an, auch rückwirkend. Wechselt dein Plan, stelle hier zuerst den ersten Tag des neuen Plans ein. Frühere Stunden bleiben dann unverändert."><DateIn value={plan.from} on={v => edit(p => { p.from = v; })} /></Field>
        <Switch label="Doppelstunde als eine Spalte" hint="Sonst bekommt jede Einzelstunde eine eigene Spalte." on={!g.split} set={b => { s.edit(x => { x.settings.replan = true; x.settings.split = !b; }); }} /></section></>}
    <section><h3>Ferien und freie Tage</h3><p>An diesen Tagen entstehen keine Spalten. Bundesweite Feiertage kennt die App schon.</p>
      <Switch label="Ferien NRW automatisch" hint="Bis Sommer 2028 hinterlegt. Ausschalten, wenn du andere Ferien hast." on={!own} set={b => s.edit(x => { x.settings.replan = true; x.settings.ownFree = !b; })} />
      {!own && <ul class="free">{NRW.filter(x => x.to >= today()).slice(0, 3).map(x => <li key={x.from + x.to}><span><b>{x.name}</b><small>{span(x)}</small></span></li>)}</ul>}
      {own && !!missing.length && <div class="btns"><button class="btn" onClick={() => setFree([...free, ...missing])}>Ferien NRW eintragen</button></div>}
      {!!free.length && <ul class="free">{free.map((x, i) => <li key={x.from + x.to + i}><span><b>{x.name}</b><small>{span(x)}</small></span><button class="icon" aria-label={`${x.name} entfernen`} onClick={() => setFree(free.filter(y => y !== x))}><Icon n="x" s={18} /></button></li>)}</ul>}
      <div class="two"><Field label="Von"><input type="date" value={f.from} onChange={e => setF({ ...f, from: e.currentTarget.value })} /></Field><Field label="Bis (leer für einen Tag)"><input type="date" value={f.to} onChange={e => setF({ ...f, to: e.currentTarget.value })} /></Field></div>
      <Field label="Bezeichnung"><input value={f.name} maxLength={40} placeholder="Beweglicher Ferientag" onInput={e => setF({ ...f, name: e.currentTarget.value })} /></Field><div class="btns"><button class="btn" disabled={!f.from} onClick={add}><Icon n="plus" s={20} />Freie Zeit eintragen</button></div></section>
    <section><details><summary>Unterrichtszeiten ändern</summary><div class="times">{r.map(([a, b], i) => <div key={i}><b>{i + 1}.</b><input type="time" aria-label={`${i + 1}. Stunde Beginn`} value={a} onChange={e => setTime(i, 0, e.currentTarget.value)} /><input type="time" aria-label={`${i + 1}. Stunde Ende`} value={b} onChange={e => setTime(i, 1, e.currentTarget.value)} /></div>)}</div></details></section>
  </Sheet>;
}
