// Captures chase views on shortcuts and side branches, switching variants inside one session per track.
// node tools/eval/lib/node.mjs tools/it-branches/cap.ts --pick lawn-cut@-20,lawn-cut@60:1.5 --vars 0,a,b --out DIR [--measure [--unmeasured views]] [--clipAt view --clip 5] [--probe file.js] [--cams]
// A view is `<branch>@<metres along it>[:<lateral, +left>]`. Negative metres start on the main route before the fork.
// A shared lap view such as `river-1550` is driven on the main route the way tools/lookdev/run.ts drives it.
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness, type Session } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

const TRACKS: Record<string, { time: number; branches: Record<string, string> }> = {
  'marina-night': { time: 20, branches: { 'plaza-cut': 'Plaza Cut', 'sky-ledge': 'Sky Ledge', 'temasek-cut': 'Temasek Cut' } },
  'supertree-loop': { time: 19.6, branches: { skyway: 'Skyway Grind', cut: 'Garden Cut' } },
  'river-run': { time: 10, branches: { 'jetty-cut': 'Narrow jetty', 'barge-cut': 'Sand barge cut' } },
  'chinatown-sprint': { time: 19.3, branches: { arcade: 'Five-Foot Way Arcade', 'park-cut': 'Telok Ayer Park Cut' } },
  'skyline-glide': { time: 16.25, branches: { 'meadow-cut': 'Meadow Line', 'wake-cut': 'Wake Cut', 'lawn-cut': 'Downtown Lawn Cut' } },
};

interface View { id: string; track: string; branch: string; s: number; lat: number; time: number; title: string; lap?: HeroShot }
function view(id: string): View {
  const lap = id.replace(/^guard-/, '');
  if (/^(river|glide|chinatown|supertree|marina)-\d+$/.test(lap)) {
    const set = readJson<ShotSet>('/tmp/itkit1/shots.json'), c = set.shots.find((s) => s.id === lap);
    if (!c) throw new Error(`unknown view ${id}`);
    return { id, track: c.track ?? set.track, branch: '', s: 0, lat: 0, time: hourOf(set, c), title: c.title ?? id, lap: c };
  }
  const [branch, rest = '0'] = id.split('@'), [s, lat = '0'] = rest.split(':');
  for (const [track, t] of Object.entries(TRACKS)) if (t.branches[branch!]) return { id, track, branch: branch!, s: Number(s), lat: Number(lat), time: t.time, title: t.branches[branch!]! };
  throw new Error(`unknown branch in ${id}`);
}

/** Installs a follower that steers the focused kart along one branch. Runs in the page. */
function follow() {
  const w: any = window, g = w.__game, r = g.ctx.race, sim = r.sim, t = r.track.track;
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const st = { on: false, path: 0, s: 0, lat: 0, cap: 99 };
  const at = (path: number, s: number, lat: number) => {
    const P = t.data.paths[path], b = P.branch;
    if (s < 0) return t.poseAt(0, b.splitS + s, b.fromOffset + lat);
    if (s > P.length) return t.poseAt(0, b.mergeS + (s - P.length), b.toOffset + lat);
    return t.poseAt(path, s, lat);
  };
  const here = (k: any) => {
    const P = t.data.paths[st.path], b = P.branch, p = k.pos;
    if (st.s < 0) { const l = t.locateOn(0, p.x, p.y, p.z, b.splitS + st.s); return l.s - b.splitS; }
    if (st.s > P.length - 1) { const l = t.locateOn(0, p.x, p.y, p.z, b.mergeS + (st.s - P.length)); return P.length + (l.s - b.mergeS); }
    return t.locateOn(st.path, p.x, p.y, p.z, st.s).s;
  };
  sim.hooks.push({
    id: 'it-branches-follow', order: 99,
    input(sm: any) {
      if (!st.on) return;
      const i = r.focus ?? 0, k = sm.karts[i];
      st.s = here(k);
      const q = at(st.path, st.s + 7 + Math.max(0, k.speed) * 0.35, st.lat);
      const err = wrap(Math.atan2(-(q.x - k.pos.x), -(q.z - k.pos.z)) - k.heading);
      sm.setInput(i, { throttle: k.speed > st.cap ? 0.2 : 1, brake: 0, steer: Math.max(-1, Math.min(1, err * 3.2)), drift: false, item: false, pitch: 0 });
    },
  });
  w.__follow = {
    set(id: string, s: number, lat: number, cap: number) {
      if (!id) { st.on = false; return null; }
      Object.assign(st, { on: true, path: t.pathIndex(id), s, lat, cap });
      const p = at(st.path, s, lat);
      return { x: p.x, y: p.y + 0.3, z: p.z, heading: p.heading };
    },
    where() {
      if (!st.on) return null;
      const k = sim.karts[r.focus ?? 0], l = t.locateOn(st.path, k.pos.x, k.pos.y, k.pos.z);
      return [Math.round(st.s * 10) / 10, Math.round(l.offset * 10) / 10, k.route, Math.round(k.speed)];
    },
    over(id: string) {
      const P = t.data.paths[t.pathIndex(id)], m = t.pointAt(P.index, P.length / 2), a = t.pointAt(P.index, 0);
      return [m.x + (a.x - m.x) * 1.1, m.y + P.length * 0.55, m.z + (a.z - m.z) * 1.1, m.x, m.y, m.z];
    },
  };
}

/** Frame cost of each variant, interleaved in one call so drift affects them alike. */
async function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number }> = {};
  // Planting is rebuilt on each switch, so each switch is followed by several timings.
  const show = async (k: string) => { w.__branches.show(k); g.render(2); await g.settle(); g.render(30); sync(); };
  for (const k of vars) { await show(k); out[k] = { ms: [], draws: g.app.perf.drawCalls, tris: g.app.perf.triangles }; }
  for (let rep = 0; rep < 6; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    await show(k);
    for (let j = 0; j < 3; j++) {
      const t0 = performance.now(); g.render(12); sync();
      out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
    }
  }
  return out;
}

const place = (s: Session, v: View, cap: number) => s.eval(([b, d, l, c]: [string, number, number, number]) => (window as any).__follow.set(b, d, l, c), [v.branch, v.s, v.lat, cap] as [string, number, number, number]);
const show = (s: Session, k: string) => s.eval(async (k: string) => { const w = window as any, r = w.__branches?.show(k); w.__game.render(2); await w.__game.settle(); for (let i = 0; i < 10; i++) w.__game.render(1); return r; }, k);

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'cams'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'clip', 'clipAt', 'probe', 'drive', 'cap', 'unmeasured'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0'), views = list(a.pick ?? '').filter(Boolean).map(view), clip = a.clipAt ? view(a.clipAt) : undefined;
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  const shots = views.map((v) => ({ id: v.id, title: v.title, kind: 'chase', track: v.track, area: v.track, time: v.time, weather: 'clear' }));
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { track: views[0]?.track, defaultTime: 20, shots });
  const rows: any[] = [], skip = new Set(list(a.unmeasured ?? ''));
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    for (const track of new Set([...views, ...(clip ? [clip] : [])].map((v) => v.track))) {
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1', 'it.branches': 'dev' })) q.set(k, v);
      const mine = views.filter((v) => v.track === track);
      if (mine.length) {
        const s = await h.open({ query: q });
        await s.eval(follow);
        let t = 0;
        for (const v of mine) {
          t += v.lap ? v.lap.drive ?? 1.2 : num(a.drive, 1);
          const own = await place(s, v, 99);
          const teleport = v.lap ? snapToRoute(await s.eval(() => (window as any).__game.outline(2)[0]), v.lap.near!, v.lap.offset ?? 0).pose : own;
          await setupCapture(s, { teleport, time: v.time, weather: 'clear', hud: false, warmup: 30, at: t });
          const row: any = { id: v.id, kart: await s.eval(() => (window as any).__follow.where()) };
          for (const k of vars) { row[k] = await show(s, k); writeOut(path.join(dir(k), `${v.id}.jpg`), await s.shot('jpeg', 92)); }
          if (a.measure && !skip.has(v.id)) row.cost = await s.eval(time, vars);
          rows.push(row); log(JSON.stringify(row));
        }
        if (a.probe) writeOut(path.join(out, `probe-${track}.json`), await s.eval((src: string) => (0, eval)(src), fs.readFileSync(a.probe, 'utf8')));
        if (a.cams) for (const b of new Set(mine.map((v) => v.branch))) {
          await s.eval(async (b: string) => { const w = window as any; await w.__game.setCamera(w.__follow.over(b), true, 60); await w.__game.settle(); }, b);
          for (const k of vars) { await show(s, k); writeOut(path.join(out, 'cams', `${b}-${k}.jpg`), await s.shot('jpeg', 88)); }
        }
        for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
        await s.close();
      }
      // Each clip gets a fresh session so every variant drives the same line.
      if (clip && clip.track === track) for (const k of vars) {
        const c = await h.open({ query: q });
        await c.eval(follow);
        const teleport = await place(c, clip, num(a.cap, 24));
        await show(c, k);
        await recordVideo(c, { teleport, time: clip.time, weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8, before: `window.__branches.show('${k}')` });
        log('clip', k, JSON.stringify(await c.eval(() => (window as any).__follow.where())));
        for (const e of await gameErrors(c)) log('ERR', e.slice(0, 2500));
        await c.close();
      }
    }
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
