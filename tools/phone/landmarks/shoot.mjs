// Captures in-game views of the phone landmarks from points along each track.
// node tools/phone/landmarks/shoot.mjs <dist> <survey.json> <outdir> [track,...] [query]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [dist, surveyFile, out, only, extra = ''] = process.argv.slice(2);
const survey = JSON.parse(fs.readFileSync(surveyFile, 'utf8'));
const byId = new Map(survey.landmarks.map((l) => [l.id, l]));
fs.mkdirSync(out, { recursive: true });

// [track, s, lookAt landmark | null (ahead), path]
const SHOTS = {
  'marina-night': [[60, null], [420, 'esplanade'], [1060, 'fullerton'], [1400, 'marina-bay-sands'], [2300, 'marina-bay-sands'], [2900, null], [3300, 'artscience-museum'], [3700, 'singapore-flyer'], [900, 'merlion'], [3250, 'helix-bridge']],
  'river-run': [[600, 'parkroyal-pickering'], [1300, null], [1600, 'uob-plaza'], [1000, 'old-hill-street-police-station'], [1750, 'ocbc-centre'], [1250, 'asian-civilisations-museum']],
  'skyline-glide': [[300, null], [1000, 'marina-one'], [1650, 'marina-bay-sands'], [2200, null], [2600, null], [3300, 'marina-bay-sands'], [4000, null], [2700, 'artscience-museum']],
  'supertree-loop': [[50, 'flower-dome-cloud-forest'], [500, 'supertrees'], [700, null], [1100, 'marina-bay-sands'], [200, null, 1], [260, null, 1]],
  'chinatown-sprint': [[100, null], [560, 'sri-mariamman-temple'], [1000, 'buddha-tooth-relic-temple'], [2030, null], [2100, null], [1700, 'guoco-tower'], [1900, null]],
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(path.resolve(dist), p === '/' ? 'index.html' : p);
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-blink-features=AutomationControlled'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 520 } });
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && /landmark|THREE|shader/i.test(m.text())) console.log('[page]', m.text().slice(0, 900)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e)));
const tracks = only && only !== 'all' ? only.split(',') : Object.keys(SHOTS);
await page.goto(`${base}?mobile=1&track=${tracks[0]}&autoplay=1&${extra}`);
await page.waitForFunction(() => window.__game?.isReady && window.__game.sim, null, { timeout: 120000 });
for (let i = 0; i < tracks.length; i++) {
  const t = tracks[i];
  if (i) await page.evaluate((t) => window.__game.start({ track: t, options: { autoplay: true } }), t);
  await page.evaluate(() => { window.__game.setHud(false); window.__game.setManual(true); window.__game.step(0.1); });
  console.log(t, JSON.stringify(await page.evaluate(() => ({ s: window.__phoneLandmarks?.stats(), ids: window.__game.services.get('phoneLandmarks')?.ids.length, mem: window.__game.renderer.info.memory, tm: window.__game.renderer.toneMapping, far: window.__game.camera.far, night: window.__game.ctx.env.night }))));
  const custom = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : SHOTS[t];
  for (const [s, look, pi = 0] of Array.isArray(custom) ? custom : custom[t] ?? []) {
    if (Array.isArray(s)) {
      const url = await page.evaluate(async ([pos, target]) => { await window.__game.setCamera({ position: pos, target, fov: 62 }, false); window.__game.step(0.05); return window.__game.screenshot('image/jpeg'); }, [s, look]);
      fs.writeFileSync(path.join(out, `${t}-${pi}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
      continue;
    }
    const P = survey.tracks[t].paths[pi], k = Math.min(P.samples.length - 1, Math.round(s / P.spacing)), a = P.samples[k];
    const pos = [a[0], a[1] + 3.2, a[2]];
    let target;
    if (Array.isArray(look)) target = look;
    else if (look) {
      const l = byId.get(look), c = l.bounds.center, d = Math.hypot(c[0] - a[0], c[2] - a[2]);
      target = [c[0], Math.min(c[1], a[1] + 3 + d * 0.3), c[2]];
    } else { const b = P.samples[Math.min(P.samples.length - 1, k + 16)]; target = [b[0], b[1] + 5, b[2]]; }
    const url = await page.evaluate(async ([pos, target]) => { await window.__game.setCamera({ position: pos, target, fov: 62 }, false); window.__game.step(0.05); return window.__game.screenshot('image/jpeg'); }, [pos, target]);
    fs.writeFileSync(path.join(out, `${t}-${pi ? 'b' : ''}${s}${look ? '-' + look : ''}.jpg`), Buffer.from(url.split(',')[1], 'base64'));
  }
  await page.evaluate(() => { window.__game.clearCamera(); window.__game.setManual(false); });
}
await browser.close(); srv.close();
