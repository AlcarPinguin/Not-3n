// Update-Funktion: Der Service Worker hält die App offline vor. Liegt auf dem Server eine neue Version,
// wird sie im Hintergrund geladen und erst nach Zustimmung aktiviert.
let reg: ServiceWorkerRegistration | null = null;
let onReady: () => void = () => {};
let reload = false;

export async function initUpdates(ready: () => void) {
  onReady = ready;
  if (__DEMO__ || import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reload) location.reload(); });
  reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
  const watch = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) onReady(); });
  if (reg.waiting && navigator.serviceWorker.controller) onReady();
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg!.installing));
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 3_600_000) { last = Date.now(); reg!.update().catch(() => {}); } });
}
export async function checkUpdate(): Promise<'new' | 'current' | 'offline' | 'none'> {
  if (!reg) return 'none';
  try { await reg.update(); } catch { return 'offline'; }
  const w = reg.installing;
  if (w) await new Promise<void>(ok => { w.addEventListener('statechange', () => { if (w.state !== 'installing') ok(); }); });
  return reg.waiting ? 'new' : 'current';
}
export function applyUpdate() { reload = true; reg?.waiting?.postMessage('activate'); }
