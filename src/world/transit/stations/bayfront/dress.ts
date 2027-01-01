/** Surface patterns, artwork texture and screen door leaves for Bayfront station. */
import * as THREE from 'three';
import { toGeometry } from '../../kit/material';
import { MeshBuf, P, type Surf } from '../../kit/mesh';
import { flatLight } from '../../kit/moving';
import type { Dressing, FinishHint } from '../../runtime/dress';
import { canvasTexture } from '../../runtime/texture';
import { drawArt, prioUV } from './art';

const head = /* glsl */ `
uniform sampler2D uBfArt;
float bfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tH(i), tH(i + vec2(1, 0)), f.x), mix(tH(i + vec2(0, 1)), tH(i + 1.0), f.x), f.y); }
float bfLine(float d, float w, float fw) { return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / max(fw, 1e-4), 0.0, 1.0); }
float bfJoint(vec2 uv, vec2 size, float w, float fw) { vec2 q = (0.5 - abs(fract(uv / size) - 0.5)) * size; return bfLine(min(q.x, q.y), w, fw); }
vec2 bfArris(vec2 g, vec2 size, float w, float fw) {
  vec2 f = fract(g) - 0.5, d = (0.5 - abs(f)) * size;
  return sign(f) * (1.0 - smoothstep(0.0, w + fw, d)) * clamp(w * 1.5 / fw, 0.0, 1.0);
}
// Scattered stone chips: x coverage, y tone.
vec2 bfChips(vec2 p, float scale, float keep) {
  vec2 q = p * scale, i = floor(q), f = fract(q) - 0.5;
  float h = tH(i), h2 = tH(i + 31.7);
  vec2 o = (vec2(h, h2) - 0.5) * 0.4;
  vec2 d = f - o; d.x *= 0.7 + h2 * 0.8;
  float r = 0.14 + 0.16 * fract(h * 13.1);
  return vec2((1.0 - smoothstep(r - 0.06, r + 0.04, max(length(d), abs(d.x + d.y) * 0.8))) * step(keep, fract(h2 * 7.7)), fract(h * 5.3));
}
vec3 bfTerrazzo(vec3 base, vec2 p, vec2 dx, vec2 dy, float fw) {
  vec4 a = textureGrad(uAlb, vec3(p / 2.0, 1.0), dx / 2.0, dy / 2.0);
  vec4 b = textureGrad(uAlb, vec3(p.yx / 1.1 + 0.37, 2.0), dx.yx / 1.1, dy.yx / 1.1);
  vec3 c = base * (1.0 + (a.r / 0.6 - 1.0) * 0.6 + (b.r / 0.6 - 1.0) * 0.4);
  float fade = 1.0 - smoothstep(0.004, 0.016, fw);
  if (fade > 0.0) {
    vec2 k = bfChips(p, 38.0, 0.55), k2 = bfChips(p + 3.1, 70.0, 0.5);
    vec3 chip = k.y > 0.45 ? base * vec3(1.45, 1.44, 1.4) : base * 0.65;
    c = mix(c, chip, k.x * fade * 0.7);
    c = mix(c, k2.y > 0.5 ? base * 1.5 : base * 0.6, k2.x * fade * 0.6);
  }
  return c;
}
// View direction in the station frame.
vec3 bfView() { vec3 V = normalize(vTW - cameraPosition); return vec3(V.x * uAxis.x - V.z * uAxis.y, V.y, V.x * uAxis.y + V.z * uAxis.x); }
// Soft sheen of the room below on a satin metal ceiling: broad pools of light and shade.
float bfSheen(vec3 p, vec2 tilt) {
  vec3 V = bfView();
  vec2 d = normalize(V.xz + 1e-4) + tilt;
  vec2 q = p.xz + d * min(2.6 / max(V.y, 0.06), 30.0);
  return 0.78 + 0.36 * smoothstep(0.15, 0.85, bfN(q / 6.0 + 11.0)) + 0.1 * (bfN(q / 2.5 + 3.0) - 0.5);
}
`;

const patterns = /* glsl */ `
if (pat >= 64) {
  float fw = max(length(tdx) + length(tdy), 0.0015) * 0.7;
  vec3 an = abs(vTNrm);
  vec2 wp = an.y > 0.7 ? vTPos.xz : vec2(an.x > an.z ? vTPos.z : vTPos.x, vTPos.y);
  float up = vTPos.y + 8.0;
  float near = 1.0 - smoothstep(0.01, 0.05, fw);
  if (pat == 64 || pat == 65 || pat == 78) { // polished terrazzo floors
    vec2 sz = pat == 78 ? vec2(0.6) : pat == 65 ? vec2(0.8) : vec2(1.2);
    vec2 g = vTUv / sz, cell = floor(g);
    float id = tH(cell), id2 = tH(cell + 17.0);
    float j = bfJoint(vTUv, sz, 0.002, fw);
    vec3 base = tAlb;
    if (pat == 64 && vTPos.y < -9.0) { // paler boarding zone along the screen doors
      float e = abs(vTPos.x) - 5.98;
      base *= mix(1.0, 1.18, smoothstep(-fw, fw, e) * (1.0 - step(38.5, abs(vTPos.z))));
    }
    if (pat == 65) { // concentric dark bands
      float rr = length(vTUv), k = mod(rr, 2.6);
      float s = smoothstep(1.9 - fw, 1.9 + fw, k) * (1.0 - smoothstep(2.6 - fw, 2.6, k));
      base = mix(base, vec3(0.055, 0.057, 0.062), s);
      j = max(j, max(bfLine(k - 1.9, 0.003, fw), bfLine(min(k, 2.6 - k), 0.003, fw)));
    }
    tAlb = bfTerrazzo(base, vTUv + vec2(id, id2) * 5.3, tdx, tdy, fw) * (1.0 - 0.25 * j); tCav = 1.0 - 0.2 * j;
    tR += j * 0.2;
    tBump = bfArris(g, sz, 0.005, fw) * 0.15;
  } else if (pat == 66) { // vitreous enamel artwork
    vec3 a = textureGrad(uBfArt, vTUv, tdx, tdy).rgb;
    float j = vTUv.y > 0.37 ? bfJoint(vTPos.zy, vec2(1.6, 0.8), 0.004, fw) : 0.0;
    if (vTUv.y <= 0.37 && tE < 0.12) a = mix(vec3(dot(a, vec3(0.3, 0.59, 0.11))), a, 0.85);
    if (vTUv.y > 0.37) a = max(mix(vec3(dot(a, vec3(0.3, 0.59, 0.11))), a, 1.2), 0.0);
    tAlb = a * tAlb * (1.0 - 0.6 * j); tE = max(tE, 0.08);
    if (vTUv.y > 0.37) { vec3 V = bfView(); tAlb += 0.03 * smoothstep(0.55, 0.9, bfN(vec2(wp.x * 0.5 + V.z * 4.0, wp.y * 0.6))); }
  } else if (pat == 67 || pat == 82) { // speckled granite cladding
    vec2 sz = pat == 82 ? vec2(2.4, 1.6) : vec2(1.2, 0.6), g = vTUv / sz;
    float id = tH(floor(g)), j = bfJoint(vTUv, sz, 0.002, fw) * 0.7;
    vec4 a = textureGrad(uAlb, vec3(vTUv / 0.9 + id, 2.0), tdx / 0.9, tdy / 0.9);
    tAlb *= (a.r / 0.6) * (1.0 - 0.4 * j);
    tCav = 1.0 - 0.3 * j; tR += j * 0.3;
    tBump = bfArris(g, sz, 0.008, fw) * 0.6;
  } else if (pat == 68) { // satin metal wall panels
    vec2 sz = vec2(1.6, 0.8), g = vTUv / sz;
    float j = bfJoint(vTUv, sz, 0.005, fw);
    tAlb *= 1.0 - 0.65 * j; tCav = 1.0 - 0.5 * j; tR += j * 0.3;
    // satin panels catch a soft band of light that shifts with the viewer
    vec3 V = bfView(); float across = an.x > an.z ? V.z : V.x;
    tAlb *= 0.86 + 0.32 * bfN(vec2(wp.x * 0.35 + across * 3.0, wp.y * 0.5 + tH(floor(g)) * 0.3));
    tBump = (fract(g) - 0.5) * (tH(floor(g) + 9.0) - 0.5) * 0.05 + bfArris(g, sz, 0.012, fw) * 0.8;
  } else if (pat == 69 || pat == 83) { // metal ceilings; 83 is the perforated platform ceiling
    vec2 sz = pat == 83 ? vec2(1.2, 1.2) : vec2(2.4, 1.2), g = vTUv / sz;
    if (pat == 83) {
      float ax = abs(vTPos.x), pale = step(4.6, ax) * step(ax, 5.8) * (1.0 - step(38.5, abs(vTPos.z)));
      vec2 f = fract(vTUv * 70.0) - 0.5; float hole = mix(1.0 - smoothstep(0.2, 0.32, length(f)), 0.25, clamp(fw * 70.0, 0.0, 1.0));
      float rim = bfJoint(vTUv, sz, 0.012, fw), j = bfJoint(vTUv, sz, 0.003, fw);
      vec3 perf = mix(tAlb * (1.0 - 0.4 * hole), tAlb * 1.35, rim * 0.8);
      tAlb = mix(perf, vec3(0.36, 0.36, 0.355), pale) * (1.0 - 0.4 * j);
      tM = mix(tM, 0.1, pale); tR = mix(tR, 0.5, pale); tCav = 1.0 - 0.3 * j;
      if (vTNrm.y < -0.7) tAlb *= mix(bfSheen(vTPos, vec2(0.0)), 1.0, 0.5 + 0.5 * pale);
    } else {
      float j = bfJoint(vTUv, sz, 0.004, fw);
      tAlb *= 1.0 - 0.5 * j; tCav = 1.0 - 0.4 * j;
      if (vTNrm.y < -0.7) tAlb *= bfSheen(vTPos, (vec2(tH(floor(g)), tH(floor(g) + 3.0)) - 0.5) * 0.04);
    }
    tBump = (vec2(tH(floor(g)), tH(floor(g) + 3.0)) - 0.5) * 0.07 + bfArris(g, sz, 0.01, fw) * 0.5;
  } else if (pat == 70) { // four-bar tactile guide
    float u = vTUv.x / 0.1, bar = mix(bfLine((fract(u) - 0.5) * 0.1, 0.02, fw), 0.4, clamp(fw * 12.0 - 0.3, 0.0, 1.0));
    tAlb = mix(vec3(0.3, 0.295, 0.29), tAlb, bar); tM *= bar; tR = mix(0.2, tR, bar);
    tBump = vec2((fract(u) - 0.5) * 2.0 * bar * near, 0.0);
  } else if (pat == 73) { // floor markings
    float j = bfJoint(wp, vec2(0.6), 0.002, fw);
    tAlb *= 1.0 - 0.3 * j;
  } else if (pat == 75) { // louvred light trough in modules of slightly different output
    float along = vTPos.x + vTPos.z, k = along / 1.2, id = tH(vec2(floor(k), floor(vTPos.y))), w = max(fwidth(along), 0.002);
    float gap = bfLine((0.5 - abs(fract(k) - 0.5)) * 1.2, 0.012, w);
    float slat = mix(bfLine((fract(along * 10.0) - 0.5) * 0.1, 0.012, w), 0.24, clamp(w * 15.0, 0.0, 1.0));
    tE *= (0.9 + 0.2 * id) * (1.0 - 0.8 * gap) * (1.0 - 0.6 * slat);
  } else if (pat == 76) { // striped frit glazing around the void
    float u = wp.x, w = max(fwidth(u), 0.001);
    float fu = u * 9.0, id = tH(vec2(floor(fu), 3.0)), f = fract(fu), ww = w * 9.0;
    float s = mix(smoothstep(0.25 + id * 0.5 - ww, 0.25 + id * 0.5 + ww, f), 0.5, clamp(ww * 2.5, 0.0, 1.0));
    float hgt = vTPos.y + 10.9, bay = floor(u / 1.5), bid = tH(vec2(bay, 1.0));
    vec3 low = mix(tAlb * 0.3, tAlb * 1.0, s);
    vec3 high = mix(tAlb * 0.16, tAlb * 0.95, s * 0.8);
    float refl = bfLine(fract((u * 0.25 + hgt * 0.4) / 3.0) - 0.5, 0.02, 0.02) * step(0.4, bid);
    high += vec3(0.25, 0.25, 0.23) * refl;
    float split = step(1.1, hgt);
    float bar = max(bfLine((0.5 - abs(fract(u / 1.5) - 0.5)) * 1.5, 0.025, w), max(bfLine(hgt - 1.1, 0.03, w), bfLine(hgt - 2.1, 0.03, w)));
    tAlb = mix(mix(low, high, split) * (0.92 + 0.16 * bid), vec3(0.3, 0.3, 0.29), bar);
    tR = mix(0.35, 0.25, split); tM = bar * 0.5;
  } else if (pat == 77) { // ribbed fascia washed by the trough above; uv.y runs up the slope
    float w = max(fwidth(vTUv.x), 0.001), rib = mix(bfLine((fract(vTUv.x * 8.0) - 0.5) * 0.125, 0.01, w), 0.16, clamp(w * 12.0, 0.0, 1.0));
    float k = floor(vTUv.x / 1.2), id = tH(vec2(k, 4.0)), seam = bfLine((0.5 - abs(fract(vTUv.x / 1.2) - 0.5)) * 1.2, 0.006, w);
    float wash = (0.25 + 0.75 * vTUv.y * vTUv.y) * (0.8 + 0.4 * id);
    tAlb *= (1.0 - 0.6 * rib) * (1.0 - 0.6 * seam);
    tE = 0.3 + wash * 0.55; tCav = 0.12;
  } else if (pat == 79) { // underpass mirror: a soft image of the opposite wall
    vec3 V = normalize(vTW - cameraPosition);
    vec3 R = reflect(V, vec3(vTNrm.x * uAxis.x + vTNrm.z * uAxis.y, vTNrm.y, -vTNrm.x * uAxis.y + vTNrm.z * uAxis.x));
    vec3 r = vec3(R.x * uAxis.x - R.z * uAxis.y, R.y, R.x * uAxis.y + R.z * uAxis.x);
    float t = min(6.2 / max(abs(r.z), 0.04), 80.0);
    vec3 h = vec3(vTPos.x + r.x * t, up + r.y * t, r.z * t);
    vec3 c;
    if (h.y > 2.95) {
      float k = (2.95 - up) / max(r.y, 0.01); vec2 q = vec2(vTPos.x + r.x * k, abs(r.z * k));
      vec2 d = (fract(q / vec2(2.4, 2.0)) - 0.5) * vec2(2.4, 2.0);
      float edge = min(q.y, 6.2 - q.y);
      c = edge < 1.0 ? vec3(0.1, 0.098, 0.095) : vec3(0.26, 0.255, 0.25) * (0.94 + 0.1 * tH(floor(q / 0.6)));
      c += 1.6 * (1.0 - smoothstep(0.08, 0.16, length(d))) * step(1.0, edge) + vec3(0.9, 0.82, 0.7) * (1.0 - smoothstep(0.0, 0.12, abs(edge - 1.0)));
    } else if (h.y < 0.0) {
      float k = -up / min(r.y, -0.01); vec2 q = vec2(vTPos.x + r.x * k, abs(r.z * k));
      c = vec3(0.15, 0.145, 0.14) * (0.93 + 0.14 * tH(floor(q / 0.6))) * (0.7 + 0.5 * smoothstep(0.0, 8.0, k));
      c += 0.12 * smoothstep(0.6, 1.0, bfN(vec2(q.x * 0.8, q.y * 0.3)));
    } else {
      float m = (h.x - 41.0) / 3.4, i = floor(m + 0.5), d = abs(m - i) * 3.4;
      // repeated reflections recede into a dim corridor with rows of lamps
      float depth = fract(h.x / 3.4);
      c = vec3(0.12, 0.12, 0.122) * (0.6 + 0.8 * smoothstep(0.0, 3.0, h.y));
      c += vec3(0.22, 0.21, 0.2) * smoothstep(1.7, 2.3, h.y) * (1.0 - smoothstep(2.5, 2.7, h.y));
      c += vec3(0.6) * (1.0 - smoothstep(0.02, 0.06, length(vec2((fract(h.x / 1.2) - 0.5) * 1.2, (h.y - 2.1) * 2.0))));
      c += vec3(0.1) * (1.0 - smoothstep(0.6, 1.3, h.y));
      c += vec3(0.05, 0.07, 0.16) * step(0.8, fract(h.x / 9.0)) * step(1.4, h.y) * step(h.y, 1.6);
      c *= 0.85 + 0.3 * depth;
      vec2 bu = vec2((2048.0 + mod(i + 3.0, 6.0) * 340.0 + clamp((h.x - 41.0 - i * 3.4) / 1.5 + 0.5, 0.0, 1.0) * 340.0) / 4096.0, 1.0 - (1600.0 + (1.0 - h.y / 3.0) * 700.0) / 2560.0);
      c = mix(c, textureLod(uBfArt, bu, 2.0).rgb * 0.4, 1.0 - smoothstep(0.73, 0.77, d));
      c *= 1.0 - 0.7 * smoothstep(2.75, 2.85, h.y);
    }
    float j = bfJoint(vec2(wp.x, up), vec2(1.5, 10.0), 0.004, fw);
    tAlb = c * (1.0 - 0.6 * j); tE = 1.0; tM = 0.0; tR = 0.8;
  } else if (pat == 80) { // linear air grille
    float u = an.y > 0.7 ? vTPos.x : vTPos.y, w = max(fwidth(u), 0.001);
    float s = mix(bfLine((fract(u * 25.0) - 0.5) * 0.04, 0.01, w), 0.5, clamp(w * 30.0, 0.0, 1.0));
    tAlb *= mix(1.1, 0.3, s); tCav = mix(1.0, 0.6, s);
  } else if (pat == 84) { // glass fin lit from its root; uv.y runs up the fin
    float root = vTUv.y * vTUv.y, id = tH(floor(vTPos.xz * 4.5)), grp = 0.45 + 0.9 * bfN(vTPos.xz / 1.3);
    tAlb *= (0.25 + 0.95 * root) * (0.75 + 0.5 * id) * grp; tE = 0.3 + 0.6 * root;
  } else if (pat == 81) { // frosted green glass
    float j = bfJoint(vec2(wp.x, 1.0), vec2(1.4, 100.0), 0.006, fw);
    float g = 0.9 + 0.15 * bfN(wp * 0.8);
    tAlb *= g * (1.0 - 0.5 * j); tE = 0.3;
  }
  // Deepen the falloff between pools of light on the main finishes.
  if (tE < 0.3) tAlb *= clamp(0.7 + 0.3 * dot(vTLight.rgb, vec3(0.3333)), 0.76, 1.22);
}
`;

/** Screen door leaf carrying the blue priority boarding band and an arrow roundel. */
function leaf() {
  const o = new MeshBuf(), H = 2.25, fr: Surf = { c: 0x1c1f24, r: 0.45, m: 0.3 }, decal: Surf = { c: 0xd0d0d0, p: 66, r: 0.4, e: 0.15 };
  o.box(fr, -0.025, 0.02, 0, 0.025, H, 0.07); o.box(fr, -0.025, 0.02, 0.93, 0.025, H, 1); o.box(fr, -0.025, 0.02, 0, 0.025, 0.14, 1); o.box(fr, -0.025, H - 0.08, 0, 0.025, H, 1);
  for (const s of [-1, 1]) {
    const rot = (s * Math.PI) / 2, x = s * 0.01;
    o.panel(decal, x, 1.95, 0.5, 0.84, 0.26, rot, prioUV);
    // roundel with an arrow pointing toward the jamb
    const N = 16, cy = 1.15, cz = 0.62, ink: Surf = { c: 0x8a8c8e, r: 0.5 };
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 * s, b = ((i + 1) / N) * Math.PI * 2 * s;
      const at = (t: number, r: number): [number, number, number] => [x, cy + Math.sin(t) * r, cz + Math.cos(t) * r];
      o.quad(ink, at(a, 0.13), at(a, 0.15), at(b, 0.15), at(b, 0.13), undefined, 0);
    }
    const tip: [number, number, number] = [x, cy, cz - 0.09], t1: [number, number, number] = [x, cy + 0.08, cz + 0.06], t2: [number, number, number] = [x, cy - 0.08, cz + 0.06];
    if (s > 0) o.quad(ink, t2, tip, t1, t1, undefined, 0); else o.quad(ink, t1, tip, t2, t2, undefined, 0);
    o.panel({ c: 0x6a6c6e, r: 0.5, p: P.flat }, x, 0.95, 0.5, 0.86, 0.02, rot);
  }
  return toGeometry(flatLight(o.build(), 1.1));
}

/** Wear, scanned detail and per-panel variation come from the shared finish. */
const finishes: Record<number, FinishHint> = {
  64: { kind: 'granite', detail: 0.35, cell: [1.2, 1.2] }, 65: { kind: 'granite', detail: 0.4, cell: [0.8, 0.8] }, 78: { kind: 'marble', detail: 0.6, cell: [0.6, 0.6] },
  66: { kind: 'paint', detail: 0.15 }, 67: { kind: 'granite', detail: 0.6, cell: [1.2, 0.6] }, 82: { kind: 'granite', detail: 0.6, cell: [2.4, 1.6] },
  68: { kind: 'alu', detail: 0.7, cell: [1.6, 0.8] }, 69: { kind: 'alu', detail: 0.6, cell: [2.4, 1.2] }, 83: { kind: 'alu', detail: 0.6, cell: [1.2, 1.2] },
  70: { kind: 'alu', detail: 0.6 }, 73: { kind: 'floor', detail: 0.4 }, 76: { kind: 'alu', detail: 0.3 }, 80: { kind: 'alu', detail: 0.5 },
};
const uBfArt: THREE.IUniform = { value: null };
export const dressBayfront: Dressing = {
  id: 'bayfront', head, patterns, finishes, uniforms: { uBfArt },
  attach({ chunk }) {
    const tex = canvasTexture(drawArt());
    uBfArt.value = tex;
    const doors = chunk('core').children.find((c): c is THREE.InstancedMesh => (c as THREE.InstancedMesh).isInstancedMesh);
    const geo = doors ? leaf() : null;
    if (doors && geo) doors.geometry = geo;
    return { dispose() { tex.dispose(); geo?.dispose(); uBfArt.value = null; } };
  },
};
