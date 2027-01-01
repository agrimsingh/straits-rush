// Measures how far planted feet of the live cast slide in ordinary, unstaged play.
// node tools/characters/motion/slip.mjs --url http://127.0.0.1:5173 --out out/slip [--at merlion,helix,maxwell,bayfront] [--secs 40] [--fps 30]
// Each run saves the crowd it saw to <out>/<place>.rec.json. --replay <dir> plays those same people through another build.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d = '') => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('url', 'http://127.0.0.1:5173'), out = arg('out', 'out/slip'), secs = Number(arg('secs', '40')), fps = Number(arg('fps', '30'));
mkdirSync(out, { recursive: true });
const INDOOR = { maxwell: { cam: [-941.71, 5.9, 268.8, -915.31, 6.3, 298.85] }, bayfront: { view: 'stairs' } };

/** Installs a recorder on the solved poses of every live cast figure. */
export async function installSlip() {
  const c = window.__crowds, sim = c.sim, dbg = c.host.renderer.debug, ch = window.__characters;
  const { PoseSolver, carryPoint } = await import('/src/characters/runtime/pose.ts');
  const { GAITS } = await import('/src/world/crowds/people/gait.ts');
  const { BIND, BALL_F, HEEL_B } = await import('/src/world/crowds/people/rig.ts');
  const { CLIPS, CrowdBuffer } = await import('/src/world/crowds/shared/contract.ts');
  const R = window.__slip = { b: sim.buf, live: new Set(), on: false, f: 0, dt: 1 / 30, stances: [], frames: 0, figs: new Map(), only: null, trace: null, inputs: { n: 0, travelErr: 0, crab: 0, back: 0, jump: 0, yJump: 0, idleDrift: 0, idleN: 0, snapTurn: 0, crabByMode: {}, push: 0, crabPushed: 0, ledges: [] } };
  // The same solver the live layer runs, fed the same instance record.
  const { bakeAnim } = await import('/src/world/crowds/people/clips.ts');
  const bank = bakeAnim(), solver = new PoseSolver(bank), solved = new Float32Array(36 * 8);
  const offer = ch.offer.bind(ch);
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const close = (s) => { if (s && s.n >= 4) R.stances.push(s); };
  const pt = [0, 0, 0];
  ch.offer = (F) => {
    const r = offer(F);
    if (R.on && r >= 0 && !R.replaying && (!R.only || R.only.has(F.uid))) { R.live.add(F.uid); take(F); }
    return r;
  };
  const take = (F) => {
    const b = R.b, A = F.inst, a = F.at, i = F.slot, tr = dbg.trackOf(F.uid);
    if (!tr) return;
    solver.solve(A, a, solved);
    let S = R.figs.get(F.uid);
    if (S && S.f === R.f) return;
    const x = A[a], y = A[a + 1], z = A[a + 2], h = A[a + 3], sc = A[a + 4], slope = A[a + 18];
    const clip = b.clip[i], prev = b.prevClip[i], loco = clip >= 1 && clip <= 4, was = prev >= 1 && prev <= 4, blending = b.blend[i] < 1 && prev !== clip;
    if (!S || S.f !== R.f - 1) { if (S) S.st.forEach(close); S = { f: R.f, x, y, z, h, t: b.travel[i], st: [null, null], v0: b.speed[i] }; R.figs.set(F.uid, S); return; }
    const dt = R.dt, dx = x - S.x, dz = z - S.z, d = Math.hypot(dx, dz), dy = y - S.y, dh = wrap(h - S.h), dtr = b.travel[i] - S.t;
    Object.assign(S, { f: R.f, x, y, z, h, t: b.travel[i] });
    if (d > 1) { S.st.forEach(close); S.st = [null, null]; return; }
    const I = R.inputs, v = d / dt, crab = v > 0.3 ? Math.abs(wrap(Math.atan2(-dx, -dz) - h)) : 0;
    if (loco) {
      I.n++;
      if (Math.abs(Math.abs(dtr) - d) > 0.003) I.travelErr++;
      if (crab > 0.5) I.crab++;
      const si = R.replaying ? -1 : c.sim.out[i];
      if (si >= 0) { const sv = Math.hypot(c.sim.vx[si], c.sim.vz[si]), pushed = Math.hypot(dx / dt - c.sim.vx[si], dz / dt - c.sim.vz[si]) > 0.25;
      if (pushed) I.push++;
      if (crab > 0.5) { const m = c.sim.mode[si]; I.crabByMode[m] = (I.crabByMode[m] ?? 0) + 1; if (pushed) I.crabPushed++; }
      if (Math.abs(dy) > 0.15 && I.ledges.length < 8) I.ledges.push([+x.toFixed(1), +y.toFixed(2), +z.toFixed(1), +dy.toFixed(2), c.sim.mode[si], +sv.toFixed(2)]); }
      if (dtr < -1e-4) I.back++;
      if (v > 4.5) I.jump++;
      if (Math.abs(dy) > 0.04) I.yJump++;
    } else if (!blending && clip !== 5 && clip !== 26) { I.idleN++; if (v > 0.05) I.idleDrift++; }
    if (Math.abs(dh) / dt > 4) I.snapTurn++;
    if (clip === 5 || clip === 26 || (clip >= 20 && clip <= 27 && clip !== 23) || clip === 12 || clip === 17) { S.st.forEach(close); S.st = [null, null]; return; }
    let G = null, name = CLIPS[clip];
    const row = loco ? A[a + 9] : A[a + 13];
    if (loco || (was && blending)) for (const k in GAITS) if (row >= bank.gaits[k] && row < bank.gaits[k] + GAITS[k].levels) { G = GAITS[k]; name = k; }
    R.frames++;
    const cs = Math.cos(h), sn = Math.sin(h);
    for (let k = 0; k < 2; k++) {
      const bone = k ? 17 : 13, bx = BIND[bone][0];
      let kind = 0;
      if (G && loco) {
        const ph = ((tr.phase + k * 0.5) % 1) / G.duty;
        kind = ph > 0.03 && ph < G.flat0 - 0.03 ? 1 : ph > G.flat0 + 0.03 && ph < 0.95 ? 2 : 0;
      } else if (!loco) {
        carryPoint(solved, bone, bx, 0, -BALL_F, pt);
        kind = pt[1] < 0.02 ? 2 : 0;
      }
      let s = S.st[k];
      if (s && (s.kind !== kind || (!loco && s.n > 30))) { close(s); s = S.st[k] = null; }
      if (!kind) continue;
      carryPoint(solved, bone, bx, 0, kind === 1 ? HEEL_B : -BALL_F, pt);
      const lx = pt[0] * sc, lz = pt[2] * sc, wx = x + lx * cs + lz * sn, wz = z - lx * sn + lz * cs, wy = y + (pt[1] - slope * pt[2]) * sc;
      const off = Math.hypot(A[a + 30 + k * 3], A[a + 32 + k * 3]) * sc;
      if (!s) s = S.st[k] = { uid: F.uid, kind, gait: name, clip: CLIPS[clip], f: R.f, n: 0, x0: wx, y0: wy, z0: wz, lx: wx, lz: wz, slip: 0, path: 0, vslip: 0, turn: 0, vmin: v, vmax: v, grade: 0, slope: 0, blend: false, still: !loco, crab: 0, off: 0, step: false, lod: F.lod, dist: Math.round(F.dist), body: 0, dyb: 0, h0: h, mode: R.replaying ? -1 : c.sim.mode[c.sim.out[i]], free: 0, locked: !!(tr.lock && tr.lock.on) };
      const e = Math.hypot(wx - s.x0, wz - s.z0);
      s.path += Math.hypot(wx - s.lx, wz - s.lz); s.lx = wx; s.lz = wz; s.n++;
      s.slip = Math.max(s.slip, e);
      if (A[a + 31 + k * 3] <= 0 && !s.step) s.free = Math.max(s.free, e); s.vslip = Math.max(s.vslip, Math.abs(wy - s.y0));
      s.turn = Math.max(s.turn, Math.abs(wrap(h - s.h0))); s.vmin = Math.min(s.vmin, v); s.vmax = Math.max(s.vmax, v);
      s.body += d; s.dyb += dy; s.slope = Math.max(s.slope, Math.abs(slope)); s.blend ||= blending; s.crab = Math.max(s.crab, crab); s.off = Math.max(s.off, off);
      if (A[a + 31 + k * 3] > 0) s.step = true;
      if (tr.lock && !tr.lock.on) s.locked = false;
      if (R.trace) R.trace.push([R.f, F.uid, k, kind, +e.toFixed(4), +v.toFixed(2), +off.toFixed(3), +y.toFixed(3), +dh.toFixed(3)]);
    }
  };
  const KEYS = ['uid', 'seed', 'style', 'body', 'flags', 'zone', 'x', 'y', 'z', 'heading', 'speed', 'travel', 'turn', 'slope', 'clip', 'clipTime', 'prevClip', 'prevTime', 'blend', 'seat', 'lookYaw', 'fade'];
  R.record = (into, cx, cz) => {
    const b = sim.buf, row = [];
    for (let i = 0; i < b.count; i++) if (Math.abs(b.x[i] - cx) < 35 && Math.abs(b.z[i] - cz) < 35) for (const k of KEYS) row.push(k === 'uid' || k === 'seed' ? b[k][i] : +b[k][i].toFixed(5));
    into.push(row);
  };
  /** Plays a recording through this build's renderer and measures the figures the live cast drew when it was recorded. */
  R.replay = (V, zones) => {
    const b = new CrowdBuffer(4096), n = KEYS.length, fr = { ...c.host.frame, budget: 1 }, only = new Set(V.live), F = {};
    b.zones = zones; R.b = b; R.replaying = true; R.dt = V.dt;
    const cam = c.host.frame.camera.position;
    V.frames.forEach((row, f) => {
      b.count = row.length / n;
      for (let i = 0; i < b.count; i++) for (let k = 0; k < n; k++) b[KEYS[k]][i] = row[i * n + k];
      fr.dt = f ? V.dt : 2; fr.time += V.dt; R.f++;
      c.host.renderer.update(b, fr);
      if (f < 10) return;
      let top = -1;
      for (let i = 0; i < b.count; i++) { const t = dbg.trackOf(b.uid[i]); if (t && t.seen > top) top = t.seen; }
      for (let i = 0; i < b.count; i++) {
        if (!only.has(b.uid[i])) continue;
        const t = dbg.trackOf(b.uid[i]);
        if (!t || t.seen !== top || t.lod > 2) continue;
        F.uid = b.uid[i]; F.slot = i; F.inst = t.batch.data; F.at = t.at; F.lod = t.lod; F.dist = Math.hypot(b.x[i] - cam.x, b.z[i] - cam.z);
        take(F);
      }
    });
    R.flush();
  };
  R.flush = () => { for (const S of R.figs.values()) { S.st.forEach(close); S.st = [null, null]; } R.figs.clear(); };
  R.step = (n) => { for (let i = 0; i < n; i++) { c.sim.update(R.dt); R.f++; c.host.draw(c.host.frame.time + R.dt, R.dt); } };
}

export function classOf(s) {
  if (s.blend) return 'start-stop';
  if (s.still) return 'standing';
  if (s.clip.startsWith('stairs')) return 'steps';
  if (s.clip === 'run') return 'run';
  if (s.slope > 0.02 || (s.body > 0.2 && Math.abs(s.dyb) / s.body > 0.03) || Math.abs(s.dyb) > 0.04) return 'slope';
  if (s.turn > 0.15) return 'turn';
  if (s.vmax - s.vmin > 0.25) return 'speed-change';
  return 'steady';
}
export function summarize(list) {
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  const one = (l) => {
    const a = l.map((s) => s.slip * 1000).sort((m, n) => m - n), v = l.map((s) => s.vslip * 1000).sort((m, n) => m - n), r = (x) => +x.toFixed(1);
    return { stances: a.length, medianMm: r(q(a, 0.5)), p90Mm: r(q(a, 0.9)), p99Mm: r(q(a, 0.99)), maxMm: r(a[a.length - 1]), over20mmPct: r((100 * a.filter((x) => x > 20).length) / a.length), over50mmPct: r((100 * a.filter((x) => x > 50).length) / a.length), verticalP90Mm: r(q(v, 0.9)), correctiveStepPct: r((100 * l.filter((s) => s.step).length) / l.length) };
  };
  const by = {};
  for (const s of list) (by[classOf(s)] ??= []).push(s);
  const moving = list.filter((s) => classOf(s) !== 'standing');
  const o = { all: list.length ? one(list) : null, moving: moving.length ? one(moving) : null };
  for (const k of Object.keys(by).sort()) o[k] = one(by[k]);
  return o;
}

if (process.argv[1]?.endsWith('slip.mjs')) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--disable-gpu-watchdog'] });
  const all = [], places = {}, replay = arg('replay');
  try {
    const list = arg('at', 'merlion,raffles-place,esplanade,helix,bayfront').split(',');
    let shared = null;
    const play = (p, at) => p.evaluate(async (rec) => {
        const g = window.__game, R = window.__slip; R.stances = []; R.frames = 0; for (const k in R.inputs) if (typeof R.inputs[k] === 'number') R.inputs[k] = 0;
        for (const V of rec.views) { await g.setCamera(V.cam, false, V.fov); g.step(1 / 30); R.replay(V, rec.zones); }
        return { shown: rec.views.reduce((n, V) => n + V.live.length, 0), stances: R.stances, inputs: R.inputs, frames: R.frames };
      }, JSON.parse(readFileSync(join(replay, `${at}.rec.json`), 'utf8')));
    for (const at of list) {
      // A replay needs only the renderer, so one outdoor session serves every place.
      const ind = replay ? null : INDOOR[at];
      if (shared) { await finish(at, await play(shared, at)); continue; }
      const p = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
      p.on('pageerror', (e) => console.error('[pageerror]', e.message));
      await p.goto(`${base}/?hud=0&seed=11&weather=clear&quality=high&${ind ? `mode=freeroam&walk=${at}&bob=0&time=13` : `mode=spectate&crowdAt=${replay ? 'merlion' : at}&time=15`}`);
      await p.waitForFunction(() => window.__game && window.__crowds, null, { timeout: 180000 });
      await p.evaluate(async ([at, ind]) => {
        const g = window.__game, c = window.__crowds, sv = g.ctx.services;
        await g.ready; await g.settle();
        await new Promise((r) => setTimeout(r, 1000));
        g.setManual(true);
        if (ind) {
          const ex = sv.get('explore'), tr = window.__transit;
          await sv.get('interiors')?.preload?.(at);
          let cam = ind.cam;
          if (ind.view) { await tr.load(at); const { pos, target } = await tr.view(ind.view, 64, at); for (let i = 0; i < 4; i++) tr.summon(i, -8, at); cam = [pos.x, pos.y, pos.z, target.x, target.y, target.z]; }
          const dx = cam[3] - cam[0], dz = cam[5] - cam[2], l = Math.hypot(dx, dz) || 1;
          await ex?.walk?.({ pos: { x: cam[0] - (dx / l) * 0.6, y: cam[1] - 1.6, z: cam[2] - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
          await g.setCamera(cam, true, 70); g.step(1 / 30); await g.settle();
        }
        for (let i = 0; i < 100 && !window.__characters; i++) await new Promise((r) => setTimeout(r, 50));
        await window.__characters.ready;
        for (let i = 0; i < 20; i++) g.step(1 / 30);
        await window.__characters.preload?.(); await window.__characters.idle();
      }, [at, ind ?? null]);
      await p.evaluate(installSlip);
      const res = replay ? await play((shared = p), at) : await p.evaluate(async ([secs, fps, indoor]) => {
        const g = window.__game, c = window.__crowds, sim = c.sim, b = sim.buf, ch = window.__characters, R = window.__slip;
        R.dt = 1 / fps;
        const stream = async () => { for (let i = 0; i < 4; i++) { ch.snap = true; c.host.draw(c.host.frame.time, 0); ch.snap = false; g.render(1); await ch.idle(); } };
        const cam = g.ctx.camera.position, home = [cam.x, cam.y, cam.z];
        const views = indoor ? 2 : 4, per = Math.round((secs * fps) / views), rec = { zones: b.zones, views: [] };
        for (let w = 0; w < views; w++) {
          if (!indoor || w > 0) {
            // Look at a busy spot; the second half of the views prefer walkers on a gradient or stairs.
            let best = -1, top = -1;
            for (let i = 0; i < b.count; i++) {
              if (b.clip[i] < 1 || b.clip[i] > 4 || Math.hypot(b.x[i] - home[0], b.z[i] - home[2]) > 120) continue;
              const si = sim.out[i], sl = Math.abs(sim.slope[si] ?? 0);
              let sc = ((b.uid[i] * 2654435761 + w * 97) >>> 0) % 7;
              if (w % 2 === 1 && (sl > 0.04 || b.clip[i] >= 3)) sc += 60 + Math.min(20, sl * 40);
              for (let j = 0; j < b.count; j += 2) if (b.clip[j] === 1 && Math.abs(b.x[j] - b.x[i]) < 10 && Math.abs(b.z[j] - b.z[i]) < 10) sc += 1;
              if (sc > top) { top = sc; best = i; }
            }
            if (best >= 0) {
              const h = b.heading[best], fx = -Math.sin(h), fz = -Math.cos(h), x = b.x[best], y = b.y[best], z = b.z[best];
              await g.setCamera([x + fx * 9 + fz * 3, y + 2.2, z + fz * 9 - fx * 3, x + fx * 3, y + 0.8, z + fz * 3], false, 80);
              g.step(1 / 30);
            }
          }
          R.on = false; R.step(10); await stream();
          const cm = g.ctx.camera, o = cm.position, d = cm.getWorldDirection(o.clone());
          const V = { cam: [o.x, o.y, o.z, o.x + d.x * 10, o.y + d.y * 10, o.z + d.z * 10], fov: cm.fov, dt: R.dt, frames: [], live: [] };
          for (let k = 0; k < 10; k++) { R.step(1); R.record(V.frames, o.x, o.z); }
          R.on = true; R.live.clear();
          for (let k = 0; k < per; k++) { R.step(1); R.record(V.frames, o.x, o.z); if (k % 60 === 59 && ch.stats().pending) await ch.idle(); }
          R.on = false; R.flush(); V.live = [...R.live]; rec.views.push(V);
          V.frames = V.frames.map((row) => { const keep = []; for (let i = 0; i < row.length; i += 22) if (R.live.has(row[i])) for (let k = 0; k < 22; k++) keep.push(row[i + k]); return keep; });
        }
        return { rec, shown: ch.list().length, stances: R.stances, inputs: R.inputs, frames: R.frames, cast: [...new Set(ch.list().map((f) => f.id))] };
      }, [secs, fps, !!ind]);
      await finish(at, res);
      if (!shared) await p.close();
    }
    async function finish(at, res) {
      if (res.rec) writeFileSync(join(out, `${at}.rec.json`), JSON.stringify(res.rec));
      for (const s of res.stances) s.at = at;
      all.push(...res.stances);
      places[at] = { shown: res.shown, inputs: res.inputs, frames: res.frames, ...summarize(res.stances) };
      console.log(at, JSON.stringify(places[at]));
    }
    const sum = summarize(all);
    writeFileSync(join(out, 'slip.json'), JSON.stringify({ fps, secs, summary: sum, places }, null, 1));
    writeFileSync(join(out, 'stances.json'), JSON.stringify(all));
    console.log(JSON.stringify(sum, null, 1));
  } finally { await browser.close(); }
}
