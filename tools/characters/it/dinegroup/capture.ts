// node tools/eval/lib/node.mjs tools/characters/it/dinegroup/capture.ts --views FILE --out DIR [--pick a,b] [--variants a,b | JSON] [--clip ID] [--secs 6] [--cost N] [--nobase]
// Eye-level views with the fitted diners alone (main) and with each variant of the table groups, from the same frame.
// `--cost N` times whole frames over N alternating rounds and the crowd alone; `--clip ID` records a still-camera clip of each side in turn.
// FILE is a list of views or { shots: [...] }. A view is { id, time, eye, at, fov?, place?, track?, s?, wait? }. `track` loads race dressing with the kart parked at `s`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../../../eval/lib/args';
import { gameErrors, setupCapture } from '../../../eval/capture/record';

interface View { id: string; time: number; eye: number[]; at: number[]; fov?: number; place?: string; track?: string; s?: number; wait?: number }

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'nobase'], known: [...BROWSER_FLAGS, 'views', 'out', 'pick', 'variants', 'clip', 'secs', 'cost'] });
  const pick = list(a.pick), out = path.resolve(a.out);
  const file = readJson<View[] | { shots: View[] }>(a.views);
  const views = (Array.isArray(file) ? file : file.shots).filter((v) => !pick.length || pick.includes(v.id));
  const variants: Record<string, object> = !a.variants ? { a: {} } : a.variants.startsWith('{') ? JSON.parse(a.variants) : Object.fromEntries(list(a.variants).map((n) => [n, {}]));
  const sides = [...(a.nobase ? [] : ['main']), ...Object.keys(variants)];
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const key = (v: View) => v.place ?? v.track ?? '';
    for (const k of new Set(views.map(key))) {
      const group = views.filter((v) => key(v) === k), place = group[0]!.place ?? '', track = group[0]!.track;
      const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0', time: String(group[0]!.time), weather: 'clear', seed: '11', ...(place ? { mode: 'freeroam', walk: place, bob: '0' } : track ? { track, karts: '1', countdown: '0' } : { mode: 'spectate' }) }));
      const s = await h.open({ query: q, init: `window.__warn=[];const w0=console.warn;console.warn=(...a)=>{window.__warn.push(a.map(String).join(' ').slice(0,300));w0(...a)};` });
      const v0 = group[0]!;
      await setupCapture(s, { ...(v0.eye ? { cam: [...v0.eye, ...v0.at] } : {}), time: v0.time, weather: 'clear', hud: false, warmup: 5 });
      await s.eval(async (v) => {
        const w = window as any, g = w.__game;
        await g.settle();
        for (let i = 0; i < 400 && !(w.__dinefit && w.__dinegroup); i++) { await new Promise((r) => setTimeout(r, 100)); if (i % 10 === 9) g.step(1 / 30); }
        const P = w.__dinefit, G = w.__dinegroup, C = w.__characters;
        if (!P || !G) throw new Error('diners missing ' + JSON.stringify([w.__crowds?.stats?.() ?? null, w.__warn]));
        await G.ready; await C?.ready;
        if (w.__pedfit) for (let i = 0; i < 100 && w.__pedfit.active !== false && !w.__pedfit.stats().proven; i++) { g.render(1); await new Promise((r) => setTimeout(r, 50)); }
        else for (let i = 0; i < 30 && !w.__pedfit && g.ctx.env.night < 0.45; i++) await new Promise((r) => setTimeout(r, 100));
        for (const [n, o] of Object.entries(v)) G.tunes[n] = { ...(G.tunes[n] ?? G.tunes.a), ...o };
        w.__side = async (name: string, n = 12) => {
          const H = w.__crowds.host;
          G.set(name === 'main' ? null : name);
          // Lets the diners' budget settle afresh for this side.
          P.set({});
          if (n > 4) {
            for (let i = 0; i < 4; i++) { if (C) C.snap = true; H.draw(H.frame.time, 0); if (C) C.snap = false; g.render(1); await C?.idle?.(); }
            try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
          }
          H.draw(H.frame.time, 0);
          g.render(n);
          const st = H.renderer.stats();
          return { ...(name === 'main' ? {} : G.info), peds: w.__pedfit?.active ? w.__pedfit.stats().figures : w.__nightwalk?.stats().visible ?? 0, fit: P.stats().figures, lods: P.stats().perLod, dishes: P.stats().dishes, allTris: st.triangles, allDraws: st.draws, warn: w.__warn.filter((x: string) => /dine/.test(x)) };
        };
      }, variants).catch(async (e) => { log((await gameErrors(s)).join('\n')); throw e; });
      let t = 0;
      const stage = async (v: View, cam: number[]) => {
        await setupCapture(s, { cam, fov: v.fov ?? 55, at: t, time: v.time, weather: 'clear', hud: false, warmup: 30, ...(track ? { teleport: v.s ?? 0, focusCamera: true } : {}) });
        await s.eval(async ([inside, wait]) => {
          const w = window as any, g = w.__game;
          await g.settle();
          if (!inside) w.__crowds.rewarm();
          else for (let i = 0; i < 100 && w.__crowds.sim.buf.count < 100; i++) { await new Promise((r) => setTimeout(r, 200)); g.step(1 / 30); await g.settle(); }
          // The pedestrians gather the same way for every side.
          w.__dinegroup.set(null); w.__pedfit?.reset?.();
          // Night visitors load only once the camera is near them after dark.
          if (!inside && g.ctx.env.night > 0.6) for (let i = 0; i < 60 && !w.__nightwalk; i++) { g.step(1 / 30); await new Promise((r) => setTimeout(r, 100)); }
          for (let i = 0; i < 20 + wait * 30; i++) g.step(1 / 30);
          await g.settle();
        }, [!!place, v.wait ?? 0] as [boolean, number]);
      };
      for (const v of group) {
        const cam = [...v.eye, ...v.at];
        if (place) await s.eval(async ([place, c]) => {
          const sv = (window as any).__game.ctx.services, ex = sv.get('explore');
          ex?.debug?.hints?.(false);
          await sv.get('interiors')?.preload?.(place);
          const dx = c[3]! - c[0]!, dz = c[5]! - c[2]!, l = Math.hypot(dx, dz) || 1;
          await ex?.walk?.({ pos: { x: c[0]! - (dx / l) * 0.6, y: c[1]! - 1.6, z: c[2]! - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
        }, [place, cam] as [string, number[]]);
        t += 2;
        await stage(v, cam);
        for (const side of sides) {
          const r = await s.eval((n) => (window as any).__side(n), side);
          writeOut(path.join(out, side, `${v.id}.jpg`), await s.shot('jpeg', 92));
          rows.push({ id: v.id, side, ...r }); log(v.id, side, JSON.stringify(r));
        }
        if (a.cost) {
          const ms = await s.eval(async ([sides, rounds]) => {
            const w = window as any, g = w.__game, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), o: Record<string, number[]> = {};
            const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            for (let k = 0; k < rounds; k++) for (let j = 0; j < sides.length; j++) {
              const sd = sides[(k + j) % sides.length]!;
              await w.__side(sd, 2); sync();
              const t0 = performance.now();
              for (let i = 0; i < 15; i++) g.render(1);
              sync();
              (o[sd] ??= []).push((performance.now() - t0) / 15);
            }
            const med = (x: number[]) => +[...x].sort((p, q) => p - q)[x.length >> 1]!.toFixed(2);
            // The crowd alone, without its cast shadows.
            const dbg = w.__crowds.host.renderer.debug, crowd: Record<string, number> = {};
            if (dbg?.gpuMs) for (const sd of sides) { await w.__side(sd, 2); crowd[sd] = med([dbg.gpuMs(), dbg.gpuMs(), dbg.gpuMs()]); }
            return { main: med(o.main!), ...Object.fromEntries(sides.slice(1).map((sd) => [sd, med(o[sd]!.map((x, i) => x - o.main![i]!))])), crowd };
          }, [sides.slice(0, 2), num(a.cost, 10)] as [string[], number], 300000);
          rows.push({ id: v.id, ms }); log(v.id, 'ms', JSON.stringify(ms));
        }
        if (a.clip === v.id) {
          const frames = Math.round(num(a.secs, 5) * 30);
          fs.mkdirSync(path.join(out, 'motion'), { recursive: true });
          // One pass per side, so temporal effects do not carry one side into the other.
          for (const [n, side] of sides.entries()) {
            if (n > 0) await stage(v, cam);
            const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(out, 'motion', `${side}.mp4`)]);
            const done = new Promise((r) => ff.on('close', r));
            await s.eval((n) => (window as any).__side(n), side);
            for (let i = 0; i < frames; i += 6) {
              const got: string[] = await s.eval((n) => {
                const g = (window as any).__game, o: string[] = [];
                for (let k = 0; k < n; k++) {
                  g.step(1 / 30); g.render(3);
                  o.push(g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23));
                }
                return o;
              }, Math.min(6, frames - i), 300000);
              for (const f of got) ff.stdin.write(Buffer.from(f, 'base64'));
            }
            ff.stdin.end(); await done;
          }
          t += 10;
        }
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
      await s.close();
    }
  });
  writeOut(path.join(out, 'cap.json'), rows);
}
