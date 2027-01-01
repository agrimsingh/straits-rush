// Spectators from the multi-view generated cast of the characters trial. Each person keeps a fixed
// facing in the world; the vertex shader picks the view that matches the camera.
import * as THREE from 'three';
import { bindSharedUniforms, fogGlsl } from '../../../../render/lighting/shared';
import { Rng, type V } from '../../stretch/dress/geo';
import { reach, type Fixture, type Rig } from './light';

interface Person { id: string; calm: string; hot: string; top?: number[] }
interface View { r: number[]; o: number[]; sh: number[]; h: number; arms: number }
export interface Cast { size: number[]; ppm: number; depth: number[]; people: Person[]; views: View[] }
/** `face` is the yaw of the body, atan2(x, z). `row` 0 stands at the barrier. */
export interface Fan { p: V; face: number; row: number; keen: number }

const SHIRTS = [[0.05, 0.07, 0.16], [0.3, 0.06, 0.05], [0.55, 0.55, 0.52], [0.22, 0.23, 0.24], [0.2, 0.3, 0.45], [0.45, 0.3, 0.08], [0.1, 0.2, 0.16], [0.4, 0.2, 0.25], [0.42, 0.36, 0.27], [0.08, 0.14, 0.32], [0.5, 0.2, 0.08]];
const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

const VERT = /* glsl */ `
attribute vec4 iPos; attribute vec4 iWho; attribute vec4 iKey; attribute vec4 iShirt;
uniform highp sampler2D cViews; uniform sampler2D cRel; uniform vec4 cAtlas; uniform vec4 fKart[4]; uniform vec4 fN;
varying vec2 vL; flat varying vec4 vO; flat varying vec4 vBox; flat varying vec4 vArm; flat varying vec4 vFrame; flat varying vec4 vKey; flat varying vec4 vShirt; varying vec3 vW;
void main() {
  vec3 toE = cameraPosition - iPos.xyz; float dist = length(toE.xz);
  if (dist > 230.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float eye = atan(toE.x, toE.z), rel = mod(iPos.w - eye + 3.14159265, 6.2831853) - 3.14159265;
  float mir = rel >= 0.0 ? 1.0 : -1.0;
  int view = int(clamp(floor(abs(rel) / 0.785398 + 0.5), 0.0, 3.0));
  float ph = iWho.y, t = fN.w + ph * 50.0;
  // Temperament, a slow rhythm and passing karts decide who cheers.
  float near = 1.0 - smoothstep(8.0, 40.0, distance(fKart[0].xy, iPos.xz));
  float hot = step(0.8, iWho.z + 0.25 * sin(t * 0.35) + 0.25 * near);
  int id = int(iWho.x + 0.5) * 8 + int(hot) * 4 + view;
  vec4 A = texelFetch(cViews, ivec2(0, id), 0), B = texelFetch(cViews, ivec2(1, id), 0), C = texelFetch(cViews, ivec2(2, id), 0);
  float arms = view == 2 ? 0.0 : C.w, m = arms > 0.5 ? 0.1 : 0.0;
  vec2 q = mix(B.xy - vec2(m, 0.0), B.zw + vec2(m, m * 0.5), position.xy);
  vec2 uv = A.xy + clamp(q, B.xy, B.zw) * vec2(1.0, -1.0) * cAtlas.xy;
  float depth = cAtlas.z + textureLod(cRel, uv, 2.0).b * cAtlas.w;
  float up = smoothstep(0.5, C.y, q.y);
  vec3 p = vec3(q, depth * 0.6);
  p.x += (0.012 + 0.025 * hot) * sin(t * (1.2 + 2.5 * hot)) * up;
  p.y += 0.03 * hot * max(0.0, sin(t * 7.0)) * up;
  p.x *= mir; p *= iWho.w;
  float ce = cos(eye), se = sin(eye);
  vW = iPos.xyz + vec3(p.x * ce + p.z * se, p.y, -p.x * se + p.z * ce);
  vL = q; vO = vec4(A.xy, A.zw); vBox = B; vArm = vec4(C.xyz, arms); vFrame = vec4(ce, se, mir, t); vKey = iKey; vShirt = iShirt;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D cAlb; uniform sampler2D cRel; uniform vec4 cAtlas; uniform vec4 fK; uniform vec4 fN;
varying vec2 vL; flat varying vec4 vO; flat varying vec4 vBox; flat varying vec4 vArm; flat varying vec4 vFrame; flat varying vec4 vKey; flat varying vec4 vShirt; varying vec3 vW;
float cLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 k = vec2(1.0, -1.0) * cAtlas.xy, gx = dFdx(vL) * k, gy = dFdy(vL) * k;
  vec2 p = vL;
  if (vArm.w > 0.5) {
    // Raised arms swing about the shoulders.
    vec2 off = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      if ((i == 0 ? mod(vArm.w, 2.0) : step(1.5, vArm.w)) < 0.5) continue;
      float sg = i == 0 ? -1.0 : 1.0, a = (0.05 + 0.06 * sin(vFrame.w * 7.5 + float(i))) * sg, dx = (p.x - vArm.x) * sg;
      float w = max(smoothstep(0.1, 0.26, dx), smoothstep(0.0, 0.14, p.y - vArm.z) * smoothstep(-0.12, 0.06, dx)) * smoothstep(-0.04, 0.18, p.y - vArm.y);
      vec2 d = p - (vArm.xy + vec2(sg * 0.15, 0.0));
      off += (vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y) - d) * w;
    }
    p += off;
  }
  if (p.x < vBox.x || p.y < vBox.y || p.x > vBox.z || p.y > vBox.w) discard;
  vec2 uv = vO.xy + p * k;
  vec4 tx = textureGrad(cAlb, uv, gx * 0.7, gy * 0.7);
  float lod = clamp(log2(max(max(length(gx), length(gy)) * 2048.0, 1.0)), 0.0, 4.0);
  if (tx.a < 0.5 - 0.06 * lod) discard;
  vec4 rl = textureGrad(cRel, uv, gx, gy);
  vec3 alb = tx.rgb;
  if (vShirt.w > 0.0 && rl.a > 0.01) {
    float L = cLum(alb), fit = 1.0 - smoothstep(0.8, 1.4, abs(log((L + 0.01) / (vShirt.w + 0.01))));
    alb = mix(alb, min(vShirt.rgb * L, vec3(0.9)), smoothstep(0.15, 0.6, rl.a) * fit);
  }
  vec2 nxy = rl.xy * 2.0 - 1.0; vec3 n = vec3(nxy.x * vFrame.z, nxy.y, sqrt(max(0.04, 1.0 - dot(nxy, nxy))));
  vec3 N = normalize(vec3(n.x * vFrame.x + n.z * vFrame.y, n.y, -n.x * vFrame.y + n.z * vFrame.x));
  float key = clamp((dot(N, vKey.xyz) + 0.3) / 1.3, 0.0, 1.0);
  float ao = mix(0.5, 1.0, smoothstep(0.3, vArm.z * 0.95, vL.y));
  vec3 irr = vec3(1.0, 0.99, 0.97) * vKey.w * (0.22 + 0.95 * key) * ao * fN.y * fK.y + vec3(0.03) * fK.z;
  gl_FragColor = vec4(srApplyFog(clamp(alb * irr, 0.0, 60.0) * fK.x, vW), 1.0);
}`;

export function crowdMesh(fans: Fan[], cast: Cast, lights: Fixture[], rig: Rig, alb: THREE.Texture, rel: THREE.Texture, hi: boolean) {
  const [W, H] = cast.size, k = cast.ppm, data = new Float32Array(cast.views.length * 12);
  cast.views.forEach((v, i) => {
    const [x, y, w, h] = v.r, [ox, oy] = v.o;
    data.set([(x + ox) / W, (y + oy) / H, 0, 0, (1.5 - ox) / k, (oy - h + 1.5) / k, (w - 1.5 - ox) / k, (oy - 1.5) / k, v.sh[0], v.sh[1], v.h, v.arms], i * 12);
  });
  const views = new THREE.DataTexture(data, 3, cast.views.length, THREE.RGBAFormat, THREE.FloatType); views.needsUpdate = true;

  const r = new Rng(91), P = cast.people, lean = P.map((p) => p.calm.startsWith('lean'));
  const last = P.map(() => -1e9), n = fans.length;
  const pos = new Float32Array(n * 4), who = new Float32Array(n * 4), key = new Float32Array(n * 4), shirt = new Float32Array(n * 4);
  const floods = lights.filter((l) => l.flood);
  fans.forEach((f, i) => {
    const rail = f.row === 0 && r.p(0.45);
    let best = -1, score = -1e9;
    P.forEach((_, j) => { if (lean[j] !== rail) return; const s = Math.min(60, i - last[j]) + r.r(0, 25); if (s > score) { score = s; best = j; } });
    if (best < 0) best = r.i(P.length);
    last[best] = i;
    const who_ = P[best];
    // Fewer people throw both arms up than wave or clap.
    const keen = f.keen * (who_.hot === 'cheer' ? 0.55 : who_.hot === 'film' ? 1.2 : 1);
    pos.set([...f.p, f.face], i * 4); who.set([best, r.next(), keen, r.r(0.95, 1.05)], i * 4);
    const head: V = [f.p[0], f.p[1] + 1.5, f.p[2]];
    let e = 0, dx = 0, dy = 0, dz = 0;
    for (const l of floods) {
      const c = reach(l, head) * l.k; if (c <= 0) continue;
      const x = l.p[0] - head[0], y = l.p[1] - head[1], z = l.p[2] - head[2], d = Math.hypot(x, y, z);
      e += c; dx += (x / d) * c; dy += (y / d) * c; dz += (z / d) * c;
    }
    // Spill off the lit road always reaches the side facing it.
    dx += Math.sin(f.face) * 0.4; dy += 0.3; dz += Math.cos(f.face) * 0.4;
    const d = Math.hypot(dx, dy, dz) || 1, lvl = Math.min(2.2, 0.7 + e * 0.45) * (1 - 0.13 * Math.min(3, f.row)) * r.r(0.88, 1.1);
    key.set([dx / d, dy / d, dz / d, lvl], i * 4);
    if (who_.top && r.p(0.6)) {
      const c = r.pick(SHIRTS), b = Math.max(0.01, lum(who_.top)), g = Math.min(1.8, Math.max(0.55, lum(c) / b)) / lum(c);
      shirt.set([c[0] * g, c[1] * g, c[2] * g, b], i * 4);
    }
  });
  const nu = hi ? 3 : 1, nv = hi ? 6 : 2, grid: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) grid.push(i / nu, j / nv, 0);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3)); g.setIndex(idx);
  for (const [name, a] of [['iPos', pos], ['iWho', who], ['iKey', key], ['iShirt', shirt]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    uniforms: bindSharedUniforms({ cViews: { value: views }, cAlb: { value: alb }, cRel: { value: rel }, cAtlas: { value: new THREE.Vector4(k / W, k / H, cast.depth[0], cast.depth[1] - cast.depth[0]) }, fK: rig.uniforms.fK, fN: rig.uniforms.fN, fKart: rig.uniforms.fKart }),
    vertexShader: VERT, fragmentShader: fogGlsl() + FRAG, side: THREE.DoubleSide,
  });
  m.name = 'flyer-crowd';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'flyer-crowd'; mesh.frustumCulled = false; mesh.userData.noReflection = true;
  return { mesh, dispose() { m.dispose(); views.dispose(); } };
}
