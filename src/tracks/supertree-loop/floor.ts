// Route-specific floors drawn inside the kit's scanned road material, so they keep its baked light,
// wear and weather: fine asphalt with yellow edge lines by the conservatories, fine asphalt on the
// carousel and pale concrete in the Silver Garden.
import type * as THREE from 'three';
import { extendMaterial } from '../../render/lighting/shared';
import type { Track } from '../../sim/track';
import type { Ctx } from '../../world/trackside/ctx';
import { E, mat, P } from '../../world/trackside/geo';
import type { Trackside } from '../../world/trackside/types';
import { rgb } from './mesh';
import { HELD } from './plan';

const f = (x: number) => x.toFixed(2);
const col = (hex: number) => `vec3(${rgb(hex).map((c) => c.toFixed(4)).join(', ')})`;

/** Anchors in the kit's road shader that this extension relies on. */
const A = {
  head: 'return vec4(along, across, ka, kc);\n}',
  start: 'if (fam == 0) {\n  // A coarser second scale',
  decals: '// Individually placed decals.',
  join: 'if (vExt.y < -0.01) {',
};

function head(t: Track) {
  const A0 = t.data.paths[0].anchors, silver = t.data.paths[0].samples.find((q) => q.style === 'silverpath')?.s ?? 1e5;
  return /* glsl */ `
int caZone = 0;
float caEdge = 0.0;
// 1 shore asphalt, 2 carousel asphalt, 3 silver concrete. 'edge' is the distance to the end of the zone.
int caZoneAt(float s, float off, int id, out float edge) {
  edge = 100.0;
  if (off > 0.0 || (id != 12 && id != 11)) return 0;
  if (s < ${f(A0.cf - 50)} || s > ${f(A0.grid - 20)}) { edge = s < ${f(A0.cf - 50)} ? ${f(A0.cf - 50)} - s : s - ${f(A0.grid - 20)}; return 1; }
  if (s > ${f(HELD[0][1])} && s < ${f(A0.sw + 36)}) { edge = min(s - ${f(HELD[0][1])}, ${f(A0.sw + 36)} - s); return 2; }
  if (s >= ${f(silver - 3)}) return 3;
  return 0;
}
`;
}

const BODY = /* glsl */ `
if (caZone > 0) {
  vec2 W = vW.xz;
  float aa = max(pxm, 0.004), tone = (0.86 + 0.28 * broad) * (0.95 + 0.1 * mid);
  float g0 = clamp(grit, -0.6, 0.6) * 0.5, gR = 0.0; vec2 gN = (dat.rg * 2.0 - 1.0) * 0.5;
#ifdef PBR_API
  if (shared0 > 0.5) {
    PbrSample ps = pbrSample(caZone == 3 ? PBR_CONCRETE_FLOOR : PBR_ASPHALT_WORN, p, gx, gy);
    g0 = clamp((dot(ps.rel, vec3(0.333)) - 1.0) * 0.9, -0.5, 0.6); gN = ps.normal * 0.6; gR = ps.dRough;
  }
#endif
  float wear = clamp(rubRaw * (0.6 + 0.8 * fib), 0.0, 1.0);
  grit = g0; tsGrit = g0; joint = 0.0; rub = wear * 0.6;
  if (caZone < 3) {
    // Smooth, finely graded asphalt.
    vec3 tar = ${col(0x5d5e60)};
    float fine = dot(textureGrad(uScanA, p / (uTile * 0.45), gx / (uTile * 0.45), gy / (uTile * 0.45)).rgb / uMean, vec3(0.333)) - 1.0;
    alb = tar * tone * (1.0 + fine * 0.45 + g0 * 0.35);
    alb = mix(alb, tar * 0.62, wear * 0.55);
    rgh = 0.84 + (broad - 0.5) * 0.12 - wear * 0.1; bmp = gN * 0.5; tsSheen = 0.4;
    if (caZone == 1) {
      // Yellow edge lines, as on the road beside the conservatories.
      float ln = tsBand(edgeD - 0.9, 0.09, aa2.x) * onRoad * smoothstep(4.0, 5.0, caEdge);
      ln *= (0.95 - 0.4 * smoothstep(0.5, 0.85, mid + fine * 0.4)) * (1.0 - 0.4 * wear);
      alb = mix(alb, ${col(0xd0a030)} * (1.0 + fine * 0.3), ln);
      rgh = mix(rgh, 0.6, ln); retro = ln * 0.3;
    } else {
      // Ease back into the neighbouring surface.
      alb = mix(base * tone * (1.0 + fine * 0.8), alb, smoothstep(0.0, 12.0, caEdge));
    }
    fam = 1;
  } else {
    // Pale brushed concrete in bays, with a slightly darker border strip.
    vec3 con = ${col(0x8e8b85)};
    vec2 sz = vec2(4.5), cq = (p + vec2(2.25, 0.0)) / sz, cid = floor(cq), cf = (0.5 - abs(fract(cq) - 0.5)) * sz;
    float hp = tsH2(cid);
    joint = max(tsBand(cf.x, 0.01, aa2.x), tsBand(cf.y, 0.01, aa2.y));
    float brush = (tsN(vec2(d * 0.8, t * 30.0)) - 0.5) * (1.0 - smoothstep(0.01, 0.05, aa2.y));
    float stain = smoothstep(0.55, 0.8, tsN(W / 3.1 + 9.0) * 0.6 + mid * 0.4);
    alb = con * (1.0 + g0) * (0.9 + 0.2 * broad) * (0.96 + 0.08 * hp) * (1.0 + brush * 0.08) * (1.0 - 0.12 * stain) * (1.0 - 0.45 * joint);
    alb *= mix(0.86, 1.0, smoothstep(0.3 - aa, 0.3 + aa, edgeD));
    alb = mix(alb, con * 0.72, wear * 0.4);
    rgh = 0.82 + gR * 0.6 + (mid - 0.5) * 0.08 - wear * 0.08; bmp = gN * 0.6; tsSheen = 0.35;
    fam = 2;
  }
  cav = 1.0 - 0.3 * joint;
}
`;

/** Rewrite the kit's road shader. Returns null when an anchor is missing, leaving the kit's look. */
export function patchRoad(t: Track, frag: string) {
  if (![A.head, A.start, A.decals].every((a) => frag.includes(a))) return null;
  const pick = 'caZone = caZoneAt(uSpan.w > 0.0 ? mod(s, uSpan.w) : s, off, id, caEdge);\nif (caZone == 0) {\n';
  return frag.replace(A.head, () => A.head + head(t))
    .replace(A.start, () => pick + A.start)
    .replace(A.decals, () => `}\n${BODY}\n${A.decals}`)
    .replace(A.join, 'if (vExt.y < -0.01 && caZone == 0) {');
}

/** Extend the kit's road material once its scans and bake are in. */
export function dressFloor(t: Track, kit: Trackside) {
  let gone = false;
  void kit.ready?.then(() => {
    if (gone) return;
    const mesh = (kit.layers.road ?? []).find((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'trackside-scan-road') as THREE.Mesh | undefined;
    if (!mesh) return;
    extendMaterial(mesh.material as THREE.Material, {
      id: 'supertree-floor', order: 5,
      apply(sh) {
        const out = patchRoad(t, sh.fragmentShader);
        if (out) sh.fragmentShader = out;
        else console.warn('supertree floor: road shader changed, keeping the kit surface');
      },
    });
  });
  return () => { gone = true; };
}

/** Turn the kit's violet grind rail on the shore into brushed steel. */
export function calmShoreRail(t: Track, ctx: Ctx) {
  const rail = t.data.rails.find((r) => r.name === 'shore-rail');
  if (!rail) return;
  const xs = rail.points.map((p) => p.x), zs = rail.points.map((p) => p.z);
  const x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4, z0 = Math.min(...zs) - 4, z1 = Math.max(...zs) + 4;
  const steel = mat(0x8e9094, { pat: P.metal, metal: 0.6, rough: 0.4 }), cap = mat(0xc8c4d8, { glow: 0.5, mode: E.boostGlow });
  for (const c of ctx.chunks.values()) {
    const g = c.feature;
    if (g) for (let i = 0; i < g.count; i++) {
      const x = g.pos.a[i * 3], z = g.pos.a[i * 3 + 2];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const code = g.m4.a[i * 4 + 2], m = code === P.traverse ? steel : code === 32 * E.boostGlow ? cap : null;
      if (!m) continue;
      g.col.a.set(m.c, i * 3);
      g.m4.a.set([m.rough, m.metal, m.pat + 32 * m.mode, m.glow], i * 4);
    }
    const fx = c.fx;
    if (fx) for (let i = 0; i < fx.count; i++) {
      const x = fx.pos.a[i * 3], z = fx.pos.a[i * 3 + 2];
      if (Math.hypot(x - rail.points[0].x, z - rail.points[0].z) < 4) fx.col.a.set(cap.c, i * 3);
    }
  }
}
