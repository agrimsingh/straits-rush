// The raised riverfront plaza, its steps and the planted stairs at the south-east corner.
import type { Surface, Vec2, Vec3 } from '../_kit/kit';
import { along, back, bx, facet, flat, front, side, type G } from './geo';
import { M } from './look';
import { EDGE_D, onEdge, PLAZA, RAMP, STEP_CUT, STEP_RUN, STEPS, Y, type Rect } from './plan';
import { COURSES, PADS, RAILS, RUNS, STRIP_H, STRIP_W, STRIPS } from './site';

const F = Y.terrace, G0 = 0.05;
const uvX = (p: Vec3): [number, number] => [p[0], -p[2]];
const uvW = (p: Vec3): [number, number] => [p[0] + p[2], p[1]];

function glassRail(b: G, p: Vec2, q: Vec2, inset = 0.2) {
  along(b, p, q, (L) => {
    const z = -inset, top = F + 1.05;
    if (b.lod > 0) { front(b, M.railCap, 0, L, top - 0.06, top, z); return; }
    front(b, M.rail, 0, L, F, top, z, [0, F]);
    back(b, M.rail, 0, L, F, top, z - 0.01);
    bx(b, M.railCap, 0, L, top, top + 0.05, z - 0.04, z + 0.03, 'ftk');
    bx(b, M.railCap, 0, L, F, F + 0.1, z - 0.04, z + 0.03, 'ftk');
  });
}

/** Sloped slab whose top runs from height a at r.x0 to c at r.x1. */
function ramp(b: G, r: Rect, a: number, c: number, m: Surface = M.plaza) {
  const A: Vec3 = [r.x0, a, r.z0], B: Vec3 = [r.x1, c, r.z0], C: Vec3 = [r.x1, c, r.z1], D: Vec3 = [r.x0, a, r.z1];
  const lo = (p: Vec3): Vec3 => [p[0], -0.5, p[2]];
  facet(b, m, [A, B, C, D], uvX);
  facet(b, M.retain, [lo(D), lo(C), C, D], uvW, [0, 0, 1]);
  facet(b, M.retain, [lo(A), lo(B), B, A], uvW, [0, 0, -1]);
  side(b, M.retain, r.x0, -0.5, a, r.z0, r.z1, -1); side(b, M.retain, r.x1, -0.5, c, r.z0, r.z1, 1);
}
const pad = (b: G, r: Rect, h: number) => { bx(b, M.retain, r.x0, r.x1, -0.5, h, r.z0, r.z1, 'flrk'); flat(b, M.plaza, r.x0, r.x1, h, r.z0, r.z1); };

function flight(b: G) {
  const o = onEdge(STEPS.s), rise = (F - G0) / STEPS.n;
  const half = (d: number) => STEPS.foot + ((STEPS.top - STEPS.foot) * -d) / STEP_RUN;
  b.at(o[0], 0, o[1], -Math.atan2(EDGE_D[1], EDGE_D[0]), () => {
    if (b.lod > 0) {
      facet(b, M.tread, [[-STEPS.foot, G0, 0], [STEPS.foot, G0, 0], [STEPS.top, F, -STEP_RUN], [-STEPS.top, F, -STEP_RUN]], uvX);
    } else for (let i = 0; i < STEPS.n; i++) {
      const d0 = -i * STEPS.tread, d1 = d0 - STEPS.tread, y = G0 + i * rise, w0 = half(d0), w1 = half(d1);
      front(b, M.tread, -w0, w0, i ? y : -0.5, y + rise, d0);
      facet(b, M.plaza, [[-w0, y + rise, d0], [w0, y + rise, d0], [w1, y + rise, d1], [-w1, y + rise, d1]], uvX);
    }
    if (b.lod > 0) return;
    // handrails up the middle and along both cheeks
    for (const k of [-1, -0.4, 0.4, 1]) {
      const at = (d: number, h: number): Vec3 => [k * (half(d) - 0.5), G0 + ((F - G0) * -d) / STEP_RUN + h, d];
      b.strut(M.steel, at(0.3, 0.95), at(-STEP_RUN - 0.3, 0.95), 0.025, 5);
      for (const d of [-0.1, -STEP_RUN / 2, -STEP_RUN + 0.1]) b.strut(M.steel, at(d, 0), at(d, 0.95), 0.02, 4);
    }
  });
  for (const [p, q] of [[STEP_CUT[0], STEP_CUT[1]], [STEP_CUT[2], STEP_CUT[3]]]) {
    along(b, p, q, (L) => front(b, M.retain, 0, L, -0.5, F));
    glassRail(b, p, q, 0.15);
  }
}

function garden(b: G) {
  for (const [r, h] of PADS) pad(b, r, h);
  for (const [r, a, c] of RUNS) ramp(b, r, a, c);

  for (const { r, h, planted } of COURSES) {
    if (!planted) { bx(b, M.tread, r.x0, r.x1, -0.3, h, r.z0, r.z1, 'flrt'); continue; }
    const top = h + 0.04;
    bx(b, M.tread, r.x0, r.x1, -0.3, top, r.z0, r.z1, 'flr');
    flat(b, b.lod ? M.turf : M.soil, r.x0, r.x1, top, r.z0, r.z1);
  }
}

export function plaza(b: G) {
  b.shade({ glow: -0.06 }, () => {
    b.cap(M.plaza, PLAZA, F);
    for (const [p, q] of RAILS) {
      along(b, p, q, (L) => front(b, M.retain, 0, L, -1, F));
      if (b.lod < 2) glassRail(b, p, q);
    }
    side(b, M.retain, RAMP.x1, -1, F, RAMP.z1, PLAZA[PLAZA.length - 1][1], -1);

    flight(b);
    ramp(b, RAMP, G0, F);
    if (b.lod === 2) return;
    for (const [s0, s1] of STRIPS) {
      const ring = [onEdge(s0, 0), onEdge(s1, 0), onEdge(s1, STRIP_W), onEdge(s0, STRIP_W)];
      b.extrude(M.kerb, ring, -0.5, STRIP_H, { top: b.lod ? M.turf : M.soil, smooth: 0 });
    }
    if (b.lod === 0) {
      const z = RAMP.z1 - 0.15;
      b.strut(M.steel, [RAMP.x0, G0 + 1, z], [RAMP.x1, F + 1, z], 0.025, 5);
      for (let i = 0; i <= 6; i++) { const t = i / 6, x = RAMP.x0 + (RAMP.x1 - RAMP.x0) * t, y = G0 + (F - G0) * t; b.strut(M.steel, [x, y, z], [x, y + 1, z], 0.02, 4); }
    }
    garden(b);
  });
}
