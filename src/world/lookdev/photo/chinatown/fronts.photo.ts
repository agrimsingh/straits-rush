// Lays generated facade photographs over the triangles the buildings layer is drawing right now.
// Each face is a projection volume; the overlay redraws the host's own triangles inside it, so the
// photograph follows every recess, column and level of detail of the modelled building.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import { bindSharedUniforms, fogGlsl, frameTargets } from '../../../../render/lighting/shared';
import { filmicCurve } from '../../../../render/post/tonemap';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import { photoLayer, type PhotoBuilt, type PhotoContext, type QuadSurface } from '../core/api';

/** Per-face data in `extra.faces`, parallel to the manifest's quad surfaces. */
interface FaceExtra { front: number; back: number; tol?: number; glow?: number; gain?: number; mix?: number; glass?: number }
const CONTRAST = 1.08, SAT = 1.1, SHEEN = 0.5;

interface FaceExtra { front: number; back: number; tol?: number; glow?: number; gain?: number; mix?: number; glass?: number }
export interface Look { mix: number; gain: number; contrast: number; sat: number; side: number; relief: number; sheen: number; warm: number }
export const LOOK: Look = { mix: 1, gain: 1, contrast: 1, sat: 1, side: 0, relief: 1, sheen: 0.5, warm: 0 };

interface Face { o: THREE.Vector3; t: [number, number]; n: [number, number]; w: number; h: number; front: number; back: number; box: THREE.Box3 }

const SKIP = /shadow|mirror|text|clear|glass|transmit|rooms|fade/;
const MAX = 16;

const VERT = /* glsl */ `
attribute float aFace;
uniform vec4 fO[${MAX}], fT[${MAX}];
varying vec3 vW; varying vec3 vN; varying vec3 vL; flat varying int vF;
void main() {
  int i = int(aFace + 0.5); vF = i;
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vW = w; vN = normalize(mat3(modelMatrix) * normal);
  vec3 d = w - fO[i].xyz; vec2 t = fT[i].xy;
  vL = vec3(dot(d.xz, t), d.y, dot(d.xz, vec2(-t.y, t.x)));
  // Sit just in front of the host surface along the view ray.
  vec3 e = cameraPosition - w; float l = length(e);
  w += e / max(l, 1e-3) * min(l * 0.5, 0.03 + l * 0.003);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D tMap; uniform sampler2D tInv; uniform sampler2D tDepth; uniform vec4 fE[${MAX}];
uniform vec4 fO[${MAX}], fT[${MAX}], fR[${MAX}], fD[${MAX}];
uniform vec2 kTex; uniform float kOut, kW;
varying vec3 vW; varying vec3 vN; varying vec3 vL; flat varying int vF;
const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
vec3 inv(vec3 c) { vec3 u = (clamp(c, 0.0, 1.0) * 255.0 + 0.5) / 256.0; return exp2(vec3(textureLod(tInv, vec2(u.r, 0.5), 0.0).r, textureLod(tInv, vec2(u.g, 0.5), 0.0).r, textureLod(tInv, vec2(u.b, 0.5), 0.0).r)); }
void main() {
  vec4 O = fO[vF], T = fT[vF], R = fR[vF], D = fD[vF];
  vec2 q = vec2(vL.x / O.w, 1.0 - vL.y / T.z);
  vec2 sc = R.zw - R.xy, dx = dFdx(q) * sc, dy = dFdy(q) * sc;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || vL.z > D.x || vL.z < -D.y) discard;
  vec3 N = normalize(vN), F = vec3(-T.y, 0.0, T.x);
  float front = smoothstep(0.35, 0.8, dot(N, F));
  if (front < 0.01) discard;
  vec2 uv = R.xy + clamp(q, 0.5 * kTex / sc, 1.0 - 0.5 * kTex / sc) * sc;
  // Paint only the surface the guide saw; anything behind it keeps its own look. Zero marks no surface.
  float tol = fE[vF].x, best = 1e3;
  for (int i = 0; i < 5; i++) {
    vec2 o = i == 0 ? vec2(0.0) : vec2(i == 1 ? 1.0 : i == 2 ? -1.0 : 0.0, i == 3 ? 1.0 : i == 4 ? -1.0 : 0.0) * kTex * 4.0;
    float e = textureLod(tDepth, clamp(uv + o, R.xy, R.zw), 0.0).r;
    if (e > 0.0) best = min(best, abs(mix(-D.y, D.x, e) - vL.z));
  }
  float a = kW * T.w * front * (1.0 - smoothstep(tol, tol * 1.5, best));
  if (a < 0.01) discard;
  vec3 c = clamp((textureGrad(tMap, uv, dx, dy).rgb - 0.45) * ${CONTRAST} + 0.45, 0.0, 1.0);
  vec3 x = inv(c);
  x = max(mix(vec3(dot(x, Y)), x, ${SAT}), 0.0);
  // Modelled relief: soffits and deep recesses sit darker, ledge tops catch the sky.
  float rel = mix(1.0, 0.62, smoothstep(-0.2, -0.9, N.y)) * mix(1.0, 1.25, smoothstep(0.3, 0.9, N.y));
  rel *= mix(1.0, 0.8, (1.0 - front) * (1.0 - abs(N.y)));
  // Restore the range above display white that lit windows need.
  x *= 1.0 + fE[vF].y * smoothstep(0.35, 1.6, dot(x, Y));
  x *= rel * D.z;
  // Faint sky sheen on glazing at grazing angles.
  vec3 V = normalize(cameraPosition - vW);
  float fr = pow(1.0 - clamp(dot(V, F), 0.0, 1.0), 5.0);
  x += vec3(0.63, 0.76, 0.97) * fr * D.w * ${SHEEN * 0.25} * front;
  gl_FragColor = vec4(srApplyFog(x * kOut, vW), a);
}`;

/** sRGB display value to log2 exposed radiance through the inverse of the tone curve. */
function inverseCurve() {
  const f = filmicCurve(1), d = new Uint16Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const s = Math.min(i / 255, 0.985), want = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    let lo = -14, hi = 3.5;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (f(2 ** m) < want) lo = m; else hi = m; }
    d[i * 4] = THREE.DataUtils.toHalfFloat(lo);
  }
  const t = new THREE.DataTexture(d, 256, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

interface Over { host: THREE.Mesh; mesh: THREE.Mesh | null; ver: number; count: number; faces: number[] }

/** Building behind each face, by a point on the face. A face steps aside once an authored hero replaces its building. */
const HOSTS: [string, number, number][] = [
  ['w117055140', -817, 518.5], ['w117055140', -871.5, 458.5], ['w45098519', -567, 643],
  ['w47345009', -626, 581], ['w47345009', -613, 617], ['w47345221', -870.5, 396.5],
  ['w1455780795', -665.5, 778], ['w1455780795', -633, 760], ['w393100846', -728, 624.5],
  ['w393100846', -758.5, 601.5], ['w117041257', -792, 766], ['w48948265', -592, 518],
];
const hostOf = (s: QuadSurface) => {
  const [a, b] = s.quad, x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2;
  return HOSTS.find(([, hx, hz]) => Math.hypot(hx - x, hz - z) < 4)?.[0];
};

async function drawFronts(c: PhotoContext): Promise<PhotoBuilt> {
  const { ctx, manifest: m } = c;
  const root = (ctx.services.get('buildingsRuntime') as { root: THREE.Object3D } | undefined)?.root;
  const quads = (m.surfaces ?? []).filter((s): s is QuadSurface => s.kind === 'quad').slice(0, MAX);
  if (!root || !quads.length) return { dispose() {} };
  const extra = m.extra as { depth: string; size: number; faces: FaceExtra[] };
  // Read as stored: the shader undoes the tone curve itself.
  const [map, raw, heroes] = await Promise.all([c.texture(quads[0].tex, { data: true }), c.bytes(extra.depth), loadCatalogue()]);
  const authored = new Set(heroes.flatMap((h) => h.replaces ?? []));
  const side = Math.round(Math.sqrt(raw.byteLength));
  const depth = new THREE.DataTexture(new Uint8Array(raw), side, side, THREE.RedFormat, THREE.UnsignedByteType);
  depth.needsUpdate = true;
  const arr = () => ({ value: Array.from({ length: MAX }, () => new THREE.Vector4()) });
  const U = bindSharedUniforms({ tMap: { value: map }, tInv: { value: inverseCurve() }, fO: arr(), fT: arr(), fR: arr(), fD: arr(), fE: arr(), tDepth: { value: depth },
    kW: { value: 1 }, kTex: { value: new THREE.Vector2(1 / extra.size, 1 / extra.size) }, kOut: { value: 1 } });
  const faces: Face[] = quads.map((s, i) => {
    const [a, b, , d] = s.quad.map((p) => new THREE.Vector3(...p)), e = extra.faces?.[i] ?? { front: 2, back: 4 };
    const w = Math.hypot(b.x - a.x, b.z - a.z), h = d.y - a.y, t: [number, number] = [(b.x - a.x) / w, (b.z - a.z) / w], n: [number, number] = [-t[1], t[0]];
    U.fO.value[i].set(a.x, a.y, a.z, w); U.fT.value[i].set(t[0], t[1], h, e.mix ?? 1);
    U.fR.value[i].fromArray(s.rect ?? [0, 0, 1, 1]); U.fD.value[i].set(e.front, e.back, e.gain ?? 1, e.glass ?? 0); U.fE.value[i].set(e.tol ?? 0.5, e.glow ?? 0, 0, 0);
    const box = new THREE.Box3();
    for (const u of [0, w]) for (const k of [e.front, -e.back]) for (const y of [0, h]) box.expandByPoint(new THREE.Vector3(a.x + t[0] * u + n[0] * k, a.y + y, a.z + t[1] * u + n[1] * k));
    const host = hostOf(s);
    if (host && authored.has(host)) box.makeEmpty();
    return { o: a, t, n, w, h, front: e.front, back: e.back, box };
  });
  const mat = new THREE.ShaderMaterial({
    name: 'photo-china-fronts', uniforms: U, vertexShader: VERT, fragmentShader: fogGlsl() + FRAG,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });

  let on = true, weight = 1;
  const overs = new Map<THREE.Mesh, Over>();
  const apply = () => {
    U.kW.value = weight;
    for (const o of overs.values()) if (o.mesh) o.mesh.visible = on && weight > 0;
  };

  const build = (o: Over) => {
    if (o.mesh) { o.mesh.removeFromParent(); o.mesh.geometry.dispose(); o.mesh = null; }
    const g = o.host.geometry, P = g.attributes.position.array as Float32Array, ia = g.index!;
    const I = ia.array as Uint32Array, e = o.host.matrixWorld.elements, ox = e[12], oy = e[13], oz = e[14];
    o.ver = ia.version; o.count = Math.min(g.drawRange.count, I.length);
    const pos: number[] = [], nrm: number[] = [], fid: number[] = [];
    const L = new Float32Array(9);
    for (const fi of o.faces) {
      const f = faces[fi], fx = f.o.x - ox, fy = f.o.y - oy, fz = f.o.z - oz;
      for (let k = g.drawRange.start; k + 2 < g.drawRange.start + o.count; k += 3) {
        const i0 = I[k], i1 = I[k + 1], i2 = I[k + 2];
        if (i0 === i1) continue;
        let u0 = 1e9, u1 = -1e9, y0 = 1e9, y1 = -1e9, d0 = 1e9, d1 = -1e9;
        for (let j = 0; j < 3; j++) {
          const v = I[k + j] * 3, x = P[v] - fx, y = P[v + 1] - fy, z = P[v + 2] - fz, u = x * f.t[0] + z * f.t[1], d = x * f.n[0] + z * f.n[1];
          L[j * 3] = u; L[j * 3 + 1] = y; L[j * 3 + 2] = d;
          if (u < u0) u0 = u; if (u > u1) u1 = u; if (y < y0) y0 = y; if (y > y1) y1 = y; if (d < d0) d0 = d; if (d > d1) d1 = d;
        }
        if (u1 <= 0 || u0 >= f.w || y1 <= 0 || y0 >= f.h || d1 < -f.back || d0 > f.front) continue;
        const ax = L[3] - L[0], ay = L[4] - L[1], az = L[5] - L[2], bx = L[6] - L[0], by = L[7] - L[1], bz = L[8] - L[2];
        // (t, up, n) is right-handed, so this is the geometric normal in face space.
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz); if (l < 1e-8) continue;
        nx /= l; ny /= l; nz /= l;
        if (nz < 0.3) continue;
        const wx = nx * f.t[0] + nz * f.n[0], wz = nx * f.t[1] + nz * f.n[1];
        for (let j = 0; j < 3; j++) { const v = I[k + j] * 3; pos.push(P[v], P[v + 1], P[v + 2]); nrm.push(wx, ny, wz); fid.push(fi); }
      }
    }
    if (!fid.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('aFace', new THREE.Float32BufferAttribute(fid, 1)); geo.computeBoundingSphere();
    const mesh = (o.mesh = new THREE.Mesh(geo, mat));
    mesh.name = 'photo-china-fronts'; mesh.matrixAutoUpdate = false; mesh.renderOrder = -5; mesh.layers.mask = o.host.layers.mask;
    mesh.userData.noReflection = true; mesh.userData.bake = { exclude: true }; mesh.visible = on && weight > 0;
    o.host.add(mesh);
  };

  const box = new THREE.Box3();
  const scan = () => {
    for (const [h, o] of overs) {
      let p: THREE.Object3D | null = h; while (p && p !== root) p = p.parent;
      if (!p) { if (o.mesh) { o.mesh.removeFromParent(); o.mesh.geometry.dispose(); } overs.delete(h); }
    }
    root.traverse((c) => {
      const h = c as THREE.Mesh;
      if (!h.isMesh || h.material === mat) return;
      let o = overs.get(h);
      if (!o) {
        const g = h.geometry, hm = h.material as THREE.Material;
        if (SKIP.test(h.name) || hm.transparent || !g.index?.array || !(g.attributes.position as THREE.BufferAttribute | undefined)?.array) return;
        if (!g.boundingBox) g.computeBoundingBox();
        o = { host: h, mesh: null, ver: -1, count: -1, faces: [] };
        overs.set(h, o);
      }
      const g = h.geometry;
      if (o.ver === g.index!.version && o.count === Math.min(g.drawRange.count, g.index!.array.length)) return;
      h.updateWorldMatrix(true, false);
      box.copy(g.boundingBox!).applyMatrix4(h.matrixWorld);
      o.faces = box.isEmpty() ? [] : faces.flatMap((f, i) => (!f.box.isEmpty() && f.box.intersectsBox(box) ? [i] : []));
      build(o);
    });
  };
  // The overlays fade in and out with distance from the stretch, so loading and unloading do not pop.
  const line: [number, number][] = [];
  for (let s = c.stretch.s0; s <= c.stretch.s1; s += 25) { const p = c.point(s); line.push([p[0], p[2]]); }
  let tick = 0;
  const update = () => {
    U.kOut.value = 1 / Math.max(frameTargets.exposure, 1e-3);
    const e = ctx.camera.position; let d = Infinity;
    for (const [x, z] of line) d = Math.min(d, Math.hypot(x - e.x, z - e.z));
    const w = 1 - THREE.MathUtils.smoothstep(d, 150, 250);
    if (w !== weight) { weight = w; apply(); }
    if (tick++ % 6 === 0) scan();
  };
  scan(); update();
  return {
    update,
    setEnabled(v: boolean) { on = v; apply(); },
    dispose() {
      for (const o of overs.values()) if (o.mesh) { o.mesh.removeFromParent(); o.mesh.geometry.dispose(); }
      overs.clear(); mat.dispose(); U.tInv.value.dispose(); depth.dispose();
    },
  };
}

export default photoLayer({ layer: 'fronts', name: 'china-fronts', build: drawFronts });
