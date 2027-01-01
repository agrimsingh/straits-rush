// Browser smoke check for the audio runtime.
// node tools/audio/mixdown/smoke.mjs [--browser=chromium|firefox|webkit] [--url=http://127.0.0.1:5173] [--prod] [--bank=pack/bank.json]
import { chromium, firefox, webkit } from 'playwright-core';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const name = arg('browser', 'chromium');
const bankFile = arg('bank');
const extra = bankFile ? JSON.parse(readFileSync(bankFile, 'utf8')) : null;
let url = arg('url'), server;
if (!url) {
  const port = 5300 + Math.floor(Math.random() * 100);
  url = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...(process.argv.includes('--prod') ? ['preview'] : []), '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { try { await fetch(url); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
}

const fails = [], report = { browser: name };
const check = (ok, what) => { report[what] = !!ok; if (!ok) fails.push(what); return !!ok; };
const type = { chromium, firefox, webkit }[name];
const exe = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/local/bin/google-chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
const browser = await type.launch({
  headless: true,
  ...(name === 'chromium' ? { ...(exe ? { executablePath: exe } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=document-user-activation-required'] } : {}),
});

async function open(q) {
  const page = await browser.newPage({ viewport: { width: 480, height: 300 } });
  const errs = [], fetched = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && /audio|worklet|decode/i.test(m.text())) errs.push(m.text()); });
  page.on('request', (r) => { if (/__cursor\/assets\/audio\/|\/worklet[-\w]*\.(js|ts)/.test(new URL(r.url()).pathname) && !r.url().includes('url')) fetched.push(r.url()); });
  await page.goto(`${url}/?quality=low&only=audio,camera&${q}`);
  await page.waitForFunction(() => window.__game?.app, null, { timeout: 30000 });
  await page.evaluate(() => window.__game.ready);
  return { page, errs, fetched };
}

/** Install a generated bank (unless one was given) and tap the output with an analyser. */
const probe = (extra) => {
  const A = window.__audio;
  if (extra) A.addBank(extra);
  else {
    const sr = 24000, n = sr, b = new DataView(new ArrayBuffer(44 + n * 2));
    const s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 220 * i) / sr) * 8000, true);
    const ref = { file: URL.createObjectURL(new Blob([b], { type: 'audio/wav' })), dur: 1 };
    A.addBank({ cues: { 'ui.select': { bus: 'ui', gain: 0, pri: 50, samples: [ref] } }, music: { 'marina-night': { main: ref, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major', gain: -6 }, greybox: { main: ref, bpm: 120, beatsPerBar: 4, key: 60, scale: 'major', gain: -6 } } });
  }
  const o = A.output(), an = o.ctx.createAnalyser();
  an.fftSize = 2048; o.node.connect(an);
  window.__level = () => { const d = new Float32Array(2048); an.getFloatTimeDomainData(d); return d.reduce((m, v) => Math.max(m, Math.abs(v)), 0); };
};

try {
  {
    const { page, errs } = await open('autoplay=1');
    check((await page.evaluate(() => window.__audio.mode)) === 'off', 'inertUnderAutomation');
    check(errs.length === 0 && (await page.evaluate(() => window.__game.getState().errors.length)) === 0, 'noErrorsInert');
    await page.close();
  }
  for (const mode of ['worklet', 'main']) {
    const { page, errs, fetched } = await open(`autoplay=1&countdown=0&audio=1&audiomode=${mode}`);
    if (mode === 'worklet') check(fetched.length === 0 && !(await page.evaluate(() => window.__audio.stats().state)), 'nothingBeforeUnlock') || (report.before = fetched);
    await page.mouse.click(100, 100);
    await page.waitForFunction(() => window.__audio.stats().state === 'running' && window.__audio.stats().kind, null, { timeout: 10000 });
    await page.evaluate(probe, extra);
    await page.evaluate(() => window.__audio.settled());
    await page.evaluate(() => window.__game.ctx.events.emit('audio:ui', { name: 'select' }));
    const audible = await page.waitForFunction(() => window.__level() > 0.01, null, { timeout: 8000 }).then(() => true, () => false);
    check(audible, `audible_${mode}`);
    await page.waitForTimeout(600);
    report[`stats_${mode}`] = await page.evaluate(() => window.__audio.stats());
    check(report[`stats_${mode}`].kind === mode, `output_${mode}`);
    if (mode === 'worklet') {
      await page.keyboard.press('Digit0');
      check(await page.evaluate(() => window.__audio.api.isMuted()), 'muteKey');
      await page.click('[data-audio-toggle]');
      check(await page.evaluate(() => !window.__audio.api.isMuted()), 'toggleButton');
      await page.evaluate(() => { const a = window.__game.services.get('audio'); a.setVolume('music', 0.5); a.play('does.not.exist'); a.play('nor.this'); });
      check(await page.evaluate(() => JSON.stringify(localStorage).includes('0.5')), 'persisted');
    }
    const g = await page.evaluate(() => window.__game.getState().errors.map((e) => e.message));
    check(!errs.length && !g.length, `noErrors_${mode}`);
    if (errs.length || g.length) report[`errors_${mode}`] = [...errs, ...g];
    await page.close();
  }
  {
    const { page } = await open('autoplay=1&manual=1&audiorec=1');
    const tl = await page.evaluate(() => { for (let i = 0; i < 120; i++) window.__game.step(1 / 30); const t = window.__audio.timeline(); return { d: t.duration, n: t.items.length, live: !!window.__audio.stats().state }; });
    check(tl.d > 3.8 && tl.d < 4.2 && !tl.live, 'records');
    report.timeline = tl;
    if (arg('timeline')) writeFileSync(arg('timeline'), await page.evaluate(() => JSON.stringify(window.__audio.timeline())));
    await page.close();
  }
} catch (e) { fails.push(String(e)); }
finally { await browser.close(); server?.kill(); }
console.log(JSON.stringify({ ok: !fails.length, fails, ...report }, null, 1));
process.exit(fails.length ? 1 : 0);
