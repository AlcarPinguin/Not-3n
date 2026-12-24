import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import './style.css';
import { Store } from './lib/store';
import { idb, memory } from './lib/db';
import { quarterOf, today, yearCfg, type Half, type Quarter } from './lib/model';
import { applyUpdate, initUpdates } from './lib/update';
import { currentCourse } from './lib/plan';
import type { Period } from './lib/grades';
import { Ctx, Icon, Overlays, Seg, useStore } from './ui/base';
import { Install, Locked, Setup } from './ui/gate';
import { LessonView } from './ui/lesson';
import { HalfView, QuarterView, ReportSheet } from './ui/overview';
import { ExamsView } from './ui/exams';
import { CourseView, NewCourse } from './ui/course';
import { SyncSheet, autoSync, refreshPlan } from './ui/sync';
import { News } from './ui/news';
import { PlanSheet } from './ui/plan';
import { Settings, useBackup } from './ui/settings';

const store = new Store(__DEMO__ ? memory() : idb());
type View = 'stunde' | 'quartal' | 'halbjahr' | 'arbeiten' | 'kurs';

function Main() {
  const s = useStore(), g = s.state.settings, courses = s.state.courses.filter(c => c.year === g.year);
  const [cid, setCid] = useState(() => currentCourse(g, g.year, today(), new Date().toTimeString().slice(0, 5)) ?? courses[0]?.id ?? ''), [view, setView] = useState<View>('stunde'), [les, setLes] = useState<string | null>(null), [exam, setExam] = useState<string | null>(null);
  const [add, setAdd] = useState(false), [set, setSet] = useState(false), [plan, setPlan] = useState(false), [sync, setSync] = useState(false), [upd, setUpd] = useState(false), [later, setLater] = useState(false), tabs = useRef<HTMLDivElement>(null), backup = useBackup();
  const [q, setQ] = useState<Quarter>(() => quarterOf(today(), yearCfg(g, g.year))), [h, setH] = useState<Half>(q <= 2 ? 1 : 2), [out, setOut] = useState<{ p: Period; sid?: string } | null>(null);
  const c = courses.find(x => x.id === cid) ?? courses[0];
  useEffect(() => { updateReady = () => setUpd(true); if (isReady) setUpd(true); }, []);
  useEffect(() => { tabs.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }, [c?.id]);

  // Spalten aus dem Stundenplan bis heute anlegen, auch wenn die App über Mitternacht offen bleibt
  useEffect(() => {
    if (plan) return;
    const sync = () => { if (s.phase !== 'open' || document.hidden) return; refreshPlan(s); };
    sync(); const t = setInterval(sync, 60_000); document.addEventListener('visibilitychange', sync);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', sync); };
  }, [plan]);

  useEffect(() => { void autoSync(s); }, []);
  // Im App-Umschalter und Hintergrund keine Namen zeigen
  useEffect(() => { const f = () => document.documentElement.classList.toggle('away', document.hidden); const on = () => document.documentElement.classList.add('away'), off = () => document.documentElement.classList.remove('away'); document.addEventListener('visibilitychange', f); addEventListener('pagehide', on); addEventListener('pageshow', off); return () => { off(); document.removeEventListener('visibilitychange', f); removeEventListener('pagehide', on); removeEventListener('pageshow', off); }; }, []);

  // Sperre nach Untätigkeit und nach langer Zeit im Hintergrund
  useEffect(() => {
    let last = Date.now();
    const lim = () => s.state.settings.lockMin * 60_000;
    const lock = () => { dispatchEvent(new Event('app-commit')); void s.lock(); };
    // Auf dem iPad verliert ein Textfeld beim Tippen auf eine Taste den Fokus nicht: Eingabe hier übernehmen
    const act = (e: Event) => { last = Date.now(); if (e.type === 'pointerdown' && (e.target as Element).closest?.('button')) dispatchEvent(new Event('app-commit')); };
    const vis = () => { if (document.hidden) { dispatchEvent(new Event('app-commit')); void s.flush(); } else if (Date.now() - last > lim()) lock(); };
    const t = __DEMO__ ? 0 : setInterval(() => { if (Date.now() - last > lim()) lock(); }, 10_000);
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, act, true);
    if (!__DEMO__) document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); for (const e of ['pointerdown', 'keydown']) removeEventListener(e, act, true); document.removeEventListener('visibilitychange', vis); };
  }, []);

  const pick = (id: string) => { setCid(id); setLes(null); setExam(null); };
  const days = g.lastBackup ? (Date.parse(today()) - Date.parse(g.lastBackup)) / 864e5 : Infinity;
  const remind = !__DEMO__ && !later && days > 7 && courses.some(x => x.lessons.length || x.exams.length);
  return <div class="app">
    <header class="top">
      <div class="tabs" ref={tabs} role="group" aria-label="Kurse">{courses.map(x => <button key={x.id} aria-current={x === c} onClick={() => pick(x.id)}><b>{x.name}</b>{x.subject && <small>{x.subject}</small>}</button>)}<button class="add" aria-label="Neuer Kurs" onClick={() => setAdd(true)}><Icon n="plus" /></button></div>
      {!!c?.students.length && <button class="btn out" aria-label="Ausgeben" onClick={() => setOut({ p: view === 'halbjahr' ? `h${h}` : `q${q}` })}><Icon n="share" /><span>Ausgeben</span></button>}
      {!__DEMO__ && <button class="icon" aria-label="Sperren" onClick={() => { dispatchEvent(new Event('app-commit')); void s.lock(); }}><Icon n="lock" /></button>}
      <button class="icon" aria-label="Einstellungen" onClick={() => setSet(true)}><Icon n="gear" /></button>
    </header>
    <main class="sheet-main">
      {__DEMO__ && <p class="banner">Vorschau mit erfundenen Namen. Hier wird nichts gespeichert, bitte keine echten Daten eingeben.</p>}
      {s.error && <p class="banner bad" role="alert">{s.error} <button class="link" onClick={() => s.flush()}>Erneut versuchen</button></p>}
      {upd && <p class="banner">Eine neue Version ist bereit. <button class="link" onClick={async () => { dispatchEvent(new Event('app-commit')); await s.flush(); if (!s.error) applyUpdate(); }}>Jetzt aktualisieren</button></p>}
      {remind && <p class="banner">{days === Infinity ? 'Noch keine Sicherung.' : `Die letzte Sicherung ist ${Math.floor(days)} Tage alt.`} <button class="link" onClick={backup}>Jetzt sichern</button> <button class="link" onClick={() => setLater(true)}>Später</button></p>}
      {!c ? <div class="empty"><h2>Schuljahr {g.year}</h2><p>Lege deinen ersten Kurs an. Danach importierst du die Klassenliste.</p><button class="btn main" onClick={() => setAdd(true)}><Icon n="plus" s={20} />Neuer Kurs</button></div> : <>
        <nav><Seg label="Ansicht" value={view} on={v => { setView(v); setExam(null); }} opts={[['stunde', 'Stunde'], ['quartal', 'Quartal'], ['halbjahr', 'Halbjahr'], ['arbeiten', 'Arbeiten'], ['kurs', 'Kurs']]} /></nav>
        <div key={c.id + view} class="view">
          {view === 'stunde' && <LessonView c={c} sel={les} setSel={setLes} goto={v => setView(v as View)} plan={() => setPlan(true)} />}
          {view === 'quartal' && <QuarterView c={c} q={q} setQ={setQ} openLesson={id => { setLes(id); setView('stunde'); }} openExam={id => { setExam(id); setView('arbeiten'); }} />}
          {view === 'halbjahr' && <HalfView c={c} h={h} setH={setH} output={sid => setOut({ p: `h${h}`, sid })} />}
          {view === 'arbeiten' && <ExamsView c={c} sel={exam} setSel={setExam} />}
          {view === 'kurs' && <CourseView c={c} gone={() => { setCid(''); setView('stunde'); }} />}
        </div></>}
    </main>
    <News />
    {sync && <SyncSheet close={() => setSync(false)} />}
    {plan && <PlanSheet close={() => setPlan(false)} />}
    {out && c && <ReportSheet c={c} start={out.p} sid={out.sid} close={() => setOut(null)} />}
    {add && <NewCourse close={() => setAdd(false)} done={x => { setAdd(false); pick(x.id); setView('kurs'); }} />}
    {set && <Settings update={upd} plan={() => { setSet(false); setPlan(true); }} sync={() => { setSet(false); setSync(true); }} close={() => setSet(false)} setYear={y => { s.edit(x => { x.settings.year = y; }); setCid(''); setLes(null); setExam(null); }} />}
  </div>;
}

let isReady = false, updateReady = () => {};
function Root() {
  const s = useStore(), [skip, setSkip] = useState(false);
  const pad = navigator.maxTouchPoints > 1 && /Mac|iP(ad|hone)/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent);
  const alone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  if (!__DEMO__ && pad && !alone && !skip) return <Install skip={() => setSkip(true)} />;
  return <>{s.phase === 'new' && <Setup />}{s.phase === 'locked' && <Locked />}{s.phase === 'open' && <Main />}<Overlays /></>;
}
async function start() {
  // Nicht in fremde Seiten einbetten lassen (GitHub Pages kann das nicht per Kopfzeile verbieten)
  if (!__DEMO__ && window.top !== window.self) { document.getElementById('app')!.textContent = 'Bitte öffne Not-3n direkt.'; return; }
  render(<Ctx.Provider value={store}><Root /></Ctx.Provider>, document.getElementById('app')!);
  if (__DEMO__) { const { demo } = await import('./demo'); await store.setup('vorschau', demo()); return; }
  void navigator.storage?.persist?.();
  try { await store.init(); }
  catch (e) { console.error(e); document.getElementById('app')!.textContent = 'Der lokale Speicher ist nicht verfügbar. Schließe die App und öffne sie neu.'; return; }
  await initUpdates(() => { isReady = true; updateReady(); }).catch(console.error);
}
void start();
