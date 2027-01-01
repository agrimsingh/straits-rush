// Automatic decorators: route other teams' uber materials through the shared scans inside PBR_REGION.
// Every patch checks for the anchors it needs and leaves unfamiliar shaders, and hosts that bring
// their own hero scans, alone. Asphalt keeps its albedo; only its night roughness is steadied.
import type * as THREE from 'three';
import { extendMaterial, inject } from '../../lighting/shared/shader';
import { glslName, scanIndex } from './catalog';
import { PBR_HOSTS } from './config';
import { pbrGlsl } from './glsl';
import { pbrUniforms } from './store';

const S = (n: string) => `PBR_${glslName(n)}`;
const imap = (name: string, list: (string | null)[]) => `const int ${name}[${list.length}] = int[${list.length}](${list.map((n) => (n ? scanIndex(n) : -1)).join(',')});`;
const swap = (src: string, a: string, b: string) => src.split(a).join(b);
const has = (src: string, ...need: string[]) => need.every((n) => src.includes(n));

const COMMON = /* glsl */ `
float pbrLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 pbrGain(vec3 rel, float k) { return clamp(1.0 + (rel - 1.0) * k * pbrState.w, 0.15, 3.0); }
// Filtered coverage of a line of half width w at distance d.
float pbrLine(float d, float w, float f) { f = max(f, 1e-4); float e = max(w, f * 0.5); return (1.0 - smoothstep(e - f * 0.5, e + f * 0.5, d)) * min(1.0, w * 2.0 / f); }
void pbrSpot(int id, vec2 m, vec2 cell, vec2 size, float chance, float seed, float amt, vec2 dx, vec2 dy, inout vec3 alb, inout float rough) {
  #ifdef PBR_NO_DECALS
  return;
  #endif
  vec3 r; vec2 uv = pbrScatter(m, cell, size, chance, seed, r);
  if (uv.x < 0.0) return;
  vec2 sz = min(size * (0.7 + 0.6 * r.y), cell);
  pbrApplyDecal(pbrDecal(id, uv, dx / sz, dy / sz), amt * (0.6 + 0.8 * fract(r.z * 9.1)) * pbrState.w, alb, rough);
}
// A run of decals along x between y0 and y0 + h.
void pbrBand(int id, vec2 m, float w, float y0, float h, float chance, float seed, float amt, vec2 dx, vec2 dy, inout vec3 alb, inout float rough) {
  #ifdef PBR_NO_DECALS
  return;
  #endif
  float v = (m.y - y0) / h;
  if (v <= 0.0 || v >= 1.0) return;
  float c = floor(m.x / w);
  vec3 r = pbrHash3(vec2(mod(c, 487.0), seed));
  if (r.x > chance) return;
  float u = m.x / w - c;
  pbrApplyDecal(pbrDecal(id, vec2(r.y > 0.5 ? 1.0 - u : u, v), dx / vec2(w, h), dy / vec2(w, h)), amt * (0.5 + r.z) * pbrState.w, alb, rough);
}
// Flush access cover on a footway. Returns its coverage.
float pbrCoverPlate(vec2 m, float cell, float chance, vec2 dx, vec2 dy, float k, inout vec3 alb, inout float rough) {
  #ifdef PBR_NO_DECALS
  return 0.0;
  #endif
  vec2 c = floor(m / cell);
  vec3 r = pbrHash3(mod(c, 487.0) + 41.0);
  if (r.x > chance) return 0.0;
  const float sz = 0.66;
  vec2 uv = (m - c * cell - (cell - sz) * r.yz) / sz;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 0.0;
  PbrDecal d = pbrDecal(PBRD_MANHOLE, uv, dx / sz, dy / sz);
  float a = d.alpha * k;
  alb = mix(alb, d.color * 0.8 + alb * 0.25, a); rough = mix(rough, 0.7, a);
  return a;
}
`;

type Patch = (f: string) => string | null;
type VPatch = (v: string) => string | null;
const done = new WeakSet<THREE.Material>();
function patch(m: THREE.Material, id: string, fn: Patch, vfn?: VPatch) {
  if (done.has(m) || m.userData.pbr === 'own') return;
  done.add(m);
  m.userData.pbr = id;
  extendMaterial(m, {
    id: `pbr-${id}${PBR_HOSTS.decals ? '' : '-bare'}`, order: 20, uniforms: pbrUniforms,
    apply(sh) {
      if (sh.fragmentShader.includes('#define PBR_API') || !sh.fragmentShader.includes('#include <common>')) return;
      const vs = vfn ? vfn(sh.vertexShader) : sh.vertexShader;
      if (vs === null) return;
      const out = fn(sh.fragmentShader)?.replace('#define PBR_API', PBR_HOSTS.decals ? '#define PBR_API' : '#define PBR_API\n#define PBR_NO_DECALS');
      if (out) { sh.fragmentShader = out; sh.vertexShader = vs; }
    },
  });
}
const head = (f: string, extra = '') => inject(f, 'common', pbrGlsl + COMMON + extra);

// ---------- trackside ----------
const TS_ANCHOR = 'diffuseColor = vec4(alb, alpha); roughnessFactor = clamp(rgh, 0.04, 1.0);';
// The standard barrier profile is recognised by the exact distances along its cross-section.
const TS_VERT = 'vUvT = aUv; vMat = aMat; vExt = aExt; vLit = aLit;';
const TS_BARRIER = /* glsl */ `
vPbrBar = 0.0;
if (abs(aMat.z - 1.0) < 0.5) {
  float v = aUv.y, o = aLit.y;
  bool hit = (v == 0.0 && abs(o - 0.55) < 0.002) || (abs(v - 0.5533) < 0.0006 && abs(o - 0.95) < 0.002) || (abs(v - 3.0396) < 0.0006 && abs(o - 0.6) < 0.002)
    || (o > 0.999 && (abs(v - 0.7233) < 0.0006 || abs(v - 1.3236) < 0.0006 || abs(v - 1.3943) < 0.0006 || abs(v - 1.6843) < 0.0006));
  vPbrBar = hit ? 1.0 : 0.0;
}`;
const tsVert: VPatch = (v) => !v.includes(TS_VERT) ? null : inject(swap(v, TS_VERT, TS_VERT + TS_BARRIER), 'common', 'varying float vPbrBar;');
const TS_SOLID = /* glsl */ `{
  vec2 du = dFdx(vUvT), dv = dFdy(vUvT);
  float cov = pbrCover(vW);
  float code = floor(vMat.z + 0.5);
  int pid = int(mod(code, 32.0));
  if (cov > 0.0 && code < 32.0 && (pid == 1 || pid == 2 || pid == 3 || pid == 4 || pid == 5 || pid == 13 || pid == 15 || pid == 17)) {
    vec3 wn = transpose(mat3(viewMatrix)) * normalize(vNormal);
    bool side = abs(wn.y) < 0.6;
    vec2 m = vUvT;
    float fp = sqrt(length(du) * length(dv));
    float fx = abs(du.x) + abs(dv.x);
    float near = 1.0 - smoothstep(0.04, 0.12, fp);
    vec3 a = alb; float r = rgh; vec2 b = bmp; float occ = ao;
    bool fresh = pid == 1;
    if (pid == 1) {
      // Precast barrier units, 4 m each. v runs up the profile from 0.3 m below ground.
      const float y0 = 0.3, top = 1.323;
      float unit = floor(m.x / 4.0), ux = m.x - unit * 4.0;
      vec3 h = pbrHash3(vec2(mod(unit, 487.0), 5.0));
      PbrSample s = pbrSample(${S('concrete-barrier')}, m + h.xy * 9.0, du, dv);
      float batch = pbrHash(vec2(mod(floor(unit / 5.0), 487.0), 9.0));
      a = vColor.rgb * pbrGain(s.rel, 1.15) * (0.9 + 0.16 * h.z) * (0.95 + 0.1 * batch);
      a *= mix(vec3(0.98, 1.0, 1.02), vec3(1.04, 1.0, 0.95), fract(h.x * 3.7));
      r = clamp(0.84 + s.dRough * 1.2, 0.6, 1.0);
      // Each unit sits a little out of true.
      bool bar = vPbrBar > 0.99;
      b = s.normal * 1.4 + (bar ? (h.xy - 0.5) * vec2(0.07, 0.04) : vec2(0.0));
      float seg = min(ux, 4.0 - ux);
      float joint = pbrLine(seg, 0.014, fx);
      float bev = (1.0 - smoothstep(0.01, 0.06 + fx, seg)) * (1.0 - smoothstep(0.1, 0.4, fx));
      a *= (1.0 - 0.7 * joint) * (1.0 - 0.12 * bev);
      b.x += (ux < 2.0 ? -1.0 : 1.0) * bev * 0.7;
      occ *= 1.0 - 0.5 * joint;
      if (bar && m.y < top + 0.08 && side) {
        float k = near * (1.0 - 0.3 * uNight);
        // Contact shading where the unit meets the road.
        float up = max(m.y - y0, 0.0);
        occ *= mix(0.55, 1.0, smoothstep(0.0, 0.5, up));
        a *= mix(0.8, 1.0, smoothstep(0.0, 0.35, up));
        if (k > 0.0) {
          // Lifting sockets and the fork slots at the foot.
          vec2 q = vec2((ux < 2.0 ? ux - 0.9 : ux - 3.1), m.y - 1.08);
          float sock = (1.0 - smoothstep(0.03, 0.036 + fp, length(q))) * min(1.0, 0.06 / (fp + 0.01));
          a *= 1.0 - 0.65 * sock;
          b -= normalize(q + 1e-4) * sock * 0.6;
          vec2 sl = vec2(abs(abs(ux - 2.0) - 0.9) - 0.16, m.y - (y0 + 0.07));
          float slot = (1.0 - smoothstep(0.0, fp + 0.004, max(sl.x, sl.y))) * step(y0 - 0.1, m.y);
          a *= 1.0 - 0.6 * slot * k;
          pbrBand(PBRD_BASE_GRIME, m, 2.6, y0 - 0.05, 0.5, 0.8, 3.0, 0.55 * k, du, dv, a, r);
          pbrBand(h.y > 0.5 ? PBRD_LEAK : PBRD_LEAK_B, m, 2.0, top - 0.8, 0.8, 0.3, 8.0, 0.5 * k, du, dv, a, r);
          pbrBand(PBRD_SCUFF, m, 4.0, y0 + 0.3 + 0.2 * h.x, 0.35, 0.35, 21.0, 0.8 * k, du, dv, a, r);
        }
      }
    } else if (pid == 2) {
      bool bare = met > 0.6;
      PbrSample s = pbrSample(bare ? ${S('brushed-metal')} : ${S('painted-metal')}, m, du, dv);
      a *= pbrGain(s.rel, 1.5);
      r = clamp(r + s.dRough * 1.5, 0.15, 1.0);
      b += s.normal;
    } else if (pid == 3) {
      PbrSample s = pbrSample(${S('painted-metal')}, m, du, dv);
      a *= pbrGain(s.rel, 1.5); r = clamp(r + s.dRough * 1.5, 0.2, 1.0); b += s.normal;
      if (side) pbrBand(PBRD_SCUFF, m, 3.1, 0.35, 0.5, 0.5, 31.0, near, du, dv, a, r);
    } else if (pid == 13) {
      PbrSample s = pbrSample(${S('kerb')}, m, du, dv);
      a *= pbrGain(s.rel, 0.8); r = clamp(r + s.dRough * 1.5, 0.3, 1.0); b = s.normal;
      pbrSpot(PBRD_SCUFF, m, vec2(3.0, 1.3), vec2(2.2, 0.6), 0.3, 17.0, 0.5 * near, du, dv, a, r);
    } else if (pid == 15) {
      PbrSample s = pbrSample(${S('shanghai-plaster')}, m, du, dv);
      a *= pbrGain(s.rel, 1.2); b += s.normal; r = clamp(r + s.dRough, 0.4, 1.0);
    } else if (pid == 5 || pid == 17) {
      bool turn = pid == 5;
      PbrSample s = pbrSample(${S('timber-grain')}, turn ? m.yx : m, turn ? du.yx : du, turn ? dv.yx : dv);
      a *= pbrGain(s.rel, 1.3); b += turn ? s.normal.yx : s.normal; r = clamp(r + s.dRough, 0.3, 1.0);
    } else {
      PbrSample s = pbrSample(${S('asphalt-race')}, m * 2.0, du * 2.0, dv * 2.0);
      a *= pbrGain(s.rel, 0.8); b = s.normal * 0.6;
    }
    if (fresh) { a *= 1.0 - 0.2 * uWet; r *= 1.0 - 0.45 * uWet; }
    alb = mix(alb, a, cov); rgh = mix(rgh, r, cov); bmp = mix(bmp, b, cov); ao = mix(ao, occ, cov);
  }
}
`;
// Trackside surfaces keep the kit's layout, markings and drains; the scans replace its noise grain.
const TS_GRAIN = 'vec2 tuvDx = dFdx(vUvT), tuvDy = dFdy(vUvT);';
const TS_GRAIN_PARS = 'vec2 pbrBev = vec2(0.0); float pbrDr = 0.0;';
const TS_GRAIN_BODY = /* glsl */ `{
  float pc = id == 4 || id == 5 || id == 6 || id == 7 || id == 10 || id == 11 ? pbrCover(vW) : 0.0;
  if (pc > 0.0) {
    PbrSample ps;
    float k = 1.0;
    if (id == 4) {
      float row = floor(s / 0.28), off = tsH(vec2(row, 1.0)) * 4.0;
      vec2 q = vec2((d + off) / 3.2, s / 0.28);
      ps = pbrSampleCell(${S('timber-grain')}, fract(q).yx, vec2(0.28, 3.2), floor(q), tuvDx.yx, tuvDy.yx);
      ps.normal = ps.normal.yx; k = 3.0;
    } else if (id == 5) {
      vec2 q = vec2(d / 1.2 + mod(floor(s / 0.6), 2.0) * 0.5, s / 0.6);
      vec2 cid = floor(q), l = q - cid, sz = vec2(1.2, 0.6);
      ps = pbrSampleCell(${S('granite-grain')}, l, sz, cid, tuvDx, tuvDy);
      PbrSample coarse = pbrSampleCell(${S('concrete-floor')}, l, sz, cid + 17.0, tuvDx, tuvDy);
      ps.rel *= 1.0 + (coarse.rel - 1.0) * 0.4;
      vec2 e = min(l, 1.0 - l) * sz;
      float je = min(e.x, e.y), fp = sqrt(length(tuvDx) * length(tuvDy)), lod = (1.0 - smoothstep(0.03, 0.12, fp)) * pc;
      vec2 dir = e.x < e.y ? vec2(sign(l.x - 0.5), 0.0) : vec2(0.0, sign(l.y - 0.5));
      pbrBev = dir * 0.6 * lod * (1.0 - smoothstep(0.008, 0.04, je));
      ps.rel *= 1.0 - 0.12 * lod * (1.0 - smoothstep(0.0, 0.06, je));
      pbrDr = (pbrHash(mod(cid, 499.0) + 5.0) - 0.5) * 0.12 * lod;
      k = 1.5;
    } else if (id >= 10) {
      vec2 sz = id == 10 ? vec2(0.22, 0.11) : vec2(0.45, 0.28);
      float row = floor(s / sz.y);
      vec2 q = vec2(d / sz.x + mod(row, 2.0) * 0.5 + (id == 11 ? tsH(vec2(row, 3.0)) : 0.0), s / sz.y);
      ps = pbrSampleCell(id == 10 ? ${S('kerb')} : ${S('granite-grain')}, fract(q), sz, floor(q), tuvDx, tuvDy);
    } else { ps = pbrSample(id == 6 ? ${S('grass')} : ${S('soil')}, tuv, tuvDx, tuvDy); k = 0.6; }
    grain = mix(grain, clamp((pbrLum(ps.rel) - 1.0) * k * pbrState.w, -0.8, 1.5), pc);
    g1.gb = mix(g1.gb, 0.5 + ps.normal * 1.5, pc);
    pbrDr += ps.dRough * pc;
  }
}`;
const TS_BEVEL = 'rgh = 0.8; bmp = (g1.gb - 0.5) * 0.6 * nearF;';
const TS_ROAD = /* glsl */ `{
  vec2 du = dFdx(vUvT), dv = dFdy(vUvT);
  float cov = uNight > 0.0 ? pbrCover(vW) : 0.0;
  int id = int(vMat.y + 0.5);
  if (cov > 0.0 && id != 3 && id != 12) {
    float k = cov * uNight * (1.0 - uWet) * (1.0 - clamp(retro * 2.0, 0.0, 1.0));
    pbrCalm(0.78, 0.7, sqrt(length(du) * length(dv)), k, rgh, bmp);
    sheen *= 1.0 - 0.5 * k;
  }
}
`;
const trackside = (body: string, need: string, extra = ''): Patch => (f) =>
  has(f, TS_ANCHOR, need, 'float ao', 'float sheen', 'uWet', 'vUvT') ? swap(head(f, extra), TS_ANCHOR, body + TS_ANCHOR) : null;

// ---------- roads ----------
const RD_ANCHOR = 'if (vRdB.y < 0.0) metal *= mask;';
const RD_END = 'float flatN = 0.0;';
// asphalt, asphaltWorn, concrete, kerb, pavers, granite, cobble, timber, grass, soil, gravel, seawall, generic, grate, tactile
const RD_MAP = [null, null, 'concrete-floor', 'kerb', 'paving', 'granite', 'paving', 'timber', 'grass', 'soil', 'gravel', 'stone', 'painted-metal', null, null];
const RD_BODY = /* glsl */ `
  float pC = pbrCover(rdW) PBR_OWN;
  int pId = li < 15 && wear != 0 ? PBR_RD[li] : -1;
  float pJoint = 0.0;
  if (pC > 0.0 && pId >= 0 && !(li == 12 && (amt < 0.3 || pattern != 0))) {
    vec2 pm = base, pu = bx, pv = by;
    if (!level) { pm = mb; pu = mx / ms; pv = my / ms; }
    if (li == 2 && !level) pId = ${S('concrete-barrier')};
    if (li == 12 && abs(vRdB.y) > 0.6) pId = ${S('brushed-metal')};
    if (li == 8 && !level) pId = ${S('grass')};
    float gain = li == 12 ? 1.5 : li == 8 ? 1.0 : 1.4;
    PbrSample s;
    vec2 tn2;
    if (li == 5) {
      // Granite slabs laid on the host's own 4 x 8 lattice, so its per-slab ageing lines up.
      vec2 cell = uv * vec2(4.0, 8.0); cell.x += 0.5 * (1.0 - mod(floor(cell.y), 2.0));
      vec2 size = vec2(0.25, 0.125) / vRdA.y, id = floor(cell), l = cell - id;
      vec3 h = pbrHash3(mod(id, 499.0) + 3.0);
      s = pbrSampleCell(${S('granite-grain')}, l, size, id, bx, by);
      vec2 e = min(l, 1.0 - l) * size, f2 = abs(bx) + abs(by);
      float lod = 1.0 - smoothstep(0.15, 0.5, max(f2.x / size.x, f2.y / size.y));
      pJoint = max(pbrLine(e.x, 0.005, f2.x), pbrLine(e.y, 0.005, f2.y));
      float je = min(e.x, e.y);
      vec2 dir = e.x < e.y ? vec2(sign(l.x - 0.5), 0.0) : vec2(0.0, sign(l.y - 0.5));
      s.rel = pbrGain(s.rel, 1.2) * (1.0 + (h.z - 0.5) * 0.14 * lod) * (1.0 - 0.6 * pJoint) * (1.0 - 0.1 * lod * (1.0 - smoothstep(0.0, 0.04, je)));
      gain = 1.0;
      s.ao = 1.0 - 0.4 * pJoint; s.height = mix(0.6, 0.2, pJoint);
      s.dRough = s.dRough * 0.6 + (h.x - 0.5) * 0.08 * lod;
      tn2 = (s.normal * 0.7 + (h.xy - 0.5) * 0.025 + dir * 0.6 * (1.0 - smoothstep(0.0, 0.018, je))) * lod;
    } else {
      s = pbrSampleLod(pId, pm, pu, pv, 1.0 - smoothstep(0.08, 0.22, fp));
      tn2 = s.normal * (li == 8 ? 0.6 : 1.3);
      if (!level) {
        // The host bends along (base); undo the rotation into mb.
        float det = bx.x * by.y - bx.y * by.x;
        if (abs(det) > 1e-14) tn2 = vec2(dot(by.y * pu - bx.y * pv, tn2), dot(bx.x * pv - by.x * pu, tn2)) / det;
      }
    }
    vec3 pr = pbrGain(s.rel, gain) * mix(1.0, pbrBroad(pm, pu, pv), li == 8 ? 0.6 : 0.4);
    if (li == 8) { pr = mix(rel, pr, 0.5); tn2 = mix(tn, tn2, 0.5); }
    rel = mix(rel, pr, pC);
    rough = mix(rough, clamp(vRdB.x + s.dRough * 1.3, 0.05, 1.0), pC);
    occ = mix(occ, s.ao, pC);
    if (vRdB.y >= 0.0) mask = mix(mask, avg.y + s.height - 0.5, pC);
    tn = mix(tn, tn2, pC);
  }
  `;
const RD_WEAR = /* glsl */ `
  if (pC > 0.0 && pId >= 0 && (li == 2 || li == 3 || li == 4 || li == 5) && fp < 0.1) {
    float k = pC * (1.0 - smoothstep(0.05, 0.1, fp));
    vec2 pm = level ? base : mb, pu = level ? bx : mx / ms, pv = level ? by : my / ms;
    if (kind == 1) {
      // Joints between the host's kerb units.
      float per = pattern == 3 ? 0.5 : 0.75, u = fract(vRdUv.y / per);
      alb *= 1.0 - 0.6 * pbrLine(min(u, 1.0 - u) * per, 0.006, fp) * k;
    } else if (level) {
      if (li != 3) pbrSpot(PBRD_STAIN, pm, vec2(7.0), vec2(2.0), 0.2, 6.0, 0.5 * k, pu, pv, alb, rough);
      if (li == 5) { float c = pbrCoverPlate(pm, 9.0, 0.35, pu, pv, k, alb, rough); tn *= 1.0 - c; pJoint *= 1.0 - c; }
    } else if (li != 3) {
      alb *= 1.0 - 0.15 * k * (1.0 - smoothstep(0.0, 0.3, pm.y));
      pbrBand(PBRD_BASE_GRIME, pm, 2.4, 0.0, 0.5, 0.8, 3.0, 0.6 * k, pu, pv, alb, rough);
    }
  }
  if (pC > 0.0 && rdNight > 0.0 && level && (wear == 0 || wear == 1)) {
    float k = pC * rdNight;
    pbrCalm(kind == 3 ? 0.36 : wear == 0 ? 0.72 : max(vRdB.x, 0.7), kind == 3 ? 0.34 : 0.66, fp, k, rough, tn);
    rough = mix(rough, 0.75, pJoint * k);
  }
  `;
const roads: Patch = (f) => {
  if (!has(f, RD_ANCHOR, RD_END, 'vec2 mb = base;', 'rdNight', 'vec2 tn', 'occ = 1.0', 'vec3 alb')) return null;
  const own = f.includes('bool hero =') ? '* (hero ? 0.0 : 1.0)' : '';
  return swap(swap(head(f, imap('PBR_RD', RD_MAP)), RD_ANCHOR, RD_BODY.replace('PBR_OWN', own) + RD_ANCHOR), RD_END, RD_WEAR + RD_END);
};

const G_ANCHOR = 'vec4 gTapG(vec2 p, float sc, float l) { return textureGrad(gDetail, vec3(p / sc, l), gDx / sc, gDy / sc); }';
// noise, grass, slab, paver, concrete, ashlar, rock, timber, grain, soil, concreteWall, streak, granite, leaves
const G_MAP = [null, 'grass', 'granite', 'paving', 'concrete-floor', 'stone', 'concrete-floor', null, null, 'soil', 'concrete-barrier', null, 'granite-grain', 'foliage'];
const G_FN = /* glsl */ `float pbrGC = 0.0;
${imap('PBR_G', G_MAP)}
vec4 gTapG(vec2 p, float sc, float l) {
  int i = int(l + 0.5), id = PBR_G[i];
  if (pbrGC <= 0.0 || id < 0) return textureGrad(gDetail, vec3(p / sc, l), gDx / sc, gDy / sc);
  PbrSample s = pbrSample(id, p, gDx, gDy);
  float k = (i == 12 ? 1.5 : i == 13 || i == 1 ? 1.0 : 1.4) * pbrState.w;
  vec4 o = vec4(clamp(1.0 + (pbrLum(s.rel) * mix(1.0, s.ao, 0.5) - 1.0) * k, 0.1, 2.0) * 0.5, s.normal * (i == 1 ? 0.4 : 0.8) + 0.5, s.height);
  float w = i == 1 ? pbrGC * 0.5 : pbrGC;
  return w < 1.0 ? mix(textureGrad(gDetail, vec3(p / sc, l), gDx / sc, gDy / sc), o, w) : o;
}`;
const G_PAVE = 'gH = mix(0.5, d.a * (1.0 - joint) * (0.9 + h1 * 0.15), lod);';
// Wider, softer arrises, a little more slab-to-slab tone and dirt gathered in the joints.
const G_PAVE_BODY = /* glsl */ `
  if (pbrGC > 0.0) {
    float je = min(e.x, e.y), bw = clamp(sz.y * 0.04, 0.012, 0.025);
    float h3 = gHash(id + 7.9);
    vec2 dir = e.x < e.y ? vec2(sign(l.x - 0.5), 0.0) : vec2(0.0, sign(l.y - 0.5));
    float arris = (1.0 - smoothstep(jw, jw + bw, je)) * lod;
    float grime = (1.0 - smoothstep(0.0, 0.03 + 0.05 * h3, je)) * lod;
    vec3 c2 = gAlb * (1.0 + (h3 - 0.5) * 0.12 * lod) * mix(vec3(1.0), vec3(0.84, 0.82, 0.78), grime) * (1.0 - 0.25 * joint);
    vec2 n2 = ((d.gb - 0.5) * 0.4 + (vec2(h1, h2) - 0.5) * 0.03 + dir * arris * 0.55) * lod;
    float r2 = rough + (h1 - 0.5) * 0.1 * lod - wear * 0.06 + joint * 0.3;
    gAlb = mix(gAlb, c2, pbrGC); gN = mix(gN, n2, pbrGC); gRough = mix(gRough, r2, pbrGC);
    if (f < 0.08) {
      float k = pbrGC * (1.0 - smoothstep(0.04, 0.08, f));
      pbrSpot(PBRD_STAIN, p, vec2(8.0), vec2(2.2), 0.2, 6.0, 0.45 * k, gDx, gDy, gAlb, gRough);
      float cv = pbrCoverPlate(p, 10.0, 0.4, gDx, gDy, k, gAlb, gRough);
      gN *= 1.0 - cv; gGloss *= 1.0 - cv;
    }
  }`;
const G_START = 'gWx = dFdx(vGW); gWy = dFdy(vGW);';
const G_GLOSS = 'float gl = clamp(gGloss, 0.0, 1.2) * (vGUv.w > 0.5 ? 0.3 : 1.0);';
const G_CALM = /* glsl */ `
  if (pbrGC > 0.0 && gNight > 0.0 && gPor > 0.05 && vGUv.w < 0.5) {
    float k = pbrGC * gNight;
    gl *= 1.0 - 0.8 * k;
    vec2 t = gN;
    pbrCalm(max(roughnessFactor - 0.12 * gGloss, 0.45), 0.45, sqrt(length(gWx) * length(gWy)), k, roughnessFactor, t);
    gN = t;
    normal = normalize(mix(nonPerturbedNormal, normal, 1.0 - 0.65 * k));
  }`;
const ground: Patch = (f) => {
  if (!has(f, G_ANCHOR, G_START, 'gPor')) return null;
  let o = swap(head(f), G_ANCHOR, G_FN);
  o = swap(o, G_START, G_START + ' pbrGC = pbrCover(vGW);');
  if (has(o, G_PAVE, 'float jw', 'float wear', 'float stain')) o = swap(o, G_PAVE, G_PAVE + G_PAVE_BODY);
  return swap(o, G_GLOSS, G_GLOSS + G_CALM);
};

// ---------- buildings ----------
const B_ANCHOR = 'textureGrad(bDetail, vec3(uv / sf.x, float(mat)), dux / sf.x, duy / sf.x)';;
// Each entry: scan, then the kit's own layout (cols, rows, bond, joint width) so joints stay where authors expect them.
const B_MAP = ['concrete', 'plaster', 'cast-stone', 'granite-grain', 'brick', 'tile', 'aluminium', 'timber', 'roof', 'clay-tile', null, 'gravel', null, null, null, 'fabric',
  'painted-metal', null, null, null, null, 'granite-grain', 'grass', 'cast-stone'];
const B_LAY: Record<number, number[]> = { 0: [2, 2, 0, 0.016], 2: [3, 6, 0.5, 0.04], 3: [3, 4, 0, 0.022], 6: [3, 2, 0, 0.014], 21: [5, 5, 0.5, 0.03], 23: [1, 8, 0, 0.12] };
const B_GAIN: Record<number, number> = { 0: 2.6, 1: 1.8, 2: 1.8, 3: 1.2, 6: 1.8, 16: 1.6, 21: 1.0, 22: 0.9, 23: 1.4 };
const B_FN = /* glsl */ `${imap('PBR_B', B_MAP)}
const vec4 PBR_BL[24] = vec4[24](${B_MAP.map((_, i) => `vec4(${(B_LAY[i] ?? [0, 0, 0, 0]).map((v) => v.toFixed(3)).join(',')})`).join(',')});
const float PBR_BK[24] = float[24](${B_MAP.map((_, i) => (B_GAIN[i] ?? 1.3).toFixed(2)).join(',')});
vec3 pbrChroma = vec3(1.0);
vec4 pbrBDetail(vec3 tuv, vec2 gx, vec2 gy, float reach) {
  int mat = int(tuv.z + 0.5), id = mat < 24 ? PBR_B[mat] : -1;
  float cov = id < 0 ? 0.0 : pbrCover(vBWorld);
  if (cov <= 0.0) return textureGrad(bDetail, tuv, gx, gy);
  float sc = B_SURF[mat].x;
  vec2 m = tuv.xy * sc, dx = gx * sc, dy = gy * sc;
  float fp = sqrt(length(dx) * length(dy));
  vec4 L = PBR_BL[mat];
  PbrSample s; vec3 rel; vec2 n; float dr;
  if (L.x > 0.0) {
    vec2 size = sc / L.xy, g = m / size;
    g.x += mod(floor(g.y), 2.0) * L.z;
    vec2 cid = floor(g), l = g - cid;
    vec3 h = pbrHash3(mod(cid, 499.0) + 23.0);
    s = pbrSampleCell(id, l, size, cid, dx, dy);
    float lod = 1.0 - smoothstep(0.25, 0.7, fp / size.y);
    vec2 e = min(l, 1.0 - l) * size, f2 = abs(dx) + abs(dy);
    float jw = max(L.w * size.y * 0.6, 0.006);
    float j = max(pbrLine(e.x, jw, f2.x), pbrLine(e.y, jw, f2.y));
    rel = pbrGain(s.rel, PBR_BK[mat]) * (1.0 + (h.x - 0.5) * 0.16 * lod) * mix(vec3(1.0), vec3(1.03, 1.0, 0.96), h.y * lod);
    float jd = mat == 0 || mat == 6 ? 0.35 : 0.45;
    rel *= (1.0 - jd * j) * (1.0 + 2.0 * jd * jw * (1.0 / size.x + 1.0 / size.y));
    vec2 dir = e.x < e.y ? vec2(sign(l.x - 0.5), 0.0) : vec2(0.0, sign(l.y - 0.5));
    n = s.normal + dir * 0.4 * lod * (1.0 - smoothstep(0.0, jw * 3.0, min(e.x, e.y)));
    dr = s.dRough * 1.3 + (h.z - 0.5) * 0.16 * lod;
    if (mat == 0) {
      vec2 t = (fract(l * 4.0) - 0.5) * size * 0.25;
      rel *= 1.0 - 0.4 * (1.0 - smoothstep(0.012, 0.02 + fp, length(t))) * (1.0 - smoothstep(0.01, 0.04, fp));
    }
  } else {
    bool turn = mat == 7;
    s = pbrSampleLod(id, turn ? m.yx : m, turn ? dx.yx : dx, turn ? dy.yx : dy, 1.0 - smoothstep(0.15, 0.45, fp));
    rel = pbrGain(s.rel, PBR_BK[mat]) * mix(1.0, s.ao, 0.4);
    n = (turn ? s.normal.yx : s.normal) * 1.2;
    dr = s.dRough * 1.3;
  }
  // Keep part of the kit's broader mottling, which carries further than fine grain.
  if (mat == 0 || mat == 1 || mat == 16) rel *= mix(1.0, textureGrad(bDetail, tuv, gx * 3.0, gy * 3.0).b * 2.0, 0.6);
  float l = pbrLum(rel);
  pbrChroma = mix(vec3(1.0), clamp(rel / max(l, 0.05), 0.7, 1.4), cov);
  vec4 o = mix(vec4(n / 1.3 + 0.5, l * 0.5, 0.5 + dr), vec4(0.5), smoothstep(0.6, 1.0, reach));
  return cov < 1.0 ? mix(textureGrad(bDetail, tuv, gx, gy), o, cov) : o;
}
`;
const B_MIX = 'mix(1.0, tx.b * 2.0, 0.6 + 0.4 * min(grimeK, 1.5));';
const buildings: Patch = (f) => {
  const at = f.indexOf('struct BOut');
  if (at < 0 || !has(f, B_ANCHOR, 'vBWorld', 'B_SURF[')) return null;
  let o = f.slice(0, at) + pbrGlsl + COMMON + B_FN + f.slice(at);
  o = o.replace(/textureGrad\(bDetail, vec3\(uv \/ sf\.x, float\((w?mat)\)\), dux \/ sf\.x, duy \/ sf\.x\)/g, 'pbrBDetail(vec3(uv / sf.x, float($1)), dux / sf.x, duy / sf.x, foot / (sf.x * 0.06))');
  return swap(o, B_MIX, 'mix(1.0, tx.b * 2.0, 0.6 + 0.4 * min(grimeK, 1.5)) * pbrChroma;');
};

// ---------- landmarks ----------
const LM_END = 'diffuseColor.rgb = lmCol;';
const LM_BODY = /* glsl */ `{
  float cov = pbrCover(vLmWorld) * (1.0 - clamp(lmGlass, 0.0, 1.0)) PBR_OWN;
  int id = -1;
  bool cells = false;
  if (cov > 0.0 && lmMode != 0 && t8.z <= 0.0 && lmRough > 0.15) {
    bool metal = t0.y > 0.5;
    if (lmPat == 0) id = metal ? ${S('brushed-metal')} : t0.x < 0.6 ? ${S('painted-metal')} : ${S('plaster')};
    else if (lmPat == 1) id = ${S('concrete')};
    else if (lmPat == 2 || lmPat == 4) { id = t0.x < 0.7 || lmPat == 4 ? ${S('granite-grain')} : ${S('cast-stone')}; cells = true; }
    else if (lmPat == 3) { id = metal ? ${S('aluminium')} : ${S('concrete-white')}; cells = true; }
    else if (lmPat == 5) id = metal ? ${S('aluminium')} : ${S('concrete')};
    else if (lmPat == 6 || lmPat == 7 || lmPat == 8) id = ${S('aluminium')};
    else if (lmPat == 9 && lmWorldN.y > 0.8) id = ${S('grass')};
    else if (lmPat == 10) { id = ${S('kerb')}; cells = true; }
    else if (lmPat == 11) { id = ${S('timber-grain')}; cells = true; }
    else if (lmPat == 14) id = ${S('brushed-metal')};
  }
  if (id >= 0) {
    PbrSample s;
    if (cells) s = pbrSampleCell(id, lmF, lmCell, lmId + lmSeed, lmDu1, lmDu2);
    else s = pbrSample(id, lmNw, lmDu1, lmDu2);
    float gain = t0.y > 0.5 || lmPat == 0 ? 1.6 : lmPat == 3 ? 2.2 : 1.4;
    vec3 g = mix(vec3(1.0), pbrGain(s.rel, gain) * mix(1.0, pbrBroad(lmNw, lmDu1, lmDu2), 0.5), cov);
    lmCol *= g;
    if (lmMode == 2) lmEmit *= g;
    lmRough = clamp(lmRough + s.dRough * 1.3 * cov, 0.04, 1.0);
    lmBump += s.normal * 1.2 * cov;
    if (lmWorldN.y > 0.8 && (lmPat == 1 || lmPat == 2 || lmPat == 4)) pbrCalm(t0.x, 0.6, sqrt(length(lmDu1) * length(lmDu2)), cov * uLmNight, lmRough, lmBump);
  }
}
`;
const FU_ANCHOR = 'float down = smoothstep(0.2, 0.8, -fuN.y), upK';
const FU_BODY = /* glsl */ `{
  float cov = pbrCover(vLmWorld) PBR_OWN;
  vec3 wx = dFdx(fuP), wy = dFdy(fuP);
  if (cov > 0.0) {
    bool own = skin == 3 || skin == 7 || skin == 6;
    vec2 m = own ? vLmUv : fuQ;
    vec2 dx = own ? lmDu1 : fuWall ? vec2(dot(wx.xz, fuT), wx.y) : wx.xz;
    vec2 dy = own ? lmDu2 : fuWall ? vec2(dot(wy.xz, fuT), wy.y) : wy.xz;
    // Shanghai plaster on the stone, smoother cast stone on trim, clean render on the white cladding.
    bool white = wth < 0.4;
    int id = !fuWall && fuN.y > 0.6 ? ${S('granite-grain')} : white ? ${S('concrete-white')} : skin == 0 ? ${S('cast-stone')} : ${S('shanghai-plaster')};
    PbrSample s = pbrSample(id, m, dx, dy);
    // The same grain at a coarser scale keeps the stone legible from across the street.
    PbrSample c2 = pbrSampleLod(white ? ${S('concrete')} : ${S('cast-stone')}, m * 0.6 + 3.1, dx * 0.6, dy * 0.6, 1.0 - smoothstep(0.1, 0.3, fuPx));
    vec3 g = pbrGain(s.rel, white ? 1.8 : 1.2) * pbrGain(c2.rel, white ? 0.8 : 1.3 * min(wth, 1.0));
    alb *= mix(vec3(1.0), g, cov);
    rough += s.dRough * 1.3 * cov;
    bump += s.normal * 1.2 * cov;
    cav *= mix(1.0, 1.0 - s.normal.y * 1.0, cov);
    if (fuWall && fuMode == 1 && wth > 0.0 && fuPx < 0.15 && skin != 3 && skin != 7) {
      float k = cov * min(wth * 1.2, 1.2) * (1.0 - smoothstep(0.08, 0.15, fuPx));
      vec2 w = vec2(q.x, fuP.y);
      float ledge = w.y < 7.4 ? 7.3 : w.y < 18.2 ? 18.2 : w.y < 20.8 ? 20.7 : 28.0;
      pbrBand(PBRD_LEAK, w, 2.4, ledge - 2.6, 2.6, 0.55, ledge, 0.7 * k, dx, dy, alb, rough);
      pbrBand(PBRD_BASE_GRIME, w, 3.0, -0.1, 1.0, 1.0, 3.0, 0.5 * k, dx, dy, alb, rough);
    }
  }
}
`;
const FU_TILE = 'diffuseColor.rgb = alb;\n  roughnessFactor = 0.62 + 0.25 * clump;';
const FU_TILE_BODY = /* glsl */ `{
    float cov = pbrCover(vLmWorld) PBR_OWN;
    vec2 sc = vec2(1.0), tx = dFdx(wq) * sc, ty = dFdy(wq) * sc;
    if (cov > 0.0) {
      PbrSample s = pbrSampleLod(${S('clay-tile')}, wq * sc, tx, ty, 1.0 - smoothstep(0.15, 0.5, fuPx));
      vec3 t = vLmColor.rgb * pbrGain(s.rel, 1.3) * mix(1.0, s.ao, 0.6) * mix(vec3(0.88, 0.86, 0.88), vec3(1.08, 1.04, 1.0), smoothstep(0.25, 0.75, patchy));
      alb = mix(alb, t, cov * 0.75);
    }
  }
  `;
const landmarks: Patch = (f) => {
  if (!has(f, LM_END, 'vec2 lmBump', 'lmEmit', 'lmDu1', 'lmNw', 'uLmNight')) return null;
  // Surfaces the kit already scans keep their own.
  const own = f.includes('lmT(12, lmRow)') ? '* (lmT(12, lmRow).x > 0.5 ? 0.0 : 1.0)' : '';
  const put = (b: string) => swap(b, 'PBR_OWN', own);
  let o = swap(head(f), LM_END, put(LM_BODY) + LM_END);
  if (has(o, FU_ANCHOR, 'vec2 fuQ', 'cav = 1.0', 'vec2 bump')) {
    o = swap(o, FU_ANCHOR, put(FU_BODY) + FU_ANCHOR);
    if (has(o, FU_TILE, 'patchy')) o = swap(o, FU_TILE, put(FU_TILE_BODY) + FU_TILE);
  }
  return o;
};

// Other kit extensions: a restrained, world-projected layer chosen from the surface they end up with.
const LM_POST_AT = 'float lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);';
const LM_POST = /* glsl */ `{
  vec3 wx = dFdx(vLmWorld), wy = dFdy(vLmWorld);
  float cov = pbrCover(vLmWorld) * smoothstep(0.32, 0.45, roughnessFactor) * (1.0 - clamp(lmGlass, 0.0, 1.0)) PBR_OWN;
  #ifdef SR_LIT
  cov *= 1.0 - clamp(srIndoorMix, 0.0, 1.0);
  #endif
  vec3 c = diffuseColor.rgb;
  bool green = c.g > c.r * 1.15 && c.g > c.b * 1.3;
  float fp = sqrt(length(wx) * length(wy));
  if (cov > 0.0 && !green && lmPat != 9 && lmPat != 12 && fp < 0.2 && dot(lmWorldN, lmWorldN) > 0.25 && dot(normal, normal) > 0.25) {
    vec3 T, B;
    vec2 m = pbrFrame(vLmWorld, lmWorldN, T, B), dx = vec2(dot(wx, T), dot(wx, B)), dy = vec2(dot(wy, T), dot(wy, B));
    bool metal = metalnessFactor > 0.5;
    int id = metal ? ${S('brushed-metal')} : roughnessFactor < 0.6 ? ${S('concrete-white')} : lmWorldN.y > 0.7 ? ${S('concrete-floor')} : ${S('concrete')};
    PbrSample s = pbrSampleLod(id, m, dx, dy, 1.0 - smoothstep(0.08, 0.2, fp));
    vec3 g = mix(vec3(1.0), pbrGain(s.rel, metal || roughnessFactor < 0.6 ? 1.4 : 1.2), cov);
    diffuseColor.rgb *= g;
    if (lmMode == 2) totalEmissiveRadiance *= g;
    roughnessFactor = clamp(roughnessFactor + s.dRough * cov, 0.04, 1.0);
    vec3 off = (T * s.normal.x + B * s.normal.y) * cov;
    normal = normalize(normal + mat3(viewMatrix) * off);
  }
}
`;
const landmarkExt: Patch = (f) => {
  if (!has(f, LM_END, LM_POST_AT, 'lmWorldN', '#include <lights_physical_fragment>')) return null;
  const own = f.includes('lmT(12, lmRow)') ? '* (lmT(12, lmRow).x > 0.5 ? 0.0 : 1.0)' : '';
  return inject(head(f), 'lights_physical_fragment', swap(LM_POST, 'PBR_OWN', own), 'before');
};

/** Decorator for lookTuning.decorators. */
export function decoratePbr(m: THREE.Material, role: string) {
  if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || m.transparent) return;
  if (role === 'trackside:solid' && PBR_HOSTS.trackside) patch(m, 'ts-solid', trackside(TS_SOLID, 'int pid', 'varying float vPbrBar;'), tsVert);
  else if (role === 'trackside:surface' && PBR_HOSTS.trackside) patch(m, 'ts-road', (f) => {
    if (!has(f, TS_GRAIN, 'float tsH(', 'vec2 tuv', 'float grain', 'float retro')) return trackside(TS_ROAD, 'float rubberAmt')(f);
    const o = trackside('rgh += pbrDr * (1.0 - clamp(retro * 2.0, 0.0, 1.0));\n' + TS_ROAD, 'float rubberAmt', TS_GRAIN_PARS)(f);
    return o && swap(swap(o, TS_GRAIN, TS_GRAIN + TS_GRAIN_BODY), TS_BEVEL, TS_BEVEL + ' bmp += pbrBev;');
  });
  else if (role === 'buildings' && PBR_HOSTS.buildings) patch(m, 'buildings', buildings);
  else if (role === 'roads' && PBR_HOSTS.roads) patch(m, 'roads', (f) => roads(f) ?? ground(f));
  else if (role === 'landmarks' && PBR_HOSTS.landmarks) patch(m, 'landmarks', landmarks);
  else if (role === 'landmarks:ext' && PBR_HOSTS.landmarks) patch(m, 'landmarks-ext', landmarkExt);
}

/** Role for hosts that extend without naming one. */
export function pbrRoleOf(m: THREE.Material, kind?: unknown): string | null {
  if (m.name === 'buildings-uber' || (kind === 'buildings' && !m.name)) return 'buildings';
  if (m.name === 'roads-uber' || m.name === 'roads-ground') return 'roads';
  if (m.name === 'landmark-opaque' || m.name === 'landmark-double' || m.name === 'landmark-fullerton-r2') return 'landmarks';
  // Custom extensions repurpose the kit's inputs, so they get a generic layer after their own code.
  const k = m.userData.landmarkKind;
  if ((k === 'opaque' || k === 'double') && m.name.startsWith('landmark-') && !/supertree|lea|foliage|tree|glass/i.test(m.name)) return 'landmarks:ext';
  return null;
}
