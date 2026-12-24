import { writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
const [out = 'Not-3n_Beispieldaten.json', day = '2026-12-24', code = 'Kreide und Tafel'] = process.argv.slice(2);
const v = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
const { json, st } = await (await v.ssrLoadModule('/scripts/beispiel.ts')).beispiel(code, day);
await writeFile(out, json); await v.close();
for (const c of st.courses) console.log(c.year, c.name, c.subject, c.students.length, 'Personen', c.lessons.length, 'Stunden', c.lessons.filter(l => l.plan).length, 'leer', c.exams.length, 'Arbeiten', Object.keys(c.finals).length, 'mit festen Noten', c.lessons.at(-1)?.date ?? '');
