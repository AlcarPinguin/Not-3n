import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
const stub = fileURLToPath(new URL('./src/stub.ts', import.meta.url));

/** Schreibt sw.js mit Dateiliste und Prüfsumme. Ändert sich eine Datei, erkennt das iPad eine neue Version. */
function serviceWorker(): Plugin {
  return { name: 'sw', apply: 'build', closeBundle() {
    const dir = 'dist', files = (readdirSync(dir, { recursive: true, withFileTypes: true }))
      .filter(f => f.isFile() && f.name !== 'sw.js').map(f => join(f.parentPath, f.name).slice(dir.length + 1).replaceAll('\\', '/')).sort();
    const h = createHash('sha256'); for (const f of files) h.update(f).update(readFileSync(join(dir, f)));
    const src = readFileSync('src/sw.js', 'utf8').replace('__CACHE__', `noten-${version}-${h.digest('hex').slice(0, 12)}`).replace('__FILES__', JSON.stringify(files));
    writeFileSync(join(dir, 'sw.js'), src);
  } };
}
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: './',
    define: { __DEMO__: JSON.stringify(demo), __VERSION__: JSON.stringify(version) },
    resolve: { alias: { html2canvas: stub, dompurify: stub, canvg: stub } },
    plugins: [preact(), demo ? [viteSingleFile(), { name: 'csp', transformIndexHtml: (h: string) => h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '').replace('<title>Not-3n</title>', '<title>Not-3n Vorschau</title>\n<meta name="claude:search" content="Klickbare Vorschau einer Notenverwaltung für Lehrkräfte auf dem iPad, mit erfundenen Namen. Kursreiter, Stundenansicht mit Anwesenheit, Material und Note, Quartals- und Halbjahresübersicht, Arbeiten, Detailbericht, Beratungsbogen und Rückmeldebogen. Digitales Notenbuch, speichert nichts.">').replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '') }] : serviceWorker()],
    build: { outDir: demo ? 'dist-demo' : 'dist', target: 'safari15.4', assetsInlineLimit: demo ? 1e8 : 0, chunkSizeWarningLimit: 900, copyPublicDir: !demo },
  };
});
