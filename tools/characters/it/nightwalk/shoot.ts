// Captures nightwalk views with the layer off (main) and on, in one page, the way tools/lookdev/run.ts does.
//   node tools/eval/lib/node.mjs tools/characters/it/nightwalk/shoot.ts --out DIR [--pick a,b] [--looks 'name={...};name2={...}']
//     [--shots FILE] [--cost 1] [--clip VIEW] [--seconds 5] [--probe FILE.js] [--base /src/.../layer.ts]
// --base runs an earlier copy of the layer, which exposes window.__nwOld, beside this one on the same people and shows it as main.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../../../eval/lib/args';
import { gameCamera } from '../../../eval/match/pose';

interface View { id: string; title: string; x: number; z: number; y?: number; eye?: number; bearing: number; pitch: number; hfov: number; time?: number; track?: string }

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'out', 'pick', 'shots', 'looks', 'cost', 'clip', 'seconds', 'warmup', 'probe', 'base'] });
  const here = path.dirname(new URL(import.meta.url).pathname);
  const all = readJson<View[]>(a.shots ?? path.join(here, 'views.json'));
  const only = list(a.pick), views = only.length ? only.map((i) => all.find((v) => v.id === i)!) : all;
  // A clip outside the picked views is recorded without stills.
  const extra = a.clip && !views.some((v) => v.id === a.clip) ? all.find((v) => v.id === a.clip) : undefined;
  const out = path.resolve(a.out ?? 'out/nightwalk');
  const looks: [string, unknown][] = [['main', null], ...(a.looks ?? '').split(';').filter(Boolean).map((l: string): [string, unknown] => { const i = l.indexOf('='); return [l.slice(0, i), JSON.parse(l.slice(i + 1) || '{}')]; })];
  const W = 1280, H = 720, warm = num(a.warmup, 30);
  const cam = (v: View, y: number) => gameCamera({ x: v.x, y, z: v.z, bearingDeg: v.bearing, pitchDeg: v.pitch, rollDeg: 0, hfovDeg: v.hfov, shiftX: 0, shiftY: 0 }, W / H);
  const stats: Record<string, unknown> = {};
  await withHarness({ ...browserOptsFromArgs(a, `${W}x${H}`), unthrottled: true }, async (h) => {
    const q = queryFromArgs(a, { quality: 'medium', hud: '0', mode: 'spectate', weather: 'clear' });
    const c0 = cam(views[0]!, views[0]!.y ?? 6);
    q.set('cam', [c0.pos.x, c0.pos.y, c0.pos.z, c0.target.x, c0.target.y, c0.target.z].map((n) => n.toFixed(3)).join(','));
    q.set('fov', c0.fov.toFixed(4)); q.set('time', String(views[0]!.time ?? 21));
    if ((looks.length === 1 || a.base) && !q.has('nightwalk')) q.set('nightwalk', '0');
    const s = await h.open({ query: q, width: W, height: H });
    s.page.on('console', (m) => { if (/characters-nightwalk/.test(m.text())) log(m.text().slice(0, 1500)); });
    if (looks.length > 1) await s.eval(async () => { const g: any = (window as any).__game; for (let i = 0; i < 40; i++) g.step(1 / 60); });
    if (a.base) await s.page.evaluate(`(async () => {
      const g = window.__game, H = window.__crowds.host, R = H.renderer, inner = R.update, stats0 = R.stats, sides = [];
      let shown = 1, lag = 0;
      for (const url of [${JSON.stringify(a.base)}, '/src/characters/it/nightwalk/layer.ts']) {
        const k = sides.length, P = Object.create(R);
        P.object = new R.object.constructor(); R.object.add(P.object);
        P.update = (b, f) => { if (shown === k) inner.call(R, b, f); };
        P.stats = () => stats0.call(R);
        sides.push({ P, live: (await (await import(url)).loadLayer(g.ctx))(P) });
      }
      R.update = (b, f) => { const fr = lag ? { ...f, time: f.time - lag } : f; for (const s of sides) s.P.update(b, fr); };
      R.stats = () => sides[shown].P.stats();
      g.ctx.services.get('render').pipeline.systems.push({ name: 'pair', init() {}, update() {}, preRender: () => sides[shown].live.expose() });
      window.__nwShow = (look, from) => {
        shown = look ? 1 : 0;
        sides.forEach((s, k) => { s.P.object.visible = k === shown; });
        if (from !== undefined) {
          lag = H.time - from;
          // Start both layers afresh at that moment.
          H.draw(H.time, 0);
          for (const L of [window.__nwOld, window.__nightwalk]) { L.set({ extra: 0.999 }); L.set({}); }
        }
        if (look) window.__nightwalk.set(look);
        H.draw(H.time, 0); sides[shown].live.expose();
      };
    })()`);
    else if (looks.length > 1) await s.page.waitForFunction(() => !!(window as any).__nightwalk, null, { timeout: 60000 }).catch(() => log('nightwalk layer did not start'));
    for (const v of extra ? [...views, extra] : views) {
      const c = cam(v, v.y ?? 6);
      const info = await s.eval(async (o: any) => {
        const g: any = (window as any).__game, C: any = (window as any).__crowds;
        g.setHud(false);
        await g.setEnv({ timeScale: 0, timeOfDay: o.time, weather: 'clear' });
        g.camera.aspect = o.aspect; g.camera.fov = o.c.fov; g.camera.updateProjectionMatrix();
        const pose = { pos: { ...o.c.pos }, target: { ...o.c.target }, fov: o.c.fov };
        await g.setCamera(pose, false); await g.settle(30000);
        if (o.eye !== undefined) {
          await C.host.warmAt(pose.pos.x, pose.pos.z);
          const b = C.sim.buf, ys: number[] = [];
          for (let i = 0; i < b.count; i++) if (Math.hypot(b.x[i] - pose.pos.x, b.z[i] - pose.pos.z) < 12) ys.push(b.y[i]);
          ys.sort((m, n) => m - n);
          const fl = ys.length ? ys[ys.length >> 1]! : C.sim.city?.floor(pose.pos.x, pose.pos.z) ?? g.ctx.world.groundHeight(pose.pos.x, pose.pos.z);
          const d = fl + o.eye - pose.pos.y; pose.pos.y += d; pose.target.y += d;
          await g.setCamera(pose, false); await g.settle(30000);
        }
        // The crowd keeps clear of the lens when it spawns, so it is warmed a few steps behind the camera.
        const dx = pose.target.x - pose.pos.x, dz = pose.target.z - pose.pos.z, k = 6 / (Math.hypot(dx, dz) || 1);
        await g.setCamera({ pos: { x: pose.pos.x - dx * k, y: pose.pos.y, z: pose.pos.z - dz * k }, target: { x: pose.target.x - dx * k, y: pose.target.y, z: pose.target.z - dz * k }, fov: pose.fov }, false);
        g.step(1 / 60); g.step(1 / 60); C.rewarm(); for (let i = 0; i < 5; i++) g.step(1 / 60);
        await g.setCamera(pose, false);
        // Both layers lay out their people afresh from the same view.
        (window as any).__nwShow?.({}, C.host.time);
        g.services?.get?.('render')?.pipeline?.post?.resetHistory?.();
        for (let i = 0; i < o.warm; i++) g.step(1 / 60);
        // Let the stock crowd stream its close figures in.
        const K: any = (window as any).__characters;
        for (let i = 0; i < 3 && K?.idle; i++) { K.snap = true; C.host.draw(C.host.time, 0); K.snap = false; g.render(1); await K.idle(); }
        g.render(1);
        const b = C.sim.buf, cam = g.camera, p = cam.position.clone(), clips: Record<string, number> = {}, misc: Record<string, number> = {};
        let n = 0;
        const bump = (r: Record<string, number>, k: string) => { r[k] = (r[k] ?? 0) + 1; };
        for (let i = 0; i < b.count; i++) {
          p.set(b.x[i], b.y[i] + 1, b.z[i]); const d = p.distanceTo(cam.position); p.project(cam);
          if (d > 60 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1.2 || p.z > 1 || b.fade[i] < 0.3) continue;
          n++; bump(clips, String(b.clip[i])); bump(misc, 'b' + b.body[i]); bump(misc, 's' + b.style[i]); bump(misc, 'z' + b.zone[i]); if (b.party[i]) bump(misc, 'party'); if (b.act[i]) bump(misc, 'a' + b.act[i]); if (b.flags[i]) bump(misc, 'f' + b.flags[i]);
        }
        return { y: pose.pos.y, n, clips, misc };
      }, { c, eye: v.eye, time: v.time ?? 21, aspect: W / H, warm });
      log(v.id, JSON.stringify(info));
      if (a.probe) { const r = await s.page.evaluate(fs.readFileSync(a.probe, 'utf8')); writeOut(path.join(out, `${v.id}.probe.json`), r); continue; }
      const st: Record<string, unknown> = (stats[v.id] = { info });
      for (const [name, look] of v === extra ? [] : looks) {
        st[name] = await s.eval((o: any) => {
          const g: any = (window as any).__game, C: any = (window as any).__crowds, L: any = (window as any).__nightwalk;
          const O: any = (window as any).__nwOld;
          if (O) (window as any).__nwShow(o.look);
          else if (L) { L.set(o.look); C.host.draw(C.host.time, 0); }
          g.services?.get?.('render')?.pipeline?.post?.resetHistory?.();
          g.render(8);
          const r = C.host.renderer.stats();
          return { visible: r.visible, draws: r.draws, triangles: r.triangles, layer: L && o.look ? L.stats() : O ? O.stats() : undefined, cpuMs: o.cost && (o.look ? L : O) ? +(o.look ? L : O).bench().toFixed(3) : undefined, gpuMs: o.cost ? +[0, 1, 2].map(() => C.host.renderer.debug.gpuMs()).sort((m: number, n: number) => m - n)[1].toFixed(2) : undefined };
        }, { look, cost: !!a.cost });
        writeOut(path.join(out, name, `${v.id}.jpg`), await s.shot('jpeg', 92));
        if (looks.length > 1) log(' ', name, JSON.stringify(st[name]));
      }
      if (a.clip === v.id) {
        fs.mkdirSync(path.join(out, 'motion'), { recursive: true });
        const t0 = await s.eval(() => (window as any).__crowds.host.time as number);
        for (const [name, look] of looks) {
          // Side by side, every clip starts at the same moment.
          await s.eval((o: any) => { const C: any = (window as any).__crowds, show = (window as any).__nwShow; if (show) { C.rewarm(); show(o.look, o.t0); } else { (window as any).__nightwalk.set(o.look); C.rewarm(); } }, { look, t0 });
          const ff = spawn(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(out, 'motion', name + '.mp4')]);
          const done = new Promise((r) => ff.on('close', r));
          for (let i = 0, n = num(a.seconds, 5) * 30; i < n; i += 10) {
            const fr = await s.eval(() => Array.from({ length: 10 }, () => { const g: any = (window as any).__game; g.step(1 / 30); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.9).slice(23) as string; }));
            for (const f of fr) ff.stdin.write(Buffer.from(f, 'base64'));
          }
          ff.stdin.end(); await done;
        }
      }
    }
    await s.close();
  });
  writeOut(path.join(out, 'stats.json'), stats);
  writeOut(path.join(out, 'shots.json'), views.map((v) => ({ id: v.id, title: v.title, track: v.track ?? 'chinatown-sprint', time: v.time ?? 21, weather: 'clear', kind: 'view' })));
  return 0;
}
