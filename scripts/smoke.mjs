// Boot the game in a browser and report errors. Usage: npm run smoke -- [--url=...] [--query=...] [--out=file.jpg] [--prod]
// Fails on page errors, shader compile errors and missing or blank frames. --allow-dark tolerates mostly black daytime frames.
// For the full integration gate use `npm run qa:quick`.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { installSignals, parseArgs, withTimeout } from './qa/lib/common.mjs';
import { frameStats, frameVerdict } from './qa/lib/rules.mjs';
import { isMac, isSoftware, launchBrowser, serveDev, serveStatic } from './qa/lib/browser.mjs';

installSignals();
const A = parseArgs(process.argv.slice(2), ['url', 'query', 'out']);
const queries = (A.query ?? 'autoplay=1|sandbox=sample-kart').split('|');
const root = resolve('.');
const server = A.url ? { url: A.url, close() {} } : A.prod ? await serveStatic('dist') : await serveDev(root);
const browser = await launchBrowser(root, { headed: !!A.headed }).catch((e) => { server.close(); throw e; });
let failed = false;
try {
  for (const [i, q] of queries.entries()) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    page.on('console', (m) => {
      const t = m.text();
      if (/Shader Error|shader is not compiled|VALIDATE_STATUS|WebGL: too many errors|CONTEXT_LOST|Context Lost/i.test(t)) errs.push(t.split('\n').filter(Boolean).slice(0, 6).join(' | '));
    });
    try {
      await page.goto(`${server.url}/?${q}`);
      await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
      const res = await withTimeout(page.evaluate(async () => {
        const g = window.__game;
        await g.ready;
        const c = g.renderer?.getContext() ?? document.createElement('canvas').getContext('webgl2');
        const x = c.getExtension('WEBGL_debug_renderer_info');
        const gl = String(c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER));
        if (g.sim) g.advance(6);
        await new Promise((r) => setTimeout(r, 1500));
        const s = g.getState();
        const cv = g.renderer?.domElement;
        let px = null;
        if (cv?.isConnected && cv.width && cv.height) {
          g.render(1);
          const t = Object.assign(document.createElement('canvas'), { width: 192, height: 108 }).getContext('2d');
          t.fillStyle = '#000'; t.fillRect(0, 0, 192, 108); t.drawImage(cv, 0, 0, 192, 108);
          const d = t.getImageData(0, 0, 192, 108).data;
          let b = ''; for (let i = 0; i < d.length; i += 8192) b += String.fromCharCode.apply(null, d.subarray(i, i + 8192));
          px = btoa(b);
        }
        const broken = (g.renderer?.info.programs ?? []).filter((p) => p.diagnostics && !p.diagnostics.runnable).map((p) => p.name || p.type);
        return { gl, track: s.race?.track, systems: s.systems.length, perf: s.perf, errors: s.errors, px, broken, night: (s.env?.night ?? 0) > 0.5, lost: !!c.isContextLost?.() };
      }), 180000, 'ready'); // a cold shader cache can take over 90 s
      if (A.out) { const f = queries.length > 1 ? A.out.replace(/(\.\w+)$/, `-${i}$1`) : A.out; mkdirSync(dirname(f), { recursive: true }); await page.screenshot({ path: f, ...(f.endsWith('.png') ? {} : { quality: 85 }) }); }
      const { px, broken, night, lost, ...info } = res;
      if (lost) errs.push('WebGL context lost');
      if (broken.length) errs.push(`${broken.length} shader program(s) failed to compile: ${[...new Set(broken)].slice(0, 5).join(', ')}`);
      if (!px) errs.push('no frame: canvas missing or empty');
      else {
        const st = (info.frame = frameStats(Buffer.from(px, 'base64'), 192, 108));
        for (const [sev, rule, msg] of frameVerdict(st, { night, drawCalls: res.perf.drawCalls })) {
          if (sev === 'fail' || (rule === 'dark-frame' && st.black > 0.8 && !A['allow-dark'])) errs.push(`${rule}: ${msg}`);
          else console.warn(`${q}: ${rule}: ${msg}`);
        }
      }
      console.log(q, JSON.stringify(info), errs.slice(0, 8).join('\n'));
      if (errs.length) console.error(`SMOKE FAIL ${q}`);
      if (errs.length || res.errors.length || (isMac && isSoftware(res.gl))) failed = true;
    } catch (e) {
      failed = true;
      console.error(q, e.message ?? e, errs.join('\n'));
    }
    await page.close();
  }
} finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);
