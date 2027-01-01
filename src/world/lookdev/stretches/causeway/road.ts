// The deck surface: fine asphalt, street and circuit paint, baked floodlight and soft kart shadows.
import * as THREE from 'three';
import { pbrGlsl, pbrUniforms } from '../../../../render/materials';
import { extendMaterial } from '../../../../render/lighting/shared';
import { FIELD_ADOPT, FIELD_KEEP, fieldGlsl } from '../../../../render/lighting/step/night-field/api';
import { beamGain, movingLoop, withLoop } from '../../stretch/light';
import { MAP0, MAP1, SPAN } from './flood';
import { BEND, LIFT, S0, S1, type Deck } from './plan';

export const KARTS = 6;

class Strip {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; info: number[] = []; idx: number[] = [];
  rows(list: number[], cols: number, at: (s: number, c: number) => { p: number[]; n: number[]; d: number; info: number[] }) {
    const base = this.pos.length / 3;
    for (const s of list) for (let c = 0; c <= cols; c++) {
      const v = at(s, c / cols);
      this.pos.push(...v.p); this.nor.push(...v.n); this.uv.push(v.d, s); this.info.push(...v.info);
    }
    for (let r = 0; r + 1 < list.length; r++) for (let c = 0; c < cols; c++) {
      const a = base + r * (cols + 1) + c, b = a + cols + 1;
      this.idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('cUv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('cInfo', new THREE.Float32BufferAttribute(this.info, 4));
    g.setIndex(this.idx); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export function roadGeometry(D: Deck) {
  const st = new Strip();
  const row = (ramp: boolean) => (s: number, c: number) => {
    const hw = D.hw(s), d = (c * 2 - 1) * (hw + 0.1);
    const rise = ramp ? D.rise(Math.min(s, D.hop!.s1)) : 0;
    const g = (D.p(s + 0.5, 0)[1] - D.p(s - 0.5, 0)[1]) + (ramp ? (D.rise(Math.min(s + 0.25, D.hop!.s1)) - D.rise(s - 0.25)) / 0.5 : 0);
    const a = D.p(s, 0), b = D.p(s + 1, 0), l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / l, fz = (b[2] - a[2]) / l;
    // Dip under the boost pads so their panels stay on top.
    const dip = D.pads.some((p) => s > p.s0 - 1 && s < p.s1 + 1) ? 0.036 : 0;
    const q = D.p(s, 1), x = q[1] - a[1];
    const n = new THREE.Vector3(-fx * g - (q[0] - a[0]) * x, 1, -fz * g - (q[2] - a[2]) * x).normalize();
    return { p: D.p(s, d, LIFT - dip + rise), n: [n.x, n.y, n.z], d, info: [hw, D.t.lineOffset(0, s), ramp ? 1 : 0, 0] };
  };
  const range = (a: number, b: number, step: number) => { const n = Math.max(1, Math.ceil((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  if (D.hop) {
    st.rows(range(S0, D.hop.s0, 2), 8, row(false));
    st.rows(range(D.hop.s0, D.hop.s1, 1), 8, row(true));
    st.rows(range(D.hop.s1, S1, 2), 8, row(false));
  } else st.rows(range(S0, S1, 2), 8, row(false));

  // The skill ledge beside the bend shares the same surface.
  if (D.ledge > 0) {
    const P = D.t.data.paths[D.ledge], pads = D.t.data.pads.filter((p) => p.path === D.ledge);
    st.rows(range(0, P.length, 2), 4, (s, c) => {
      const q = D.t.sampleAt(D.ledge, s), d = (c * 2 - 1) * q.halfWidth;
      const dip = pads.some((p) => Math.abs(p.s - s) < p.length / 2 + 2) ? 0.046 : 0;
      const p = D.t.pointAt(D.ledge, s, d, LIFT - 0.008 - dip), l = D.t.locateOn(0, p.x, p.y, p.z, q.mainS);
      return { p: [p.x, p.y, p.z], n: [0, 1, 0], d: l.offset, info: [D.hw(l.s), D.t.lineOffset(0, l.s), 0, 1] };
    });
    // Rows were written with ledge distance; replace it with main distance.
    const n = st.uv.length / 2;
    for (let i = 0; i < n; i++) if (st.info[i * 4 + 3] === 1) st.uv[i * 2 + 1] = D.t.locateOn(0, st.pos[i * 3], st.pos[i * 3 + 1], st.pos[i * 3 + 2], 1540).s;
  }
  return st.geometry();
}

const f = (v: number) => v.toFixed(2);

const PARS = /* glsl */ `
uniform sampler2D cMap; uniform sampler2D cNoise; uniform sampler2D cGrain;
uniform vec4 cEnv;   // lamps on, 1/exposure, flood gain, daylight contrast
uniform vec4 cKart[${KARTS}];  // x, z, forward x, forward z
uniform vec4 cKartB[${KARTS}]; // strength, y, shadow throw x, z
varying vec2 vCUv; varying vec4 vCInfo; varying vec3 vCW; varying vec3 vCN;
float cH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cLine(float d, float w, float fw) { return clamp((w - abs(d)) / fw + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / fw); }
float cBand(float x, float a, float b, float fw) { return clamp((x - a) / fw + 0.5, 0.0, 1.0) * clamp((b - x) / fw + 0.5, 0.0, 1.0); }
`;

const body = (hop: [number, number]) => /* glsl */ `
float cVis = 1.0; vec3 cSheen = vec3(0.0);
{
  vec2 uv = vCUv; float d = uv.x, s = uv.y, hw = vCInfo.x, line = vCInfo.y, ledge = vCInfo.w;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float fx = max(abs(dx.x), abs(dy.x)) + 0.002, fy = max(abs(dx.y), abs(dy.y)) + 0.002, fw = max(fx, fy);
  float on = cEnv.x, inv = cEnv.y;
  vec3 N = normalize(vCN);
  vec3 toE = cameraPosition - vCW; float dist = length(toE); vec3 V = toE / dist;
  vec4 L = textureLod(cMap, vec2((s - ${f(MAP0)}) / ${f(MAP1 - MAP0)}, d / ${f(SPAN)} * 0.5 + 0.5), 0.0);
  float walled = smoothstep(0.3, 0.7, L.g) * (1.0 - step(0.5, ledge));
  float edge = hw - abs(d);

  vec4 n1 = textureGrad(cNoise, uv / 41.0, dx / 41.0, dy / 41.0), n2 = textureGrad(cNoise, uv / 7.1, dx / 7.1, dy / 7.1);
  vec2 sk = vec2(0.35, 0.012);
  float streak = textureGrad(cNoise, uv * sk, dx * sk, dy * sk).g;

  // Fine, well-kept circuit asphalt.
  vec4 ga = textureGrad(cGrain, uv / 1.3, dx / 1.3, dy / 1.3);
  vec3 rel = vec3(1.0 + (ga.r - 0.5) * 0.7); float hgt = ga.g; vec2 tilt = (ga.ba * 2.0 - 1.0) * 0.2; float rough = 0.86;
  #ifdef PBR_API
  if (pbrReady() > 0.0) {
    PbrSample ps = pbrSample(PBR_ASPHALT_RACE, uv, dx, dy);
    rel = max(mix(vec3(1.0), ps.rel, 1.15), vec3(0.2)); hgt = ps.height; tilt = ps.normal * 0.6; rough = clamp(ps.rough, 0.7, 0.95);
  }
  #endif
  vec3 alb = vec3(0.1, 0.099, 0.097) * rel * (0.9 + 0.2 * n1.r) * (0.94 + 0.12 * n2.b);
  // Paving passes laid lane by lane, each with its own faint tone.
  float ld = d + 1.7, lane = floor(ld / 3.4);
  alb *= 0.97 + 0.06 * cH(vec2(lane, 3.0));
  // Wheel paths polished into each lane.
  float wp = abs(abs(mod(ld, 3.4) - 1.7) - 0.85);
  alb *= 1.0 - 0.07 * exp(-wp * wp / 0.12) * (0.6 + 0.8 * streak);

  // Rubber laid down along the racing line, heavier into the bend.
  float bend = smoothstep(${f(BEND[0] - 50)}, ${f(BEND[0] + 10)}, s);
  float off = d - line;
  float rub = exp(-off * off / 3.2) * (0.35 + 0.65 * streak);
  alb *= 1.0 - rub * (0.1 + 0.16 * bend);
  rough -= rub * 0.08;

  // Street paint kept under the circuit: lane dashes and double yellow at the left kerb.
  float main_ = 1.0 - step(0.5, ledge);
  float street = (1.0 - step(${f(BEND[0] - 10)}, s)) * main_;
  float circuit = (1.0 - street) * main_;
  float white = 0.0, yellow = 0.0;
  float dash = cBand(mod(s, 9.0), 0.0, 3.0, fy);
  float lx = mod(ld + 1.7, 3.4) - 1.7;
  white = cLine(lx, 0.06, fx) * dash * cBand(ld, -7.5, 4.0, fx) * street;
  yellow = max(cLine(edge - 0.45, 0.05, fx), cLine(edge - 0.68, 0.05, fx)) * step(0.0, d) * street;
  // One row of lane arrows.
  float ar = s - 1432.0;
  if (ar > 0.0 && ar < 6.0 && ld > -6.8 && ld < 6.8) {
    float ax = mod(ld, 3.4) - 1.7;
    float shaft = cLine(ax, 0.09, fx) * cBand(ar, 0.0, 3.8, fy);
    float head = clamp(((6.0 - ar) * 0.2 - abs(ax)) / fx + 0.5, 0.0, 1.0) * step(3.8, ar);
    white = max(white, max(shaft, head));
  }
  // Circuit edge lines along the whole stretch.
  float entry = (1.0 - step(1324.0, s)) * street;
  float inset = mix(1.3, 1.9, circuit);
  white = max(white, cLine(edge - inset, 0.1, fx) * main_);
  // Expansion joints over the piers.
  float joint = cLine(mod(s - 1340.0, 64.0) - 32.0, 0.06, fy) * main_;

  vec3 paint = vec3(0.0); float cover = 0.0;
  float keep = 0.78 + 0.22 * smoothstep(0.2, 0.7, n2.a * 0.6 + hgt * 0.4);
  keep *= 1.0 - 0.3 * rub;
  // Green run-off outside the bend.
  float runoff = cBand(edge, -0.2, inset - 0.1, fx) * walled * circuit * step(0.0, d);
  if (runoff > 0.0) { paint = vec3(0.06, 0.2, 0.08); cover = runoff * 0.92; }
  // Red and white kerb inside the apex.
  float kerb = cBand(edge, 0.2, inset - 0.1, fx) * (circuit + entry) * step(d, 0.0);
  if (kerb > 0.0) {
    float k = cBand(fract(s / 4.0), 0.25, 0.75, fy / 4.0);
    paint = mix(vec3(0.42, 0.05, 0.04), vec3(0.6), k); cover = kerb;
    tilt.y += (fract(s) - 0.5) * 0.3 * kerb * (1.0 - smoothstep(0.05, 0.3, fy));
  }
  // Chevrons on the hop.
  if (vCInfo.z > 0.5) {
    float cx = abs(mod(d, 4.8) - 2.4), cy = mod(s - ${f(hop[0])} + cx * 0.7, 3.0);
    yellow = max(cBand(cy, 1.0, 1.5, fy) * step(cx, 1.4) * step(1.2, edge), cBand(s, ${f(hop[1] - 0.5)}, ${f(hop[1] + 1)}, fy));
    white = 0.0;
  }
  // The ledge carries a hatched margin.
  if (ledge > 0.5) white = cLine(fract((d + s) / 2.4) - 0.5, 0.08, fw / 2.4) * step(edge, -0.3) * 0.7;
  alb = mix(alb, paint * mix(vec3(1.0), rel, 0.6), cover * keep);
  alb = mix(alb, vec3(0.58, 0.38, 0.06), yellow * keep);
  alb = mix(alb, vec3(0.6, 0.6, 0.58), white * keep);
  float pm = max(max(white, yellow), cover) * keep;
  rough = mix(rough, 0.68, pm); tilt *= 1.0 - 0.5 * pm;
  alb = mix(alb, vec3(0.03), joint * 0.7);

  // Drain grates along the barrier foot.
  float gq = mod(s, 16.0) - 8.0;
  if (abs(gq) < 0.4 && edge > 0.05 && edge < 0.35 && walled > 0.5) alb = vec3(0.035) * (1.0 + step(0.5, fract(gq * 14.0)) * (1.0 - smoothstep(0.01, 0.05, fy)));

  float ao = mix(1.0, mix(0.55, 1.0, smoothstep(0.0, 1.2, edge)), walled);

  // Soft occlusion and cast shadow under each kart.
  float occ = 0.0, cast_ = 0.0;
  for (int i = 0; i < ${KARTS}; i++) {
    vec4 K = cKart[i], B = cKartB[i];
    if (B.x <= 0.0) break;
    vec2 r = vCW.xz - K.xy;
    if (dot(r, r) > 16.0 || abs(vCW.y - B.y) > 1.5) continue;
    vec2 sd = vec2(-K.w, K.z);
    vec2 q = vec2(dot(r, sd), dot(r, K.zw));
    vec2 e = q / vec2(0.95, 1.3);
    float body = exp(-dot(e, e) * 1.6);
    vec2 tq = (abs(q) - vec2(0.6, 0.625)) / vec2(0.24, 0.3);
    float tyre = exp(-dot(tq, tq) * 1.3);
    occ = max(occ, B.x * (1.0 - (1.0 - 0.62 * body) * (1.0 - 0.7 * tyre)));
    vec2 r2 = r - B.zw;
    vec2 e2 = vec2(dot(r2, sd), dot(r2, K.zw)) / vec2(1.05, 1.35);
    cast_ = max(cast_, B.x * exp(-dot(e2, e2) * 1.5));
  }
  cVis = 1.0 - occ;

  vec3 dp1 = dFdx(vCW), dp2 = dFdy(vCW), p2 = cross(dp2, N), p1 = cross(N, dp1);
  vec3 T = p2 * dx.x + p1 * dy.x; vec3 Bt = p2 * dx.y + p1 * dy.y;
  float tl = max(dot(T, T), dot(Bt, Bt));
  if (tl > 1e-24) { float iv = inversesqrt(tl); T *= iv; Bt *= iv; }
  tilt *= mix(1.0, 0.45, on);
  vec3 Np = normalize(N + T * tilt.x + Bt * tilt.y);
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.5, 1.0); metalnessFactor = 0.0;
  normal = normalize((viewMatrix * vec4(Np, 0.0)).xyz);

  // Steepen the falloff so the lit side reads against the far side.
  float E = pow(L.r * 4.0 / 1.1, 1.7) * 1.1 * 1.25 * cEnv.z * on * inv;
  // Ease in from the deck before the stretch.
  E *= mix(0.6, 1.0, smoothstep(${f(S0)}, ${f(S0 + 20)}, s));
  // Relief under the raking floodlight.
  float relief = clamp(1.0 + tilt.x * 2.2, 0.75, 1.25);
  vec3 lamp = vec3(1.0, 0.97, 0.92);
  float lit = cVis * (1.0 - 0.55 * cast_);
${fieldGlsl('  E *= '+FIELD_KEEP+';')}  // Broad, faint sheen of dry asphalt seen toward the lamps.
  vec3 Lw = normalize(T * 1.0 + N * 0.9);
  float sp = pow(max(dot(reflect(-V, Np), Lw), 0.0), 6.0);
  cSheen = lamp * E * on * sp * (0.014 + 0.012 * rub) * lit * (0.7 + 0.6 * n2.a);
  #ifdef SR_LIT
  srAO = ao * cVis; srSkyVis = mix(0.85, 0.35, on); srWetMask = 0.25; srPuddleMask = 0.0; srSurfaceHeight = hgt; srOwnFixtures = 1.0;
  srLocalIrradiance = lamp * E * relief * lit / max(cVis, 0.05);
  #endif
}
`;

const AFTER = /* glsl */ `
{
  float day = 1.0 - cEnv.x;
  reflectedLight.indirectDiffuse *= mix(1.0, 0.8, day * cEnv.w);
  reflectedLight.directDiffuse *= mix(1.0, 1.12, day * cEnv.w) * mix(1.0, cVis, 0.6);
  reflectedLight.indirectSpecular *= 0.45;
  reflectedLight.directSpecular *= mix(0.15, 0.5, cEnv.x);
  reflectedLight.indirectSpecular += cSheen;
}
`;

/** Only moving effects stay live on the baked deck. */
function movingOnly(src: string) {
  const chunk = withLoop(movingLoop('0.15', false));
  return chunk ? src.replace('#include <lights_fragment_begin>', () => chunk) : '#define SR_NO_DIRECT\n' + src;
}

export interface RoadUniforms { cMap: { value: THREE.Texture }; cNoise: { value: THREE.Texture }; cGrain: { value: THREE.Texture }; cEnv: { value: THREE.Vector4 }; cKart: { value: THREE.Vector4[] }; cKartB: { value: THREE.Vector4[] } }

export function roadMaterial(u: RoadUniforms, hop: [number, number], lite: boolean, scans: boolean) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.name = 'causeway-road'; m.userData.pbr = 'own';
  return extendMaterial(m, {
    id: `causeway-road-${lite ? 1 : 0}${scans ? 1 : 0}`, uniforms: { ...u, ...(scans ? pbrUniforms : {}) },
    apply(s) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cUv; attribute vec4 cInfo; varying vec2 vCUv; varying vec4 vCInfo; varying vec3 vCW; varying vec3 vCN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCUv = cUv; vCInfo = cInfo; vCW = transformed; vCN = objectNormal;');
      const src = s.fragmentShader.replace('#include <common>', () => '#include <common>\n' + (scans ? pbrGlsl : '') + PARS)
        .replace('#include <lights_physical_fragment>', () => body(hop) + '\n#include <lights_physical_fragment>')
        .replace('#include <aomap_fragment>', () => AFTER + '\n#include <aomap_fragment>');
      // The floodlights carry the deck, so headlights add nothing here.
      s.fragmentShader = FIELD_ADOPT + beamGain(lite ? '#define SR_NO_DIRECT\n' + src : movingOnly(src), '0.0');
    },
  });
}
