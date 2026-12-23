import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }), p = await b.newPage({ viewport: { width: 1200, height: 420 } });
await p.setContent(`<body style="margin:0;display:grid;place-items:center;height:100vh">${(await readFile('brand/logo.svg', 'utf8')).replace('<svg ', '<svg width="1100" ')}</body>`); await p.screenshot({ path: process.argv[2], omitBackground: false });
await b.close();
