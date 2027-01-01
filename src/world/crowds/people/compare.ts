/** Interleaved A/B timing of crowd renderers on the same buffer and camera. Debug only. */
import * as THREE from 'three';
import type { WorldContext } from '../../../core/world-types';
import type { CrowdBuffer, CrowdRenderer, CrowdRendererFactory, CrowdRenderFrame } from '../shared/contract';

const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
const r3 = (x: number) => +x.toFixed(3);

export async function compareRenderers(ctx: WorldContext, buf: CrowdBuffer, frame: CrowdRenderFrame, makers: Record<string, CrowdRendererFactory>, rounds = 11, frames = 30) {
  const R = ctx.renderer, names = Object.keys(makers), rs: CrowdRenderer[] = [];
  for (const n of names) rs.push(await makers[n]!(ctx, { capacity: buf.capacity }));
  const hidden = ctx.scene.children.filter((c) => c.visible && !(c as THREE.Light).isLight);
  const bg = ctx.scene.background, prev = R.getRenderTarget();
  for (const c of hidden) c.visible = false;
  ctx.scene.background = null;
  const f = { ...frame, dt: 1 / 60 };
  for (const r of rs) {
    ctx.scene.add(r.object);
    r.object.traverse((o) => { o.castShadow = false; });
    for (let k = 0; k < 40; k++) r.update(buf, f);
    r.object.visible = false;
  }
  const rt = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType }), hp = new Uint16Array(4);
  const run = (r: CrowdRenderer | null) => {
    if (r) r.object.visible = true;
    R.setRenderTarget(rt); R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    const s = performance.now();
    for (let k = 0; k < frames; k++) R.render(ctx.scene, ctx.camera);
    R.readRenderTargetPixels(rt, 0, 0, 1, 1, hp);
    if (r) r.object.visible = false;
    return (performance.now() - s) / frames;
  };
  for (const r of rs) run(r);
  run(null);
  const g: number[][] = rs.map(() => []), c: number[][] = rs.map(() => []);
  for (let k = 0; k < rounds; k++) {
    const off = run(null);
    for (let j = 0; j < rs.length; j++) {
      const i = (j + k) % rs.length;
      g[i]!.push(run(rs[i]!) - off);
      const t = performance.now();
      for (let q = 0; q < 60; q++) rs[i]!.update(buf, f);
      c[i]!.push((performance.now() - t) / 60);
    }
  }
  const out: Record<string, object> = {};
  rs.forEach((r, i) => { const s = r.stats(); out[names[i]!] = { gpuMs: r3(med(g[i]!)), cpuMs: r3(med(c[i]!)), visible: s.visible, triangles: s.triangles, draws: s.draws, perLod: [...s.perLod] }; r.dispose(); });
  R.setRenderTarget(prev); ctx.scene.background = bg; rt.dispose();
  for (const h of hidden) h.visible = true;
  return out;
}
