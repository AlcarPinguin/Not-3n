import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { WrongCode, readBackup, weak } from '../lib/crypto';
import { Field, Logo, useStore } from './base';

export const MIN = 8;
const Card = ({ children }: { children: ComponentChildren }) => <main class="gate"><div>{children}</div></main>;

export function Restore({ done }: { done?: () => void }) {
  const s = useStore(), f = useRef<HTMLInputElement>(null), [txt, setTxt] = useState<{ t: string; n: string } | null>(null), [code, setCode] = useState(''), [own, setOwn] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e: Event) => { e.preventDefault(); const w = first ? weak(own, MIN) : null; if (w) return setErr(`Code für dieses Gerät: ${w}`); setBusy(true); setErr(''); try { await s.restore(txt!.t, code, first ? own : undefined); done?.(); } catch (x) { setErr((x as Error).message); } setBusy(false); };
  let sync = false; try { sync = !!txt && readBackup(txt.t).sync; } catch { /* Meldung kommt beim Einspielen */ }
  const first = sync && s.phase === 'new';
  return <form onSubmit={go}>
    <input ref={f} type="file" accept=".json,application/json" hidden onChange={async e => { const x = e.currentTarget.files?.[0]; if (x) setTxt({ t: await x.text(), n: x.name }); }} />
    <button type="button" class="btn" onClick={() => f.current!.click()}>{txt ? txt.n : 'Datei wählen'}</button>
    {txt && <Field label={sync ? 'Passwort dieser Datei' : 'Code dieser Datei'}><input type="password" autocomplete="current-password" value={code} onInput={e => setCode(e.currentTarget.value)} /></Field>}
    {first && <Field label="Neuer Code für dieses Gerät" hint="Damit öffnest du die App hier. Er darf anders sein als auf deinen anderen Geräten."><input type="password" autocomplete="new-password" value={own} onInput={e => setOwn(e.currentTarget.value)} /></Field>}
    {err && <p class="err" role="alert">{err}</p>}
    {txt && <button class="btn main" disabled={busy || !code || (first && !own)}>{busy ? 'Wird geöffnet …' : 'Einspielen'}</button>}
  </form>;
}
/** Safari und die App auf dem Home-Bildschirm haben getrennte Speicher. Deshalb erst installieren, dann Daten eingeben. */
export function Install({ skip }: { skip: () => void }) {
  return <Card><img src="./icon-180.png" width={72} height={72} alt="" /><h1><Logo /> auf den Home-Bildschirm legen</h1>
    <ol><li>Tippe in Safari auf <b>Teilen</b> (Quadrat mit Pfeil nach oben).</li><li>Wähle <b>Zum Home-Bildschirm</b>. Falls ein Schalter „Als Web-App öffnen“ erscheint, lass ihn an.</li><li>Tippe auf <b>Hinzufügen</b> und öffne „Not-3n“ vom Home-Bildschirm.</li></ol>
    <p class="muted">Gib Noten nur in der App auf dem Home-Bildschirm ein. Safari speichert getrennt davon und kann Daten nach einiger Zeit löschen.</p><button class="btn" onClick={skip}>Nur im Browser ansehen</button></Card>;
}
export function Setup() {
  const s = useStore(), [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState(false);
  const go = async (e: Event) => {
    e.preventDefault();
    const w = weak(a, MIN); if (w) return setErr(w);
    if (a !== b) return setErr('Die beiden Codes stimmen nicht überein.');
    setBusy(true); try { await s.setup(a); } catch (x) { console.error(x); setErr('Der Speicher ist nicht verfügbar. Ist der private Modus aktiv?'); setBusy(false); }
  };
  if (res) return <Card><h1>Daten übernehmen</h1><p>Wähle die Abgleichdatei deines anderen Geräts oder eine Sicherung. Bei einer Sicherung gilt danach hier derselbe Code.</p><Restore /><button class="link" onClick={() => setRes(false)}>Zurück</button></Card>;
  return <Card><p class="logo-xl"><Logo /></p><h1>Code festlegen</h1><p>Mit diesem Code werden alle Noten auf diesem Gerät verschlüsselt. Ein kurzer Satz ist sicherer als eine Zahl.</p>
    <form onSubmit={go}><Field label="Code"><input type="password" autocomplete="new-password" value={a} onInput={e => setA(e.currentTarget.value)} /></Field><Field label="Code wiederholen"><input type="password" autocomplete="new-password" value={b} onInput={e => setB(e.currentTarget.value)} /></Field>
      {err && <p class="err" role="alert">{err}</p>}<p class="warn">Merke ihn dir gut. Niemand kann ihn zurücksetzen, ohne Code sind die Daten verloren.</p><button class="btn main" disabled={busy}>{busy ? 'Wird eingerichtet …' : 'App einrichten'}</button></form>
    <button class="link" onClick={() => setRes(true)}>Daten von einem anderen Gerät oder einer Sicherung</button></Card>;
}
export function Locked() {
  const s = useStore(), [a, setA] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), n = useRef(0), i = useRef<HTMLInputElement>(null);
  useEffect(() => i.current?.focus(), []);
  const go = async (e: Event) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await s.unlock(a); return; }
    catch (x) {
      if (x instanceof WrongCode) { n.current++; if (n.current > 3) await new Promise(r => setTimeout(r, Math.min(30, 2 ** (n.current - 3)) * 1000)); setErr(x.message); }
      else { console.error(x); setErr(`Die Daten konnten nicht geöffnet werden. ${(x as Error).message}`); }
    }
    setBusy(false); setA(''); i.current?.focus();
  };
  return <Card><h1 class="logo-xl"><Logo /></h1><form onSubmit={go}><Field label="Code"><input ref={i} type="password" autocomplete="current-password" value={a} onInput={e => setA(e.currentTarget.value)} /></Field>{err && <p class="err" role="alert">{err}</p>}<button class="btn main" disabled={busy || !a}>{busy ? 'Wird geöffnet …' : 'Öffnen'}</button></form><small>Version {__VERSION__}</small></Card>;
}
