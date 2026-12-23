// Screenshot harness for builders and critics.
// Usage: node tools/shot.mjs --url "index.html?demo=basic&scene=home" --out /tmp/shot.png [--wait 1500] [--script steps.json]
// steps.json: array of steps, run in order:
//   {"tap":[x,y]} | {"drag":[[x,y],[x,y],...]} | {"button":"id-or-label"} | {"wait":ms}
//   {"eval":"js expression using g = window.__game"} | {"shot":"/tmp/file.png"} | {"go":"scene"}
//   {"hours":N}  (advance the game clock by N hours)
// Prints console errors. Viewport is a phone (412x915 CSS px, DPR 2).
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') && a.push([v.slice(2), arr[i + 1]]), a), []));
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)), 'game');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(root, u === '/' ? 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(args.dpr || 2), hasTouch: true });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
const url = `http://localhost:${port}/${args.url || 'index.html?demo=basic&scene=home'}`;
await page.goto(url);
await page.waitForTimeout(Number(args.wait || 1200));
const steps = args.script ? JSON.parse(fs.existsSync(args.script) ? fs.readFileSync(args.script, 'utf8') : args.script) : [];
for (const s of steps) {
  if (s.tap) await page.evaluate(([x, y]) => window.__game.debug.tap(x, y), s.tap);
  else if (s.drag) await page.evaluate(pts => window.__game.debug.drag(pts), s.drag);
  else if (s.button) { const ok = await page.evaluate(id => window.__game.debug.pressButton(id), s.button); if (!ok) errors.push('button not found: ' + s.button); }
  else if (s.wait) await page.waitForTimeout(s.wait);
  else if (s.eval) console.log('eval:', JSON.stringify(await page.evaluate(code => { const g = window.__game; return eval(code); }, s.eval)));
  else if (s.go) await page.evaluate(n => window.__game.go(n), s.go);
  else if (s.hours) await page.evaluate(h => window.__game.debug.advanceHours(h), s.hours);
  else if (s.shot) { await page.screenshot({ path: s.shot }); console.log('saved', s.shot); }
  if (!s.wait && !s.shot) await page.waitForTimeout(120);
}
if (args.out) { await page.screenshot({ path: args.out }); console.log('saved', args.out); }
if (errors.length) console.log('CONSOLE ERRORS:\n' + errors.join('\n'));
await browser.close(); server.close();
