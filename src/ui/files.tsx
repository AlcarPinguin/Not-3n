import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Course } from '../lib/model';
import { pseudonymize } from '../lib/model';
import { Seg, Sheet, toast } from './base';

/** Übergibt eine Datei an das iPad-Teilen-Menü (Dateien, Drucken, AirDrop), sonst als Download. */
export async function deliver(blob: Blob, name: string): Promise<'done' | 'cancel' | 'retry'> {
  if (__DEMO__) {
    // Die Vorschau läuft in einem Rahmen ohne eigene Downloads
    const cl = (window as unknown as { claude?: { use(n: string): Promise<{ save(o: { filename: string; data: Blob }): Promise<unknown> } | null> } }).claude;
    if (cl) {
      const dl = await cl.use('downloads');
      if (!dl) { toast('Dateien lassen sich in dieser Vorschau nicht ausgeben.'); return 'cancel'; }
      try { await dl.save({ filename: name, data: blob }); return 'done'; } catch { return 'cancel'; }
    }
  }
  const file = new File([blob], name, { type: blob.type });
  const touch = navigator.maxTouchPoints > 1;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'done'; }
    catch (e) { const n = (e as Error).name; if (n === 'AbortError') return 'cancel'; if (n === 'NotAllowedError') return 'retry'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'done';
}
export const csvBlob = (s: string) => new Blob([s], { type: 'text/csv;charset=utf-8' });
/** Nur ASCII, damit Schulserver und ältere Programme mit den Namen zurechtkommen. */
export const fileName = (...p: string[]) => p.join(' ').replace(/[äöüÄÖÜß]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' })[c]!)
  .normalize('NFD').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '_');

export interface Out { label: string; ext: 'pdf' | 'csv'; make: (c: Course) => Blob | Promise<Blob>; name: string | ((c: Course) => string) }
/** Fragt vor jeder Ausgabe, ob Klarnamen oder Kürzel verwendet werden. */
export function ExportSheet({ course, title, outs, close, start = 'code', children }: { start?: 'name' | 'code'; children?: ComponentChildren; course: Course; title: string; outs: Out[]; close: () => void }) {
  const [mode, setMode] = useState<'name' | 'code'>(start), [busy, setBusy] = useState(false), [ready, setReady] = useState<{ b: Blob; n: string } | null>(null);
  useEffect(() => { setMode(start); setReady(null); }, [start]);
  const eg = course.students[0], sig = outs.map(o => (typeof o.name === 'string' ? o.name : o.name(course)) + o.label).join();
  useEffect(() => setReady(null), [sig]);
  const give = async (b: Blob, n: string) => { const r = await deliver(b, n); if (r === 'retry') setReady({ b, n }); else { setReady(null); if (r === 'done') close(); } };
  const go = async (o: Out) => {
    setBusy(true);
    const k = mode === 'code' ? pseudonymize(course) : course;
    try { await give(await o.make(k), fileName((typeof o.name === 'string' ? o.name : o.name(k)) + (mode === 'code' ? ' Kürzel' : '')) + '.' + o.ext); }
    catch (e) { console.error(e); toast('Die Datei konnte nicht erstellt werden.'); }
    setBusy(false);
  };
  return (
    <Sheet wide={!!children} title={title} close={close} foot={ready
      ? <button class="btn main" onClick={() => give(ready.b, ready.n)}>Datei ist fertig: teilen oder sichern</button>
      : outs.map((o, i) => <button key={o.label} class={i ? 'btn' : 'btn main'} disabled={busy} onClick={() => go(o)}>{o.label}</button>)}>
      {children}
      <div class="field"><span>Namen in der Datei</span><Seg label="Namen in der Datei" value={mode} on={v => { setMode(v); setReady(null); }} opts={[['code', 'Zufälliges Kürzel'], ['name', 'Klarnamen']]} /></div>
      <p>{mode === 'code'
        ? <>Statt Namen steht ein Kürzel{eg && <>, zum Beispiel <b>{eg.code}</b></>}. Welches Kürzel zu wem gehört, siehst du nur in der App unter „Kurs“. Namen aus der Schülerliste werden auch in Bemerkungen ersetzt. Andere Angaben in Bemerkungen und Themen bleiben stehen.</>
        : 'Die Datei enthält die echten Namen und ist nicht verschlüsselt. Speichere sie nur dort, wo deine Schule es erlaubt.'}</p>
    </Sheet>
  );
}
