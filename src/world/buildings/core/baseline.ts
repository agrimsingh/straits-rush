// Placeholder generators. Each kit folder starts by delegating here.
import { baselineParams } from './defaults';
import { roofMaterial } from './facade';
import { farMass } from './far';
import { obbCorners, obbPoint, pointInPoly, safeInset, distToRing, shadeHex } from './geom';
import { defineKit } from './kit';
import type { BuildCtx, Kit, RooftopLayer, StorefrontLayer } from './kit';
import { basicMass, flatRoof, groundStorey, infillGlazing, pitchedRoof, reveal, roofHeight, wallSurf } from './shapes';
import { frameOf } from './sink';
import type { KitId, OBB, Vec2 } from './types';

function columnsIn(ctx: BuildCtx, poly: Vec2[], o: OBB, y0: number, y1: number, step: number) {
  for (let u = -o.hu + 1; u <= o.hu; u += step) for (let v = -o.hv + 1; v <= o.hv; v += step) {
    const q = obbPoint(o, u, v); if (pointInPoly(q[0], q[1], poly)) ctx.g.block(q[0], y0, q[1], 0.6, y1 - y0, 0.6, o.u[0], o.u[1]);
  }
}

function baselineBuild(ctx: BuildCtx) {
  const { g, b } = ctx;
  for (const part of ctx.parts) {
    const p = part.p;
    if (ctx.lod === 2) { farMass(ctx, part); continue; }
    if (p.kit === 'utility') {
      if (p.style === 'canopy' || !part.onGround) {
        const y = Math.max(part.y0, part.y1 - 0.6);
        g.surf('metal', p.trim); g.walls(part.poly, y, part.y1);
        g.surf('metal', p.roof); g.cap(part.poly, part.y1, part.holes);
        g.surf({ mat: 'metal', color: p.roof, ao: 0.6 }); g.cap(part.poly, y, part.holes, true);
        if (part.onGround && ctx.lod === 0) { g.surf('metal', '#6a6c6e'); columnsIn(ctx, part.poly, part.obb, b.groundY, y, Math.max(8, Math.sqrt(part.area / 30))); }
      } else if (p.style === 'site') {
        g.surf('paint', '#3f5a6e'); g.walls(part.poly, ctx.skirtY, b.groundY + 3);
        g.surf('gravel', '#7a6c5c'); g.cap(part.poly, b.groundY + 0.5, part.holes);
        if (part.top > 10) {
          const inner = safeInset(part.poly, 4), top = b.groundY + part.top * 0.6;
          g.surf('fabric', '#4f6b5c'); g.walls(inner, b.groundY, top);
          g.surf('concrete', '#8d8a84'); g.cap(inner, top);
        }
      } else {
        g.surf('glass', '#55656a'); g.walls(part.poly, part.onGround ? ctx.skirtY : part.y0, part.y1);
        flatRoof(ctx, part, part.y1, 0, part.poly, part.holes, false);
      }
      continue;
    }
    if (p.kit === 'shophouse' && part.onGround && !part.holes.length) {
      const rh = roofHeight(part), top = part.y1 - rh;
      const fe = part.edges.find((e) => e.front)!;
      const slot = ctx.spec(p, { height: part.top, bay: Math.abs(fe.len - 5) < 2 ? fe.len : p.bay });
      const y0 = groundStorey(ctx, part, {});
      for (const e of part.edges) {
        const lo = Math.max(y0, b.groundY + e.ctx.abut); if (lo >= top) continue;
        const f = frameOf(e, y0);
        if (e.front || ((e.rank > 0.6 || (e.len > 12 && e.rank > 0.4)) && e.ctx.abut < 2)) g.facadeRect(f, slot, Math.abs(fe.len - 5) < 2 ? fe.len : p.bay, 0, lo - y0, e.len, top - y0);
        else { g.surf(wallSurf(p)); g.rect(f, 0, lo - y0, e.len, top - y0, undefined, [e.s0, 0]); }
      }
      // ridge parallel to the front for narrow deep lots
      const along = Math.abs(fe.t[0] * part.obb.u[0] + fe.t[1] * part.obb.u[1]) > 0.7;
      pitchedRoof(ctx, part.obb, top, rh, false, { mat: roofMaterial(p.roofMat), color: p.roof }, wallSurf(p), 0.15, !along);
      continue;
    }
    if (p.kit === 'hdb' && part.onGround && ctx.plan.walkable) {
      const top = part.y1;
      const slot = ctx.spec(p, { height: part.top }), corr = ctx.spec(p, { height: part.top, pattern: 'corridor', win: [0.92, 0.5], sill: 0.36, recess: 1.6 });
      const y0 = groundStorey(ctx, part);
      g.surf('concrete', p.trim); columnsIn(ctx, part.poly, part.obb, b.groundY, y0, ctx.lod ? 14 : 7);
      g.surf('plaster', p.accent); g.prism(obbCorners({ ...part.obb, hu: Math.min(4, part.obb.hu * 0.5), hv: Math.min(3, part.obb.hv * 0.6) }), b.groundY, y0);
      for (const e of [...part.edges, ...part.holeEdges]) {
        const f = frameOf(e, y0), al = e.t[0] * part.obb.u[0] + e.t[1] * part.obb.u[1];
        if (Math.abs(al) > 0.7 || e.len > 20) g.facadeRect(f, al > 0 ? corr : slot, p.bay, 0, 0, e.len, top - y0);
        else { g.surf('plaster', p.wall); g.rect(f, 0, 0, e.len, top - y0); if (p.label && e.len > 5 && ctx.lod === 0) g.sign(f, e.len / 2 - 2, top - y0 - 5, e.len / 2 + 2, top - y0 - 1.5, 0.03, { text: p.label, bg: p.wall, fg: shadeHex(p.accent, 0.6), glow: 0 }); }
      }
      flatRoof(ctx, part, top, 1);
      continue;
    }
    basicMass(ctx, part);
  }
}

export { farMass };

export function baselineKit(id: KitId): Kit {
  return defineKit({
    id, styles: ['default'],
    defaults: (s, h, r) => baselineParams(id, s, h, r),
    partKit: (q) => (q.count > 1 && (id === 'glass' || id === 'condo') && q.base < 1 && q.top < 35 && q.maxTop > 60 && q.area > 1500 ? 'mall' : q.count > 1 && id === 'mall' && q.top > 70 && q.area < 6000 ? 'glass' : null),
    build: baselineBuild,
  });
}

export const baselineRoofs: RooftopLayer = {
  build(ctx, r) {
    const o = r.part.obb, { g, rng } = ctx;
    if (r.part.area < 80) return;
    const n = ctx.lod ? 1 : Math.min(6, 1 + Math.floor(r.part.area / 300));
    for (let i = 0; i < n; i++) {
      const w = Math.min(o.hu * 0.6, rng.range(3, 10)), d = Math.min(o.hv * 0.6, rng.range(2, 6));
      const c = i === 0 ? o.c : obbPoint(o, rng.range(-0.7, 0.7) * o.hu, rng.range(-0.7, 0.7) * o.hv);
      if (!pointInPoly(c[0], c[1], r.poly, r.holes) || distToRing(c[0], c[1], r.poly) < Math.max(w, d) / 2 + 0.5 || r.blocked.some((q) => pointInPoly(c[0], c[1], q) || distToRing(c[0], c[1], q) < w)) continue;
      g.surf(i ? 'metal' : 'concrete', i ? '#8a8d8c' : '#8f8c86');
      g.block(c[0], r.y, c[1], w, i ? 1.4 : 3, d, o.u[0], o.u[1]);
    }
  },
};

export const baselineFronts: StorefrontLayer = {
  build(ctx, f, fr, part) {
    const { g } = ctx, p = part.p;
    const slot = ctx.spec(p, { interior: f.kind === 'food' ? 'food' : f.kind === 'lobby' ? 'lobby' : f.kind === 'shop' ? 'shop' : 'home', lit: 0.85, warm: 0.75, blinds: 0 });
    if (ctx.lod > 0) { g.pane(fr, slot, f.opening.from, 0.2, f.opening.to, f.opening.top, 0.05); return; }
    g.surf('metal', '#3a3c3e'); reveal(ctx, fr, { s0: f.opening.from, s1: f.opening.to, h0: 0, h1: f.opening.top }, 0.15, 0);
    infillGlazing(ctx, f, fr, slot);
    if (f.name && f.sign.top - f.sign.bottom > 0.3) g.sign(fr, f.opening.from, f.sign.bottom, f.opening.to, f.sign.top, 0.06, { text: f.name, sub: f.names.zh, bg: ctx.rng.pick(['#5a2a24', '#24384a', '#2c2c2c', '#2e4638', '#cfc8b8']), fg: '#d8c8a0' });
  },
};
