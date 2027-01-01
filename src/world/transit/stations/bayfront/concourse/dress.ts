/** Shader patterns of the concourse additions, layered over the station's dressing. All artwork shares `uBfArt`. */
import type * as THREE from 'three';
import type { Dressing, FinishHint } from '../../../runtime/dress';
import { drawArt, withoutArt } from '../art';
import { C } from './finish';
import { drawMural } from './mural';
import { drawSheet } from './sheet';
import { ART_H, ART_W, artTexture, artWidth } from './texture';

const patterns = /* glsl */ `
if (pat >= ${C.gfx} && pat <= ${C.marble}) {
  float cfw = max(length(tdx) + length(tdy), 0.0015) * 0.7;
  vec3 can = abs(vTNrm);
  vec2 cp = can.y > 0.7 ? vTPos.xz : vec2(can.x > can.z ? vTPos.z : vTPos.x, vTPos.y);
  float cw = max(length(fwidth(cp)), 0.0015);
  if (pat == ${C.gfx}) {
    tAlb *= textureGrad(uBfArt, vTUv, tdx, tdy).rgb;
  } else if (pat == ${C.mural}) { // enamel panels of the ship collage
    vec3 a = textureGrad(uBfArt, vTUv, tdx, tdy).rgb;
    float j = bfLine((0.5 - abs(fract(vTPos.z / 1.6) - 0.5)) * 1.6, 0.002, cw);
    a = mix(vec3(dot(a, vec3(0.3, 0.59, 0.11))), a, 0.85);
    tAlb = a * (1.0 - 0.3 * j); tE = 0.16;
  } else if (pat == ${C.ring}) {
    if (vTUv.y > 1.5) { // glass fin lit from both ends; uv.x = fin + position along it, uv.y = 2 + height
      float id = tH(vec2(floor(vTUv.x), 5.0)), u = fract(vTUv.x), v = clamp(vTUv.y - 2.0, 0.0, 1.0);
      float ends = exp(-min(u, 1.0 - u) * 5.5), root = v * v;
      float grp = 0.8 + 0.4 * bfN(vTPos.xz / 1.5);
      float lit = (0.16 + 2.6 * ends + 0.35 * root) * (0.75 + 0.5 * id) * grp;
      tAlb = mix(vec3(0.42, 0.62, 0.52), vec3(0.9, 1.0, 0.94), clamp(ends * 1.3, 0.0, 1.0));
      tE = lit + 0.5 * (1.0 - smoothstep(0.0, 0.06, v));
      tCav = 0.4;
    } else { // the source behind the fins: bright coves at both rims
      float k = fract(vTUv.x), id = tH(vec2(floor(vTUv.x), 5.0)), w = fwidth(vTUv.x);
      float d = min(vTUv.y, 1.0 - vTUv.y), cove = exp(-d * 6.0);
      float gap = mix(smoothstep(0.0, 0.25, min(k, 1.0 - k)), 0.7, clamp(w * 1.2, 0.0, 1.0));
      tAlb = mix(vec3(0.5, 0.68, 0.6), vec3(1.0), cove);
      tE = (0.35 + 6.0 * cove) * mix(0.35, 1.0, gap) * (0.9 + 0.2 * id);
    }
    // In reflections only a few small glints remain.
    if (uMirror.z > 0.5) { tE = step(0.93, tH(vec2(floor(vTUv.x / 6.0), 9.0))) * 0.7 * step(0.05, vTUv.y) * step(vTUv.y, 0.3); tAlb = vec3(0.5); }
  } else if (pat == ${C.floor}) { // rotunda floor: bullseye, then concentric bands
    float rr = length(vTUv), w = max(fwidth(rr), 0.002);
    vec3 base = tAlb, dark = vec3(0.06, 0.062, 0.066), mid = tAlb * 0.55;
    float band = (smoothstep(1.1 - w, 1.1 + w, rr) - smoothstep(2.0 - w, 2.0 + w, rr));
    float grey = (smoothstep(2.0 - w, 2.0 + w, rr) - smoothstep(3.3 - w, 3.3 + w, rr));
    float k = mod(max(rr - 3.3, 0.0), 2.4);
    band = max(band, step(3.3, rr) * (smoothstep(1.7 - w, 1.7 + w, k) - smoothstep(2.4 - w, 2.4, k)));
    base = mix(mix(base, mid, grey), dark, band);
    vec2 g = vTUv / 0.8, id = floor(g), q = (0.5 - abs(fract(g) - 0.5)) * 0.8;
    float j = (1.0 - smoothstep(0.002, 0.003 + cfw, min(q.x, q.y))) * clamp(0.01 / cfw, 0.0, 1.0);
    vec2 p = vTUv + tH(id) * 5.0;
    tAlb = bfTerrazzo(base, p, tdx, tdy, cfw) * (1.0 - 0.25 * j); tR += j * 0.2;
  } else if (pat == ${C.studs}) { // tactile warning studs
    vec2 q = (fract(vTPos.xz / 0.06) - 0.5) * 0.06;
    float w = max(length(dFdx(vTPos.xz)) + length(dFdy(vTPos.xz)), 0.001);
    float d = mix(1.0 - smoothstep(0.011, 0.015, length(q)), 0.15, clamp(w * 40.0, 0.0, 1.0));
    tAlb = mix(vec3(0.32, 0.31, 0.3), tAlb * 1.3, d); tM *= d; tR = mix(0.3, 0.35, d);
  } else if (pat == ${C.plaster}) {
    tAlb *= 0.93 + 0.1 * bfN(cp * 0.9) + 0.05 * (bfN(cp * 7.0) - 0.5);
    tR += (bfN(cp * 2.0) - 0.5) * 0.15;
  } else if (pat == ${C.timber}) { // vertical boards with grain
    float b = floor(cp.x / 0.14), id = tH(vec2(b, 3.0));
    float grain = bfN(vec2(cp.x * 60.0 + id * 20.0, cp.y * 1.5));
    float j = bfLine((0.5 - abs(fract(cp.x / 0.14) - 0.5)) * 0.14, 0.003, cw);
    tAlb *= (0.82 + 0.3 * id) * (0.88 + 0.24 * mix(grain, 0.5, clamp(cw * 40.0, 0.0, 1.0))) * (1.0 - 0.5 * j);
    tCav = 1.0 - 0.4 * j;
  } else if (pat == ${C.frost}) { // frosted glazing with a dim room behind
    float n = bfN(cp * vec2(1.6, 0.8)) * 0.6 + bfN(cp * 4.0) * 0.2;
    float up = clamp((vTPos.y + 8.0) / 2.4, 0.0, 1.0);
    tAlb *= 0.7 + 0.35 * n + 0.25 * up;
    tE *= 0.6 + 0.6 * up + 0.3 * n;
  } else if (pat == ${C.disc}) { // floating disc of the rotunda, in square panels
    float j = bfJoint(vTPos.xz, vec2(1.5), 0.004, cw);
    tAlb *= (0.95 + 0.08 * tH(floor(vTPos.xz / 1.5))) * (1.0 - 0.4 * j);
    tE = 0.16;
  } else if (pat == ${C.marble}) { // honed mall stone
    vec2 sz = vec2(1.2, 0.8), g = cp / sz; float id = tH(floor(g));
    float j = bfJoint(cp, sz, 0.003, cw);
    float vein = bfN(cp * vec2(1.3, 3.0) + id * 9.0 + bfN(cp * 2.0) * 1.5);
    tAlb *= (0.93 + 0.12 * id) * (0.95 + 0.1 * vein) * (1.0 - 0.35 * j);
    tR += (id - 0.5) * 0.08 + j * 0.2;
  }
  // Baked occlusion also dims self-lit surfaces inside recesses.
  if (pat != ${C.ring} && pat != ${C.mural}) tE *= mix(0.45, 1.0, vTCol.a);
}
`;

const finishes: Record<number, FinishHint> = {
  [C.gfx]: { kind: 'none' }, [C.mural]: { kind: 'none' }, [C.ring]: { kind: 'none' },
  [C.floor]: { kind: 'granite', detail: 0.35, cell: [0.8, 0.8] }, [C.studs]: { kind: 'none' },
  [C.plaster]: { kind: 'plaster', detail: 0.4 }, [C.timber]: { kind: 'wood', detail: 0.5 }, [C.frost]: { kind: 'none' },
  [C.disc]: { kind: 'paint', detail: 0.2, wear: 0 }, [C.marble]: { kind: 'marble', detail: 0.5, cell: [1.2, 0.8], space: 'pos' },
};

/** The station artwork with the concourse mural and graphics in its spare rows. */
function artwork(width: number) {
  const full = drawArt(false), g = full.getContext('2d')!;
  drawMural(g); drawSheet(g);
  if (width >= ART_W) return full;
  const c = document.createElement('canvas'); c.width = width; c.height = (width * ART_H) / ART_W;
  const s = c.getContext('2d', { willReadFrequently: true })!;
  s.imageSmoothingQuality = 'high'; s.drawImage(full, 0, 0, c.width, c.height);
  full.width = full.height = 0;
  return c;
}

/** Adds the concourse patterns to the station's dressing and takes over its artwork texture. */
export function withConcourse(d: Dressing): Dressing {
  return {
    ...d, id: d.id + '-concourse', patterns: (d.patterns ?? '') + patterns,
    finishes: { ...d.finishes, ...finishes },
    attach(o) {
      const art = d.uniforms?.uBfArt;
      if (typeof document === 'undefined' || !art) return d.attach?.(o);
      const base = withoutArt(() => d.attach?.(o));
      (art.value as THREE.Texture | null)?.dispose();
      const tex = artTexture(artwork(artWidth(o.ctx.quality.level)), o.ctx.renderer);
      art.value = tex;
      return { ...base, dispose() { base?.dispose(); tex.dispose(); art.value = null; } };
    },
  };
}
