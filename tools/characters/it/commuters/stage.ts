// Staging shared by capture.ts and drive.ts.
import type { Harness, Session } from '../../../eval/lib/browser';
import { setupCapture } from '../../../eval/capture/record';

/** `station` names a transit station part; `view` one of its named cameras, or `local` a camera in its frame. */
export interface View { id: string; time: number; eye?: number[]; at?: number[]; fov?: number; station?: string; view?: string; local?: number[] }

export async function open(h: Harness, v: View, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ quality: 'medium', hud: '0', time: String(v.time), weather: 'clear', seed: '11', ...(v.station ? { mode: 'freeroam', walk: v.station, bob: '0' } : { mode: 'spectate' }), ...extra });
  const s = await h.open({ query, init: `window.__warn=[];const w0=console.warn;console.warn=(...a)=>{window.__warn.push(a.map(String).join(' ').slice(0,300));w0(...a)};` });
  await setupCapture(s, { ...(v.eye ? { cam: [...v.eye, ...v.at!] } : {}), time: v.time, weather: 'clear', hud: false, warmup: 5 });
  await s.eval(async () => { await (window as any).__game.settle(); });
  return s;
}

export async function stage(s: Session, v: View, t: number) {
  let cam = v.eye ? [...v.eye, ...v.at!] : [], fov = v.fov ?? 55;
  if (v.station) {
    const c: number[] = await s.eval(async (v) => {
      const w = window as any, g = w.__game, tr = w.__transit, ex = g.ctx.services.get('explore');
      ex?.debug?.hints?.(false);
      g.clearCamera?.();
      await tr.load(v.station);
      const pose = v.eye ? { pos: { x: v.eye[0], y: v.eye[1], z: v.eye[2] }, target: { x: v.at![0], y: v.at![1], z: v.at![2] }, fov: v.fov ?? 60 } : await tr.view(v.local ?? v.view, v.fov, v.station);
      const { pos, target } = pose, dx = target.x - pos.x, dz = target.z - pos.z, l = Math.hypot(dx, dz) || 1;
      await ex?.walk?.({ pos: { x: pos.x - (dx / l) * 0.6, y: pos.y - 1.6, z: pos.z - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
      return [pos.x, pos.y, pos.z, target.x, target.y, target.z, pose.fov];
    }, v, 300000);
    cam = c.slice(0, 6); fov = c[6]!;
  }
  await setupCapture(s, { cam, fov, at: t, time: v.time, weather: 'clear', hud: false, warmup: 30 });
  await s.eval(async (inside) => {
    const w = window as any, g = w.__game;
    await g.settle();
    if (!inside) {
      // Populated as a player walking up would find it: a camera cut in close would otherwise clear the stop.
      const S = w.__crowds.sim, near = S.nearEye;
      S.nearEye = (x: number, _y: number, z: number) => Math.hypot(x - S.eye.x, z - S.eye.z) < 4;
      w.__crowds.rewarm();
      S.nearEye = near;
    }
    for (let i = 0; i < 20; i++) g.step(1 / 30);
    await g.settle();
  }, !!v.station, 300000);
  return { cam, fov };
}

/** Installs `window.__side(name, frames)` for switching between the crowd without commuters and each variant. */
export async function sides(s: Session, variants: Record<string, object>) {
  await s.eval(async (v) => {
    const w = window as any, g = w.__game, need = Object.keys(v).length > 0;
    for (let i = 0; i < 400 && (!w.__commuters || !w.__pedfit) && need; i++) { await new Promise((r) => setTimeout(r, 100)); if (i % 10 === 9) g.step(1 / 30); }
    const P = w.__commuters ?? (need ? null : { set() {}, stats() { return {}; } });
    if (!P) throw new Error('commuters missing ' + JSON.stringify(w.__warn.filter((s: string) => s.includes('commuters'))));
    w.__side = (name: string, n = 12) => {
      const H = w.__crowds.host, F = w.__pedfit;
      if (F) F.snap = true;
      P.set(name === 'main' ? null : v[name]);
      if (n > 4) {
        // Both sides lay their people out afresh.
        P.reset?.(); F?.reset();
        for (let i = 0; i < 6; i++) { H.draw(H.frame.time, 0); g.render(1); }
        try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
      } else H.draw(H.frame.time, 0);
      g.render(n);
      const st = H.renderer.stats(), f = F?.stats();
      return { ...P.stats(), bodies: f?.figures, bodyTris: f?.triangles, bodyCpu: f?.cpuMs, allTris: st.triangles, allDraws: st.draws };
    };
  }, variants);
}
