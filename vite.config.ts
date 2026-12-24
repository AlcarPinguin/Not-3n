import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version as string;
/** CHANGELOG.md ist die einzige Quelle für den Änderungsverlauf in der App. Fehlt ein Eintrag zur aktuellen Version, bricht der Build ab. */
const changes = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).slice(1).map(b => {
  const [head, ...l] = b.trim().split('\n'), m = /^(\d+\.\d+\.\d+) \((\d\d\.\d\d\.\d{4})\)$/.exec(head!); if (!m) throw new Error(`CHANGELOG.md: „${head}“ passt nicht zum Muster „1.2.3 (24.12.2026)“.`);
  return { v: m[1]!, d: m[2]!, l: l.filter(x => x.startsWith('- ')).map(x => x.slice(2).trim()) };
});
if (changes[0]?.v !== version || !changes[0].l.length) throw new Error(`CHANGELOG.md: Der oberste Eintrag muss Version ${version} beschreiben.`);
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
    define: { __DEMO__: JSON.stringify(demo), __VERSION__: JSON.stringify(version), __CHANGES__: JSON.stringify(changes) },
    resolve: { alias: { html2canvas: stub, dompurify: stub, canvg: stub } },
    plugins: [preact(), demo ? [viteSingleFile(), { name: 'csp', transformIndexHtml: (h: string) => h.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '').replace('<title>Not-3n</title>', '<title>Not-3n Vorschau</title>\n<meta name="claude:search" content="Klickbare Vorschau einer Notenverwaltung für Lehrkräfte auf dem iPad, mit erfundenen Namen. Kursreiter, Stundenansicht mit Anwesenheit, Material und Note, Quartals- und Halbjahresübersicht, Arbeiten, Detailbericht, Beratungsbogen und Rückmeldebogen. Digitales Notenbuch, speichert nichts.">').replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, '') }] : serviceWorker()],
    build: { outDir: demo ? 'dist-demo' : 'dist', target: 'safari15.4', assetsInlineLimit: demo ? 1e8 : 0, chunkSizeWarningLimit: 900, copyPublicDir: !demo },
  };
});
