import { chromium } from 'playwright-core';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#2446a8"/><g transform="translate(2.5 0)"><path d="M37 28H60a11 11 0 010 22H46M60 50a11 11 0 010 22H37" fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round"/><circle cx="22" cy="28" r="6" fill="#4fd183"/><circle cx="31" cy="50" r="6" fill="#ffcb2e"/><circle cx="22" cy="72" r="6" fill="#ff7a6e"/></g></svg>`;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }), p = await b.newPage();
for (const s of [180, 192, 512]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<body style="margin:0">${svg}</body>`); await p.screenshot({ path: `public/icon-${s}.png` }); }
await (await import('node:fs/promises')).writeFile('public/icon.svg', svg.replace('width="100%" height="100%"', ''));
await b.close();
