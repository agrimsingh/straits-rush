// Captures shared chase views on chinatown-sprint, switching variants of the Kreta Ayer and Lau Pa Sat stalls inside one session.
// node tools/eval/lib/node.mjs tools/it-chinatown-e/cap.ts --pick chinatown-0740,chinatown-0740@40 --vars 0,row --out DIR [--measure] [--clipAt view --clip 5] [--probe FILE]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { captureState, gameErrors, recordVideo, setupCapture } from '../eval/capture/record';
import { hourOf, snapToRoute, type HeroShot, type ShotSet } from '../lookdev/lib';

/** Frame cost of each variant with its people, interleaved in one call so drift affects them alike. Frame counts stay even, since some passes run every other frame. */
function time(vars: string[]) {
  const w: any = window, g = w.__game, r = g.renderer, gl: WebGL2RenderingContext = r.getContext(), px = new Uint8Array(4);
  const sync = () => { r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const out: Record<string, { ms: number[]; draws: number; tris: number; median: number }> = {};
  // Replacing the whole crowd on every switch would swamp the reading, so only the people at the stalls come and go.
  const K = w.__itChinaE, show = (k: string) => { K.show(k); K.folk(k !== '0'); };
  K.show(vars.find((k) => k !== '0') ?? '0'); K.hold = true;
  for (const k of vars) {
    show(k); g.render(30);
    let draws = 0, tris = 0;
    for (let i = 0; i < 8; i++) { g.render(1); draws += g.app.perf.drawCalls / 8; tris += g.app.perf.triangles / 8; }
    sync(); out[k] = { ms: [], draws: Math.round(draws), tris: Math.round(tris), median: 0 };
  }
  const REPS = 40;
  for (let rep = 0; rep < REPS; rep++) for (const k of rep % 2 ? [...vars].reverse() : vars) {
    show(k); g.render(2); sync();
    const t0 = performance.now(); g.render(6); sync();
    out[k]!.ms.push(Math.round(((performance.now() - t0) / 6) * 100) / 100);
  }
  K.folk(true); K.hold = false;
  for (const k of vars) { const m = [...out[k]!.ms].sort((a, b) => a - b); out[k]!.median = (m[REPS / 2 - 1]! + m[REPS / 2]!) / 2; }
  return out;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'measure', 'plain'], known: [...BROWSER_FLAGS, 'pick', 'out', 'vars', 'shots', 'clip', 'clipAt', 'probe', 'tune'] });
  const out = path.resolve(a.out!), vars = list(a.vars ?? '0');
  const set = readJson<ShotSet>(a.shots ?? '/tmp/itkit1/shots.json');
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const shots = list(a.pick).map((id): HeroShot => {
    const [b, off] = id.split('@'), s = by.get(id) ?? by.get(b!);
    if (!s) throw new Error(`unknown view ${id}`);
    return by.has(id) ? s : { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  });
  const dir = (k: string) => path.join(out, k === '0' ? 'main' : k);
  for (const k of vars) writeOut(path.join(dir(k), 'shots.json'), { ...set, shots });
  const probe = a.probe ? fs.readFileSync(a.probe, 'utf8') : '';
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    log(String(h.renderer));
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'chinatown-sprint', autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    if (!a.plain) q.set('it.chinatown-e', 'dev');
    const s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    log(JSON.stringify(await s.eval(() => (window as any).__itChinaE?.stats ?? null)));
    if (a.tune) await s.eval((t: string) => { (0, eval)(t); }, a.tune);
    let t = 0;
    for (const c of shots) {
      const at = snapToRoute(line, c.near!, c.offset ?? 0);
      t += c.drive ?? 1.2;
      await setupCapture(s, { teleport: at.pose, time: hourOf(set, c), weather: c.weather ?? 'clear', hud: false, warmup: 30, at: t });
      const row: any = { id: c.id, s: Math.round(at.s) };
      for (const k of vars) {
        row[k] = await s.eval((k: string) => { const w = window as any, r = w.__itChinaE?.show?.(k); for (let i = 0; i < 12; i++) w.__game.render(1); const p = w.__game.app.perf; return { r, draws: p.drawCalls, tris: p.triangles, programs: w.__game.renderer.info.programs.length }; }, k);
        writeOut(path.join(dir(k), `${c.id}.jpg`), await s.shot('jpeg', 92));
      }
      if (probe) writeOut(path.join(out, `${c.id}.probe.json`), await s.eval((p: string) => (0, eval)(p), probe));
      if (a.measure) row.cost = await s.eval(time, vars);
      row.env = (await captureState(s)).env;
      rows.push(row); log(JSON.stringify(row));
    }
    // One clip, or several stretches of the drive joined end to end.
    const clips = list(a.clipAt ?? '').map((id) => shots.find((x) => x.id === id)!);
    if (clips.length) for (const k of vars) {
      const file = path.join(out, 'motion', `${k === '0' ? 'main' : k}.mp4`), parts: string[] = [];
      for (const [i, clip] of clips.entries()) {
        const at = snapToRoute(line, clip.near!, clip.offset ?? 0), part = clips.length > 1 ? path.join(out, `part-${k}-${i}.mp4`) : file;
        await recordVideo(s, { teleport: at.pose, time: hourOf(set, clip), weather: 'clear', hud: false, warmup: 30, out: part, seconds: num(a.clip, 5), fps: 30, maxMb: 8, before: `window.__itChinaE.show('${k}')` });
        parts.push(part);
      }
      if (parts.length > 1) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const inputs = parts.flatMap((f) => ['-i', f]), join = parts.map((_, i) => `[${i}:v]`).join('') + `concat=n=${parts.length}:v=1[v]`;
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', join, '-map', '[v]', '-c:v', 'libx264', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
      }
      log('clip', k);
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 2500));
    await s.close();
  });
  writeOut(path.join(out, 'rows.json'), rows);
  return 0;
}
