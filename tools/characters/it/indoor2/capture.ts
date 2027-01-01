// Eye-level captures inside walkable venues and hawker halls. `main` (the first indoor layer alone) and every look come from the same frame.
//   node tools/eval/lib/node.mjs tools/characters/it/indoor2/capture.ts --out DIR [--views file] [--only a,b] [--looks base,full]
//        [--clip view --secs 5 [--push m/s]] [--cost N] [--query k=v]
//   node tools/eval/lib/node.mjs tools/characters/it/indoor2/capture.ts --port 5199
// keeps the session open; JavaScript POSTed to the port runs with G and fs in scope.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, launch, type Session } from '../../../eval/lib/browser';
import { num, parseArgs, type Args } from '../../../eval/lib/args';
import { gameErrors, setupCapture } from '../../../eval/capture/record';

/** `cam` is in the venue's own frame, or in the world's with `world`. `wait` lets the crowd walk on for that many seconds. */
export interface View { id: string; title: string; at: string; time: number; wait?: number; cam: number[]; world?: boolean; fov: number; refs: string[] }

async function harness(a: Args) {
  const h = await launch({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true, timeoutMs: 400000 });
  let s: Session | null = null, t = 0;
  const G: any = { h, logs: [] as string[], setup: setupCapture, cam: [] as number[], fov: 58 };
  G.open = async (place: string, time = 14, extra = a.query ?? '') => {
    await s?.close(); s = null; t = 0; G.logs = []; G.place = place; G.time = time;
    const open = place === 'lau-pa-sat'; G.outside = open;
    s = G.s = await h.open({ query: new URLSearchParams(`quality=${a.quality ?? 'medium'}&hud=0&${open ? 'mode=spectate' : `mode=freeroam&walk=${place}&bob=0`}&time=${time}&weather=clear&seed=11` + (extra ? '&' + extra : '')) });
    s.page.on('console', (m) => { const x = m.text(); if (/\[characters|Shader Error|ERROR: 0:/.test(x) && G.logs.length < 8) G.logs.push(x.slice(0, 3000)); });
    await setupCapture(s, { ...(open ? { cam: [-279, 5.6, 259.3, -287.6, 4.8, 254.3] } : {}), time, weather: 'clear', hud: false, warmup: 5 });
    await s.eval(async (p) => {
      const w = window as any, g = w.__game, sv = g.ctx.services;
      await g.settle(); if (p !== 'lau-pa-sat') await sv.get('interiors')?.preload?.(p); sv.get('explore')?.debug?.hints?.(false);
      const H = () => w.__crowds.host;
      const quiet = (n: number) => {
        const pipe = sv.get('pipeline');
        if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
        try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
      };
      const redraw = () => H().draw(H().frame.time, 0);
      const set = (l: any) => {
        const I = w.__indoor;
        if (I) { I.snap = true; I.more?.(l !== 'main'); if (l !== 'main') I.look2?.(l); }
        if (w.__pedfit) w.__pedfit.snap = true;
        redraw();
      };
      const show = (l: any) => {
        set(l); redraw(); g.render(1); redraw(); redraw();
        try { sv.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(10);
      };
      const shot = () => g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.92).slice(23);
      w.P = { quiet, redraw, set, show, shot };
    }, place);
  };
  G.errors = () => gameErrors(s!);
  G.world = (cam: number[]) => s!.eval(async ([p, c]) => {
    const g = (window as any).__game, load = new Function('u', 'return import(u)'), F = await load(`/src/world/interiors/venues/${p}/frame.ts`);
    const base = (await load(`/src/world/interiors/venues/${p}/def.ts`)).default.floorY((x: number, z: number) => g.ctx.world.groundHeight(x, z));
    const e = F.world(c[0], c[1], c[2], base), q = F.world(c[3], c[4], c[5], base);
    return [e.x, e.y, e.z, q.x, q.y, q.z];
  }, [G.place, cam] as [string, number[]]);
  G.go = async (cam: number[], fov = 58, time = G.time, wait = 0) => {
    t += 2; G.cam = cam; G.fov = fov;
    if (!G.outside) await s!.eval(async (c) => {
      const ex = (window as any).__game.ctx.services.get('explore');
      const dx = c[3]! - c[0]!, dz = c[5]! - c[2]!, l = Math.hypot(dx, dz) || 1;
      await ex?.walk?.({ pos: { x: c[0]! - (dx / l) * 0.6, y: c[1]! - 1.6, z: c[2]! - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
    }, cam);
    await setupCapture(s!, { cam, fov, at: t, time, weather: 'clear', hud: false, warmup: 30 });
    await s!.eval(async ([wait, outside, hall, few]) => {
      const w = window as any, g = w.__game, nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
      await g.settle();
      if (outside) w.__crowds.rewarm();
      for (let i = 0; i < (few ? 8 : 50) && w.__crowds.sim.buf.count < (hall ? 100 : 10); i++) { await nap(200); g.step(1 / 30); await g.settle(); }
      if (hall) { for (let i = 0; i < 200 && !(w.__dinefit && w.__dinegroup); i++) { await nap(100); if (i % 10 === 9) g.step(1 / 30); } await w.__dinegroup?.ready; }
      await w.__characters?.ready;
      if (w.__pedfit) for (let i = 0; i < 100 && w.__pedfit.active !== false && !w.__pedfit.stats().proven; i++) { g.render(1); await nap(50); }
      await w.__indoorLoad?.(); await w.__indoor?.load2?.();
      w.P.quiet(20); if (wait) w.P.quiet(Math.round(wait * 30)); await g.settle();
      w.P.set('base'); g.render(2);
      w.__indoor?.reset(); w.__pedfit?.reset?.();
      w.P.quiet(6); await g.settle();
      // The stock figures of the other side load on demand.
      if (w.__pedfit?.fallback && g.ctx.env.night > 0.45) await w.__pedfit.fallback();
      w.P.set('main');
      for (let i = 0; i < 4; i++) { w.P.redraw(); g.render(1); await w.__characters?.idle?.(); }
      w.P.set('base');
    }, [wait, !!G.outside, /maxwell|lau-pa-sat|chinatown/.test(G.place), G.place === 'buddha-tooth' && G.time > 18] as [number, boolean, boolean, boolean]);
  };
  G.save = async (file: string, look: any = 'base') => {
    const d = await s!.eval((l) => { (window as any).P.show(l); return (window as any).P.shot(); }, look);
    fs.writeFileSync(file, Buffer.from(d, 'base64'));
    return s!.eval((l) => {
      const w = window as any, st = w.__crowds.host.renderer.stats();
      return { visible: st.visible, draws: st.draws, tris: st.triangles, dine: w.__dinegroup?.info?.venue ? { ...w.__dinegroup.info } : undefined, ...(l === 'main' ? { figures: w.__pedfit?.active ? w.__pedfit.stats().figures : 0, triangles: w.__pedfit?.active ? w.__pedfit.stats().triangles : 0 } : w.__indoor?.stats()) };
    }, look);
  };
  G.cost = (n: number, look = 'base') => s!.eval(([n, look]) => {
    const w = window as any, g = w.__game, H = w.__crowds.host, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4);
    const sync = () => { const fb = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); };
    const set = (on: boolean) => { w.P.set(on ? look : 'main'); w.P.redraw(); };
    // Switching sides is costly for a few frames, and reflections draw on every other one.
    const frame = (on: boolean) => { set(on); g.render(16); sync(); const t = performance.now(); for (let i = 0; i < 20; i++) g.render(1); sync(); return (performance.now() - t) / 20; };
    const cpu = (on: boolean) => { set(on); const t = performance.now(); for (let i = 0; i < 30; i++) H.draw(H.frame.time, 1 / 60); return (performance.now() - t) / 30; };
    const med = (a: number[]) => +a.sort((x, y) => x - y)[a.length >> 1]!.toFixed(3);
    const d: number[] = [], ga: number[] = [], gb: number[] = [], ca: number[] = [], cb: number[] = [];
    frame(false); frame(true);
    for (let r = 0; r < n; r++) { const a = frame(r % 2 === 0), b = frame(r % 2 === 1); d.push(r % 2 ? a - b : b - a); }
    for (let r = 0; r < 3; r++) { set(false); ga.push(H.renderer.debug.gpuMs()); set(true); gb.push(H.renderer.debug.gpuMs()); ca.push(cpu(false)); cb.push(cpu(true)); }
    return { frameDeltaMs: med(d), crowdGpuMain: med(ga), crowdGpuNew: med(gb), cpuMain: med(ca), cpuNew: med(cb) };
  }, [n, look] as [number, string]);
  G.clip = async (dir: string, looks: string[], secs = 5, push = 0.3) => {
    fs.mkdirSync(dir, { recursive: true });
    const n = Math.round(secs * 30);
    const ff = looks.map((l) => { const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${dir}/${l}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] }); return [f, new Promise((r) => f.on('close', r))] as const; });
    for (const l of looks) await s!.eval((l) => (window as any).P.show(l), l);
    for (let i = 0; i < n; i += 5) {
      const arr: string[][] = await s!.eval(async ([i0, m, looks, c, fov, push]) => {
        const w = window as any, g = w.__game, o: string[][] = [], k = push / Math.hypot(c[3]! - c[0]!, c[5]! - c[2]!) / 30;
        for (let j = 0; j < m; j++) {
          const dx = (c[3]! - c[0]!) * k * (i0 + j), dz = (c[5]! - c[2]!) * k * (i0 + j);
          if (push) await g.setCamera([c[0]! + dx, c[1], c[2]! + dz, c[3]! + dx, c[4], c[5]! + dz], true, fov);
          w.P.set(looks.at(-1)); w.P.quiet(1);
          o.push(looks.map((l) => { w.P.set(l); g.render(3); return w.P.shot(); }));
        }
        return o;
      }, [i, Math.min(5, n - i), looks, G.cam, G.fov, push] as [number, number, string[], number[], number, number]);
      for (const row of arr) row.forEach((d, k) => ff[k]![0].stdin.write(Buffer.from(d, 'base64')));
    }
    for (const [f, done] of ff) { f.stdin.end(); await done; }
  };
  /** Captures every view into out/<look>/<id>.jpg. */
  G.capture = async (out: string, views: View[], looks: any[] = ['main', 'base'], o: { cost?: number; clip?: string; secs?: number; push?: number } = {}) => {
    const name = (l: any) => (typeof l === 'string' ? l : l.name);
    for (const l of looks) {
      fs.mkdirSync(`${out}/${name(l)}`, { recursive: true });
      fs.writeFileSync(`${out}/${name(l)}/shots.json`, JSON.stringify({ shots: views.map((v) => ({ id: v.id, title: v.title, time: v.time, weather: 'clear', kind: 'photo', ref: v.refs[0]?.split('/').pop() })) }));
    }
    const M: Record<string, any> = fs.existsSync(`${out}/metrics.json`) ? JSON.parse(fs.readFileSync(`${out}/metrics.json`, 'utf8')) : {};
    for (const v of views) {
      if (!s || G.place !== v.at || G.time !== v.time) await G.open(v.at, v.time);
      await G.go(v.world ? v.cam : await G.world(v.cam), v.fov, G.time, v.wait ?? 0);
      M[v.id] = {};
      for (const l of looks) M[v.id][name(l)] = await G.save(`${out}/${name(l)}/${v.id}.jpg`, l);
      // The table groups restage when a held frame's camera moves, so halls are filmed from a still camera.
      if (o.clip === v.id) await G.clip(`${out}/motion`, ['main', name(looks.at(-1))], o.secs, /maxwell|lau-pa-sat|chinatown/.test(v.at) ? 0 : o.push);
      if (o.cost) M[v.id].cost = await G.cost(o.cost, name(looks.at(-1)));
      if (G.logs.length) M[v.id].logs = G.logs;
      console.log(v.id, JSON.stringify(M[v.id]));
      fs.writeFileSync(`${out}/metrics.json`, JSON.stringify(M, null, 1));
    }
    return M;
  };
  return G;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: BROWSER_BOOLS, known: [...BROWSER_FLAGS, 'port', 'out', 'views', 'only', 'looks', 'clip', 'secs', 'push', 'cost', 'quality'] });
  const G = await harness(a);
  if (a.port) {
    const AF = Object.getPrototypeOf(async () => {}).constructor;
    http.createServer((req, res) => {
      let body = ''; req.on('data', (d) => (body += d)); req.on('end', async () => {
        try { const r = await new AF('G', 'fs', body)(G, fs); res.end(JSON.stringify(r ?? null) + '\n'); } catch (e: any) { res.end('FAIL ' + e.stack + '\n'); }
      });
    }).listen(num(a.port, 5199), '127.0.0.1', () => console.log('ready'));
    await new Promise(() => {});
  }
  const only = a.only ? String(a.only).split(',') : null;
  const views: View[] = JSON.parse(fs.readFileSync(String(a.views ?? 'tools/characters/it/indoor2/views.json'), 'utf8')).views.filter((v: View) => !only || only.includes(v.id));
  try {
    await G.capture(String(a.out ?? 'out/indoor'), views, ['main', ...String(a.looks ?? 'base').split(',')], { cost: num(a.cost, 0), clip: a.clip as string, secs: num(a.secs, 5), push: num(a.push, 0.3) });
  } finally { await G.h.close(); }
  process.exit(0);
}
