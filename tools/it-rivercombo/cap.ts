// Captures shared chase views the way tools/lookdev/run.ts does, switching the combined river layers inside one session.
// node tools/eval/lib/node.mjs tools/it-rivercombo/cap.ts --pick river-1100,river-1550@-60 --vars 0,combo --out DIR [--measure] [--clipAt view --clip 5] [--clipOnly]
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant, interleaved in one call so drift affects them alike. */
function time(list: string[]) {
  const vars = list;
  const show = (k: string) => (window as any).__rivercombo.show(k);
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; progs: number }> = {};
  for (const k of vars) {
    show(k); g.render(40); sync();
    // Some passes run every other frame.
    let draws = 0, tris = 0;
    for (let i = 0; i < 8; i++) { g.render(1); draws += g.app.perf.drawCalls / 8; tris += g.app.perf.triangles / 8; }
    out[k] = { ms: [], draws: Math.round(draws), tris: Math.round(tris), progs: r.info.programs.length };
  }
  // Switching rebuilds the crowds, so each variant settles first and is then timed in several runs.
  for (let rep = 0; rep < 6; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    show(k); g.render(44); sync();
    for (let j = 0; j < 3; j++) {
      const t0 = performance.now(); g.render(12); sync();
      out[k]!.ms.push(Math.round(((performance.now() - t0) / 12) * 100) / 100);
    }
  }
  show(list[0]!);
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'clipOnly'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe', 'cams', 'measureAt'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shots = list(a.pick).map((id): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  if (!a.clipOnly) for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    log('renderer', h.renderer);
    const trackOf = (c: HeroShot) => (c as any).track ?? set.track;
    for (const track of [...new Set(shots.map(trackOf))]) {
      const mine = shots.filter((c) => trackOf(c) === track);
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
      for (const [k, v] of Object.entries({ track, autoplay: '1', countdown: '0', karts: '1', 'it.rivercombo': 'dev' })) q.set(k, v);
      const s = await h.open({ query: q });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      log(JSON.stringify(await s.eval((v: string) => { const b = (window as any).__rivercombo; if (!b) return 'absent'; const st = b.show(v); b.show('0'); return st; }, vars.find((k) => k !== '0') ?? '0')));
      let t = 0;
      for (const c of a.clipOnly ? [] : mine) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0);
        t += c.drive ?? 1.2;
        const o = { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30, at: t };
        const st = await setupCapture(s, { ...o, before: `window.__rivercombo?.show('${vars[0]}')` });
        const row: any = { id: c.id, s: Math.round(at.s), cam: st.camera.pos.map(Math.round), crowd: {} };
        for (const [i, k] of vars.entries()) {
          if (i > 0) await setupCapture(s, { at: t, warmup: 30, before: `window.__rivercombo?.show('${k}')` });
          row.crowd[k] = await s.eval((k: string) => (window as any).__rivercombo?.show(k), k);
          writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
        }
        if (a.probe) writeOut(path.join(out, `probe-${c.id}.json`), await s.eval(fs.readFileSync(a.probe, 'utf8') as any));
        if (a.measure || list(a.measureAt).includes(c.id)) row.cost = await s.eval(time, vars);
        rows.push(row); log(JSON.stringify(row));
      }
      if (a.cams) for (const [name, cam] of Object.entries(readJson<Record<string, number[]>>(a.cams))) {
        if (!name.startsWith(track.slice(0, 5))) continue;
        for (const k of vars) {
          await setupCapture(s, { at: t, cam, fov: 60, hud: false, warmup: 30, focusCamera: true, before: `window.__rivercombo?.show('${k}')` });
          writeOut(path.join(out, 'cams', `${name}-${k}.jpg`), await s.shot('jpeg', 90));
        }
      }
      const clip = a.clipAt ? (() => { const [b, off] = a.clipAt!.split('@'), s0 = by.get(b!)!; return off ? { ...s0, id: a.clipAt!, offset: (s0.offset ?? 0) + Number(off) } : s0; })() : undefined;
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
      await s.close();
      // Each clip gets a fresh session, so every build drives the same line.
      if (clip) for (const k of vars) {
        const at = snapToRoute(line, clip.near!, clip.offset ?? 0);
        const s = await h.open({ query: q });
        await s.eval((k: string) => (window as any).__rivercombo?.show(k), k);
        await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), seconds: num(a.clip, 5), fps: 30, maxMb: 8, before: `window.__rivercombo?.show('${k}')` });
        log('clip', k);
        await s.close();
      }
    }
  });
  if (!a.clipOnly) writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
