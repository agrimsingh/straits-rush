// Browser side of the phone landmark baker. Runs inside the desktop game's sandbox so every landmark
// is lit by the real renderer. Simplifies the mesh, splits it into planar charts and captures each
// chart head-on by day and by night.
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { landmarks } from '../../../src/core/registry';
import { placeLandmark } from '../../../src/world/engine/landmarks';
import { applyEnv } from '../../../src/world/landmarks/_kit/runtime';
import { updateBay } from '../../../src/render/post/baybaked';
import { bounds, dominantAngle, dot, extract, faceInfo, filterSoup, pack, simplify, toSoup, weld } from './geom.js';
import { chartFrame, makeChart, segment } from './charts.js';
import { surfaceAt } from '../../../src/world/landmarks/_kit/material';
import { fillRect, paintRect } from './fill.js';
import { HEROES } from './heroes.js';
import { kindOf, KindField } from './kinds.js';

const game = window.__game, ctx = game.ctx, R = ctx.services.get('render');
const renderer = ctx.renderer, scene = ctx.scene;
const sunSys = R.pipeline.systems.find((s) => s.name === 'sun');
const svc = ctx.services.get('landmarks');
/** Exposed radiance stored as 1.0 in the night atlas. */
export const NIGHT_RANGE = 3;

// ---------- shader patch: a virtual eye per fragment ----------
const U = { uPbEye: { value: new THREE.Vector4() } };
const patched = new WeakSet();
function patch(m) {
  if (patched.has(m)) return;
  patched.add(m);
  m.fog = false;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const own = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey');
  const baseKey = own ? null : prev.toString();
  m.onBeforeCompile = function (sh, r) {
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, U);
    let f = sh.fragmentShader;
    if (/varying\s+vec3\s+vLmWorld\s*;/.test(f)) {
      f = f.replace(/varying\s+vec3\s+vLmWorld\s*;/, (s) => `${s}\nuniform vec4 uPbEye;\nvec3 pbEye() { return uPbEye.w > 0.5 ? vLmWorld + uPbEye.xyz : cameraPosition; }\n#define cameraPosition pbEye()\n`);
    }
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = function () { return (baseKey ?? prevKey.call(this)) + '|pb2'; };
  m.needsUpdate = true;
}

const matsOf = (o) => (Array.isArray(o.material) ? o.material : [o.material]);
const isFx = (m) => m.blending === THREE.AdditiveBlending || m.blending === THREE.MultiplyBlending || m.blending === THREE.CustomBlending || m.colorWrite === false || m.visible === false;
const isGlass = (m) => m.transparent || m.userData.landmarkKind === 'glass';
const named = (o, m) => `${o.parent?.name}/${o.name}/${m.name}`;

// ---------- fullscreen ----------
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsScene = new THREE.Scene();
const fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
fsQuad.frustumCulled = false; fsScene.add(fsQuad);
const FSV = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
function blit(mat, target) { fsQuad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); }

const resolveMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, gain: { value: new THREE.Vector3(1, 1, 1) }, mode: { value: 0 }, ss: { value: 2 }, sat: { value: 1 }, cap: { value: 10 } },
  vertexShader: FSV, depthTest: false, depthWrite: false,
  fragmentShader: `uniform sampler2D t; uniform vec3 gain; uniform float mode, ss, sat, cap;
  vec3 srgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
  vec3 curve(vec3 x){ x = clamp(x, vec3(1e-5), vec3(12.0)); return min(pow(x, vec3(1.28)) / (pow(x, vec3(1.2544)) * 0.95 + 0.6), vec3(1.0)); }
  void main(){ int n = int(ss); ivec2 p = ivec2(gl_FragCoord.xy) * n;
    vec3 c = vec3(0.0); float a = 0.0;
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { if (i >= n || j >= n) continue;
      vec4 s = texelFetch(t, p + ivec2(i, j), 0);
      if (any(isnan(s)) || any(isinf(s))) continue;
      float w = clamp(s.a, 0.0, 1.0);
      vec3 v = max(s.rgb, 0.0) * gain;
      float m = max(v.r, max(v.g, v.b)); if (m > cap * 4.0) v *= cap * 4.0 / m;
      c += v; a += w; }
    c /= max(a, 1e-3); a /= float(n * n);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, sat), 0.0);
    if (mode < 0.5) { float m = max(c.r, max(c.g, c.b)); if (m > 0.75) c *= (0.75 + 0.25 * (1.0 - exp(-(m - 0.75) / 0.25))) / m; }
    else if (mode < 1.5) { float m = max(c.r, max(c.g, c.b)); float k = cap * 0.6; if (m > k) c *= (k + (cap - k) * (1.0 - exp(-(m - k) / (cap - k)))) / m; c /= ${NIGHT_RANGE.toFixed(1)}; }
    else { c = c / (1.0 + c * 0.6) * 1.25; }
    gl_FragColor = vec4(srgb(c), a); }`,
});

// ---------- visibility ----------
const idMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
  vertexShader: 'flat varying int vId; void main(){ vId = gl_VertexID / 3 + 1; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'flat varying int vId; void main(){ int v = vId * 2 + (gl_FrontFacing ? 1 : 0); gl_FragColor = vec4(float(v & 255), float((v >> 8) & 255), float((v >> 16) & 255), 255.0) / 255.0; }' });
let idRT = null;
/** Per triangle: pixels seen from the front and the back, and weighted importance. */
function visibility(S, eyes, res = 512) {
  const n = S.length / 9;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(S, 3));
  const sc = new THREE.Scene(); const me = new THREE.Mesh(g, idMat); me.frustumCulled = false; sc.add(me);
  if (!idRT || idRT.width !== res) { idRT?.dispose(); idRT = new THREE.WebGLRenderTarget(res, res, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
  const buf = new Uint8Array(res * res * 4), front = new Float32Array(n), back = new Float32Array(n), imp = new Float32Array(n);
  for (const { cam, w } of eyes) {
    renderer.setRenderTarget(idRT); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(sc, cam);
    renderer.readRenderTargetPixels(idRT, 0, 0, res, res, buf);
    for (let i = 0; i < buf.length; i += 4) if (buf[i + 3]) {
      const v = buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16), t = (v >> 1) - 1;
      if (v & 1) front[t]++; else back[t]++;
      imp[t] += w;
    }
  }
  renderer.setRenderTarget(null);
  g.dispose();
  return { front, back, imp };
}

function eye(pos, target, fov, w, far = 6000) {
  const cam = new THREE.PerspectiveCamera(fov, 1, 0.5, far);
  cam.position.set(...pos); cam.lookAt(...target); cam.updateMatrixWorld();
  return { cam, w };
}
function ringEyes(lo, hi, w) {
  const c = lo.map((v, k) => (v + hi[k]) / 2), R0 = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, out = [];
  for (const el of [-0.2, 0.03, 0.4, 0.9, 1.5]) for (let i = 0; i < (el > 1.4 ? 1 : 10); i++) {
    const a = (i / 10) * Math.PI * 2 + el, d = R0 * 2.3;
    const p = [c[0] + Math.cos(a) * Math.cos(el) * d, c[1] + Math.sin(el) * d, c[2] + Math.sin(a) * Math.cos(el) * d];
    if (el > -0.1) p[1] = Math.max(p[1], lo[1] + 4);
    out.push(eye(p, c, 52, w));
  }
  return out;
}
function trackEyes(list, lo, hi) {
  const c = lo.map((v, k) => (v + hi[k]) / 2), R0 = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, out = [];
  for (const e of list) {
    const p = [e[0], e[1], e[2]], d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    if (d < R0 * 1.3) {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; out.push(eye(p, [p[0] + Math.cos(a), p[1] + 0.3, p[2] + Math.sin(a)], 90, e[3] * 2.2)); }
    } else {
      const fov = Math.min(90, Math.max(8, (2 * Math.atan(R0 / d) * 180) / Math.PI));
      // Weight so that importance counts pixels of a 60 degree view.
      const k = (Math.tan((fov * Math.PI) / 360) / Math.tan(Math.PI / 6)) ** 2;
      out.push(eye(p, c, fov, e[3] * k));
    }
  }
  return out;
}

// ---------- host ----------
let cur = null;
const hidden = [];
function isolate(on) {
  if (on) {
    for (const o of scene.children) if (o !== cur.object && !o.isLight && o.visible) { o.visible = false; hidden.push(o); }
    isolate.bg = scene.background; isolate.fog = scene.fog; scene.background = null; scene.fog = null;
    renderer.autoClear = false;
    sunSys.shadow.autoUpdate = false; sunSys.shadow.needsUpdate = false;
    renderer.shadowMap.autoUpdate = false;
  } else {
    for (const o of hidden) o.visible = true; hidden.length = 0;
    scene.background = isolate.bg; scene.fog = isolate.fog; renderer.autoClear = true; renderer.shadowMap.autoUpdate = true;
    renderer.setRenderTarget(null);
  }
}

async function load(id) {
  if (cur?.id === id) return cur;
  if (cur) { cur.mod.dispose(); cur = null; }
  for (const [k, i] of svc.instances) if (k !== id) { i.dispose(); svc.instances.delete(k); }
  let inst = svc.instances.get(id), mod;
  if (inst) mod = { object: inst.object, inst, dispose: () => { inst.dispose(); svc.instances.delete(id); } };
  else {
    const lm = landmarks().find((l) => l.id === id);
    ctx.params.raw.set('lod', '2');
    mod = placeLandmark(lm, await lm.build(ctx));
    scene.add(mod.object); inst = mod.inst;
  }
  cur = { id, inst, object: mod.object, mod };
  return cur;
}
async function level(l) {
  const i = cur.inst;
  await i.ensure(l); await i.levels[l].baked;
  i.forced = l; i.show(l); tick();
  return i.levels[l].root;
}
let clock = 10;
function tick() {
  const e = { t: clock, night: ctx.env.night, wet: 0, quality: 'medium' };
  applyEnv(e); cur.inst.tick(e); cur.object.updateMatrixWorld(true);
}

let hour = -1;
async function setHour(h, view) {
  const was = hidden.length > 0;
  if (was) isolate(false);
  if (hour !== h) { ctx.setEnv({ timeOfDay: h, weather: 'clear' }); hour = h; }
  await game.setCamera({ position: view[0], target: view[1], fov: 55 }, false);
  game.step(0.2); game.render(2);
  await game.settle(8000);
  game.render(2);
  tick();
  isolate(true);
  const cam = ctx.camera; cam.updateMatrixWorld();
  updateBay(cam, h, 0);
  return { exposure: R.frameTargets.exposure, base: R.env.baseExposure };
}

// ---------- capture ----------
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
const _c = new THREE.Color();
const _D = new THREE.Vector3(), _R = new THREE.Vector3(), _U = new THREE.Vector3(), _M = new THREE.Matrix4();
function placeCam(ch, front, behind, dist) {
  const { F } = ch;
  _D.set(...F.d); _R.set(...F.r); _U.set(...F.u);
  const w = ch.w / ch.dens, h = ch.h / ch.dens;
  const cu = ch.ou + w / 2, cv = ch.ov - h / 2, cd = ch.d0 - dist;
  cam.position.set(0, 0, 0).addScaledVector(_R, cu).addScaledVector(_U, cv).addScaledVector(_D, -cd);
  cam.quaternion.setFromRotationMatrix(_M.makeBasis(_R, _U, _D));
  cam.left = -w / 2; cam.right = w / 2; cam.top = h / 2; cam.bottom = -h / 2;
  cam.near = dist - front; cam.far = dist + (ch.d1 - ch.d0) + behind;
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
}

/** Source triangles bucketed so each chart draws only what lies near it. `cls(o, surface, glow, phase)` labels them. */
function makeCuller(root, cls, grow = 0.3) {
  const items = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || o.isInstancedMesh || Array.isArray(o.material)) return;
    const g = o.geometry; if (!g.index || g.groups.length) return;
    const s0 = g.drawRange.start, s1 = Math.min(g.index.count, s0 + g.drawRange.count), n = Math.floor((s1 - s0) / 3);
    if (n < (cls ? 1 : 3000)) return;
    const P = g.attributes.position, I = g.index.array, box = new Float32Array(n * 6), v = new THREE.Vector3();
    const W = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
    const info = g.attributes.lmInfo, K = new Uint8Array(n);
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) {
        const a = W[I[s0 + t * 3] * 3 + k], b = W[I[s0 + t * 3 + 1] * 3 + k], c = W[I[s0 + t * 3 + 2] * 3 + k];
        box[t * 6 + k] = Math.min(a, b, c) - grow; box[t * 6 + 3 + k] = Math.max(a, b, c) + grow;
      }
      if (cls) { const j = I[s0 + t * 3]; K[t] = info ? cls(o, surfaceAt(info.getX(j)), info.getY(j), info.getZ(j)) : cls(o, null, 0, 0); }
    }
    const g2 = new THREE.BufferGeometry();
    for (const k in g.attributes) g2.setAttribute(k, g.attributes[k]);
    const attr = new THREE.BufferAttribute(new Uint32Array(n * 3), 1); attr.setUsage(THREE.DynamicDrawUsage);
    g2.setIndex(attr); g2.boundingSphere = g.boundingSphere; g2.boundingBox = g.boundingBox;
    items.push({ o, g, g2, attr, box, n, s0, I, K });
  });
  return {
    on() { for (const it of items) it.o.geometry = it.g2; },
    off() { for (const it of items) { it.o.geometry = it.g; it.o.visible = true; } },
    select(lo, hi, mask = 0xffff) {
      for (const it of items) {
        const { box, n, I, s0, K } = it, out = it.attr.array; let w = 0;
        for (let t = 0; t < n; t++) {
          const b = t * 6;
          if (box[b] > hi[0] || box[b + 3] < lo[0] || box[b + 1] > hi[1] || box[b + 4] < lo[1] || box[b + 2] > hi[2] || box[b + 5] < lo[2]) continue;
          if (!((mask >> K[t]) & 1)) continue;
          const s = s0 + t * 3; out[w++] = I[s]; out[w++] = I[s + 1]; out[w++] = I[s + 2];
        }
        it.o.visible = w > 0;
        if (w) { it.g2.setDrawRange(0, w); it.attr.clearUpdateRanges(); it.attr.addUpdateRange(0, w); it.attr.needsUpdate = true; }
      }
    },
  };
}

function chartBox(ch, front, behind) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], { F } = ch;
  const w = ch.w / ch.dens, h = ch.h / ch.dens;
  for (const u of [ch.ou, ch.ou + w]) for (const v of [ch.ov, ch.ov - h]) for (const d of [ch.d0 - front, ch.d1 + behind])
    for (let k = 0; k < 3; k++) { const p = F.r[k] * u + F.u[k] * v - F.d[k] * d; lo[k] = Math.min(lo[k], p); hi[k] = Math.max(hi[k], p); }
  return [lo, hi];
}

// Calibration: what a mid-grey matte card facing `d` returns under the capture light.
const calMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 0.5, 0.5), roughness: 1, metalness: 0 });
calMat.fog = false;
const calMesh = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), calMat); calMesh.frustumCulled = false;
const calRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType });
const calCache = new Map();
function aimSun(F, k) {
  const L = new THREE.Vector3(...F.d).multiplyScalar(1).addScaledVector(new THREE.Vector3(...F.r), 0.35).addScaledVector(new THREE.Vector3(...F.u), 0.45).normalize();
  sunSys.light.position.copy(L); sunSys.light.updateMatrixWorld();
  sunSys.light.intensity = k;
  const s = R.sharedSlotData(); s[4] = L.x; s[5] = L.y; s[6] = L.z; s[7] = k;
}
function calibrate(ch, k) {
  const key = ch.F.d.map((v) => Math.round(v * 5)).join(',');
  let c = calCache.get(key); if (c) return c;
  const t = { F: ch.F, w: 4, h: 4, dens: 1, ou: dot(ch.c, ch.F.r) - 2, ov: dot(ch.c, ch.F.u) + 2, d0: -dot(ch.c, ch.F.d), d1: -dot(ch.c, ch.F.d) };
  placeCam(t, 5, 5, 50);
  aimSun(ch.F, k);
  calMesh.position.set(...ch.c); calMesh.quaternion.copy(cam.quaternion); calMesh.updateMatrixWorld();
  cur.object.visible = false; scene.add(calMesh);
  renderer.setRenderTarget(calRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam);
  const px = new Float32Array(64); renderer.readRenderTargetPixels(calRT, 0, 0, 4, 4, px);
  scene.remove(calMesh); cur.object.visible = true;
  c = [px[20] * 2, px[21] * 2, px[22] * 2].map((v) => Math.max(v, 0.05));
  calCache.set(key, c);
  return c;
}

const gainMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, g: { value: null } }, vertexShader: FSV, depthTest: false, depthWrite: false,
  fragmentShader: 'uniform sampler2D t, g; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(t, p, 0); vec4 k = texelFetch(g, p, 0); gl_FragColor = vec4(s.rgb * k.rgb, s.a); }',
});

async function post(name, data) {
  const r = await fetch('/__save/' + name, { method: 'POST', body: data });
  if (!r.ok) throw new Error('save failed ' + name);
}
async function savePng(name, img, W, H) {
  const c = new OffscreenCanvas(W, H);
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.buffer, img.byteOffset, W * H * 4), W, H), 0, 0);
  await post(name, await c.convertToBlob({ type: 'image/png' }));
}

function viewFor(lo, hi) {
  const v = Object.values(cur.inst.def.views ?? {})[0];
  const c = lo.map((x, k) => (x + hi[k]) / 2);
  return v ? [v.pos, v.target] : [[c[0] - 200, c[1] + 20, c[2] + 200], c];
}

async function bake(id, cfg) {
  const t0 = performance.now();
  if (hidden.length) isolate(false);
  await load(id);
  const H = HEROES[id] ?? {};
  clock = H.time ?? 10;
  const log = { id };
  if (H.cfg) cfg = { ...cfg, ...H.cfg(cfg) };
  if (H.direct && cfg.level === 'near') {
    const c = cur.inst.center.toArray(), view = viewFor(c, c);
    const host = { renderer, scene, level, inst: cur.inst, async light(mode) {
      const ex = await setHour(mode === 'night' ? (cfg.nightHour ?? 20.5) : (cfg.dayHour ?? 11.5), view);
      sunSys.shadow.intensity = 0;
      if (mode === 'night') return ex.exposure;
      // Even light from above for probes; returns what a white card gives back.
      const F = chartFrame([0.6, 0.5, 0.6]);
      calCache.clear();
      const k = sunSys.light.intensity * 0.5, cal = calibrate({ F, c }, k);
      return 0.2126 * cal[0] + 0.7152 * cal[1] + 0.0722 * cal[2];
    } };
    const r = await H.direct(host, cfg);
    if (hidden.length) isolate(false);
    const name = cfg.name ?? id;
    await post(name + '.direct', r.mesh.pack());
    for (const t of r.textures) await post(t.name + '.rgba', t.img);
    if (r.glass) await post(name + '.glass', r.glass.pack());
    Object.assign(log, { tris: r.mesh.i.length / 3 + (r.glass ? r.glass.i.length / 3 : 0), verts: r.mesh.n, ms: Math.round(performance.now() - t0) });
    await post(name + '.json', JSON.stringify({ id, direct: r.set, glass: !!r.glass, tris: log.tris, log, textures: r.textures.map(({ img, ...t }) => t) }));
    return log;
  }
  const skip = cfg.skip ? new RegExp(cfg.skip) : null;
  const glassRe = cfg.glass === true ? /./ : cfg.glass ? new RegExp(cfg.glass) : null;
  const gRoot = await level(cfg.geo ?? 1);
  let G = extract(THREE, gRoot, (o, m) => {
    if (isFx(m)) return 0;
    const nm = named(o, m);
    if (H.tag) { const t = H.tag(nm, o, m, cfg); if (t !== undefined) return t; }
    if (o.userData.lmDetail && !cfg.detail) return 0;
    if (skip?.test(nm)) return 0;
    if (isGlass(m)) return glassRe?.test(nm) ? 1 : 0;
    return 1;
  }, surfaceAt);
  log.src = G.T.length;
  const KG = extract(THREE, gRoot, (o, m) => (isFx(m) || o.userData.lmDetail ? 0 : (sf) => 1 + ((H.kind?.(sf, o, m)) ?? kindOf(sf, m))), surfaceAt);
  const kinds = new KindField(KG, Math.max(1, (cur.inst.def.bounds.radius) / 60));
  const floor = cur.inst.def.origin[1] + (cfg.floor ?? -6);
  G = filterSoup(G, (t) => Math.max(G.S[t * 9 + 1], G.S[t * 9 + 4], G.S[t * 9 + 7]) > floor && (!H.keep || H.keep(G.S, t, G.T[t], cfg)));
  let front = null;
  if (H.front && cfg.level === 'near') {
    const r = await H.front({ renderer, scene, level, inst: cur.inst }, cfg), name = cfg.name ?? id;
    await post(name + '.direct', r.mesh.pack());
    for (const t of r.textures) await post(t.name + '.rgba', t.img);
    front = { tris: r.mesh.i.length / 3, textures: r.textures.map(({ img, ...t }) => t) };
    log.front = front.tris;
  }
  const custom = H.build ? await H.build({ cfg, inst: cur.inst, root: gRoot, THREE, G }) : [];
  const allS = (list) => { const o = new Float32Array(list.reduce((s, a) => s + a.length, 0)); let w = 0; for (const a of list) { o.set(a, w); w += a.length; } return o; };
  let { lo, hi } = bounds(allS([G.S, ...custom.map((c) => c.S)]));
  const eyes = [...ringEyes(lo, hi, 0.02), ...trackEyes(cfg.eyes ?? [], lo, hi)];

  // Orient and cull.
  const orient = (G, res) => {
    const V = visibility(G.S, eyes, res);
    for (let t = 0; t < G.T.length; t++) if (V.back[t] > V.front[t] * 1.5) {
      const o = t * 9; for (let k = 0; k < 3; k++) { const a = G.S[o + 3 + k]; G.S[o + 3 + k] = G.S[o + 6 + k]; G.S[o + 6 + k] = a; }
    }
    return V;
  };
  if (cfg.cull !== false && G.T.length) {
    const V = orient(G, 768);
    G = filterSoup(G, (t) => V.front[t] + V.back[t] > 0 || G.T[t] > 1);
  }
  log.vis = G.T.length;

  // Simplify each tag group on its own.
  const tags = [...new Set(G.T)].sort();
  const parts = [];
  let err = 0;
  const fixed = tags.filter((t) => t > 1).reduce((s, t) => s + G.T.reduce((a, x) => a + (x === t), 0), 0);
  for (const tag of tags) {
    const sub = filterSoup(G, (t) => G.T[t] === tag);
    const m0 = weld(sub.S, cfg.weld ?? 0.02);
    const share = H.share?.[tag];
    const target = tag === 1 ? Math.max(cfg.tris * 0.4, cfg.tris - fixed) : share ? cfg.tris * share : Infinity;
    const sm = simplify(MeshoptSimplifier, m0, target, { prune: cfg.prune, maxErr: cfg.maxErr });
    if (tag === 1) { err = sm.err * Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); log.how = sm.how; }
    parts.push({ tag, S: toSoup(sm) });
  }
  {
    const n = parts.reduce((s, p) => s + p.S.length / 9, 0); G = { S: new Float32Array(n * 9), T: new Uint8Array(n) };
    let o = 0; for (const p of parts) { G.S.set(p.S, o * 9); G.T.fill(p.tag, o, o + p.S.length / 9); o += p.S.length / 9; }
  }
  let V = { imp: new Float32Array(0) };
  if (G.T.length) {
    const V0 = orient(G, 768), ok = (t) => cfg.cull === false || V0.front[t] + V0.back[t] > 0 || G.T[t] > 1;
    const keep = []; for (let t = 0; t < G.T.length; t++) if (ok(t)) keep.push(V0.imp[t]);
    G = filterSoup(G, ok); V = { imp: keep };
  }
  const whole = allS([G.S, ...custom.map((c) => c.S)]);
  ({ lo, hi } = bounds(whole));
  const scale = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);

  // Weld per tag so groups stay apart.
  const pos = [], idx = [], grp = [], imp = [];
  for (const tag of [...new Set(G.T)]) {
    const ids = []; for (let t = 0; t < G.T.length; t++) if (G.T[t] === tag) ids.push(t);
    const sub = filterSoup(G, (t) => G.T[t] === tag), m = weld(sub.S, 0.005), base = pos.length / 3;
    for (const v of m.pos) pos.push(v);
    for (const i of m.idx) idx.push(i + base);
    for (const s of m.src) { grp.push(tag); imp.push(V.imp[ids[s]]); }
  }
  const mesh = { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
  const fi = faceInfo(whole);
  let total = 0; for (const a of fi.A) total += a;
  const px0 = Math.sqrt((cfg.texels * 0.7) / total); // rough px per metre
  const seg = segment(mesh, { angle: dominantAngle(fi.N, fi.A), group: grp, cos: cfg.cos ?? 0.9, depth: cfg.depth ?? Math.min(4, Math.max(1, scale / 60)),
    minArea: cfg.minArea ?? 300 / (px0 * px0), crumb: cfg.crumb ?? 250 / (px0 * px0), cell: cfg.cell ?? Math.max(4, 64 / px0), gap: cfg.gap ?? Math.max(1.5, 10 / px0),
    maxExt: cfg.road ? Math.min(900 / px0, 60) : 900 / px0, splitWaste: 6000 / (px0 * px0), ...(H.seg ?? {}) });
  const { charts } = seg;
  const S = allS([seg.S, ...custom.map((c) => c.S)]), A = faceInfo(S).A;
  const chartOf = new Int32Array(A.length); chartOf.set(seg.chartOf);
  const cuv = new Float32Array(A.length * 6), muv = new Float32Array(A.length * 6);
  {
    let at = seg.A.length;
    const cimp = custom.length ? visibility(S, eyes, 768).imp : null;
    for (const c of custom) {
      const n = c.S.length / 9, tris = Array.from({ length: n }, (_, i) => at + i);
      for (const t of tris) imp[t] = cimp[t];
      const ch = makeChart(S, A, tris, chartFrame(c.d), { g: c.g ?? 2, o: c });
      ch.id = charts.length; charts.push(ch);
      for (const t of tris) chartOf[t] = ch.id;
      if (c.uv) cuv.set(c.uv, at * 6);
      if (c.m) { muv.set(c.m, at * 6); ch.hasM = true; }
      at += n;
    }
  }
  for (const ch of charts) {
    if (ch.o?.kind !== undefined) { ch.kind = ch.o.kind; continue; }
    const votes = new Float32Array(16), st = Math.max(1, Math.floor(ch.tris.length / 24));
    for (let i = 0; i < ch.tris.length; i += st) { const t = ch.tris[i], o = t * 9; votes[kinds.at((S[o] + S[o + 3] + S[o + 6]) / 3, (S[o + 1] + S[o + 4] + S[o + 7]) / 3, (S[o + 2] + S[o + 5] + S[o + 8]) / 3)] += A[t]; }
    ch.kind = votes.indexOf(Math.max(...votes));
  }
  log.tris = A.length; log.charts = charts.length;

  // Density per chart from how large it appears from the tracks.
  let impSum = 0; for (const v of imp) impSum += v;
  const meanImp = impSum / Math.max(total, 1);
  for (const ch of charts) {
    let s = 0; for (const t of ch.tris) s += imp[t];
    const rel = meanImp > 0 ? s / Math.max(ch.area, 1e-3) / meanImp : 1;
    ch.imp = rel;
    ch.k = Math.min(cfg.kMax ?? 3.2, Math.max(cfg.kMin ?? 0.4, Math.pow(rel + 0.05, 0.55)));
    // Faces beside the road get the most texels.
    if (cfg.road) {
      let best = 0;
      for (const e of cfg.road) {
        const dx = e[0] - ch.c[0], dy = e[1] - ch.c[1], dz = e[2] - ch.c[2], d = Math.hypot(dx, dy, dz) || 1, f = (dx * ch.F.d[0] + dy * ch.F.d[1] + dz * ch.F.d[2]) / d;
        if (f > -0.2) best = Math.max(best, (0.3 + 0.7 * Math.max(f, 0)) / Math.max(d - Math.min(ch.mw, ch.mh) * 0.3, 10));
      }
      ch.k = Math.min(4, Math.max(0.35, 0.5 * ch.k + 0.5 * Math.min(4, best * 70)) * (best * 60 > 0.6 ? 1.3 : 1));
    }
    if (cfg.focus && cfg.road) {
      let best = 0;
      const reach = Math.max(ch.mw, ch.mh) * 0.4;
      for (const e of cfg.road) {
        const dx = e[0] - ch.c[0], dy = e[1] - ch.c[1], dz = e[2] - ch.c[2], d = Math.hypot(dx, dy, dz) || 1, f = (dx * ch.F.d[0] + dy * ch.F.d[1] + dz * ch.F.d[2]) / d;
        if (f > -0.25) best = Math.max(best, (0.45 + 0.55 * Math.max(f, 0)) / Math.max(d - reach, 12));
      }
      ch.k = Math.min(8, Math.max(0.5, (best * 80) ** 1.2)) * (ch.F.d[1] < -0.7 ? 0.5 : ch.F.d[1] > 0.7 ? 0.7 : 1);
    }
    if (ch.crumb) ch.k *= 0.6;
    if (ch.o?.k) ch.k = ch.o.fixed ? ch.o.k : ch.k * ch.o.k;
    if (H.weight) ch.k *= H.weight(ch, cfg);
  }
  const pad = 2;
  let dens = px0, W = cfg.width ?? (cfg.texels > 1.2e6 ? 2048 : 1024), Ht;
  const layout = () => {
    for (const ch of charts) {
      if (ch.o?.paint) { ch.w = ch.o.pw ?? 8; ch.h = ch.o.ph ?? 8; ch.dens = 1; continue; }
      let d = Math.min(cfg.maxDensity ?? 40, dens * ch.k);
      d = Math.min(d, (Math.min(W, 1600) - 2 * pad - 2) / Math.max(ch.mw, ch.mh));
      ch.dens = d;
      ch.w = Math.max(2, Math.ceil(ch.mw * d)) + 2 * pad; ch.h = Math.max(2, Math.ceil(ch.mh * d)) + 2 * pad;
      ch.ou = ch.u0 - pad / d; ch.ov = ch.v1 + pad / d;
    }
    Ht = pack(charts, W);
  };
  for (let it = 0; it < 7; it++) {
    layout();
    const used = W * Ht;
    if (Math.abs(used / cfg.texels - 1) < 0.06) break;
    dens *= Math.pow((cfg.texels * 0.98) / used, 0.6);
  }
  layout();
  Ht = Math.ceil(Ht / 4) * 4;
  log.density = +dens.toFixed(2); log.size = [W, Ht];

  // Source.
  const rRoot = await level(cfg.src ?? 0);
  const hideRe = cfg.hide ? new RegExp(cfg.hide) : null;
  const restore = [];
  rRoot.traverse((o) => {
    if (!o.material) return;
    const ms = matsOf(o);
    if (o.isPoints || o.isLine || o.isSprite || ms.some((m) => isFx(m) || hideRe?.test(named(o, m)) || H.hide?.(named(o, m), cfg))) { if (o.visible) { o.visible = false; restore.push(() => (o.visible = true)); } return; }
    ms.forEach(patch);
    const r = o.userData.lmRange;
    if (r) { const b = o.onBeforeRender; o.onBeforeRender = () => {}; if (r.near) o.geometry.setDrawRange(r.near[0], r.near[1]); else o.visible = false; restore.push(() => (o.onBeforeRender = b)); }
  });
  H.prepare?.(rRoot, cfg, restore);

  const view = viewFor(lo, hi);
  const ss = cfg.ss ?? 2;
  const front0 = cfg.front ?? Math.min(4, Math.max(0.8, err * 2 + 0.6)), behind0 = cfg.behind ?? Math.min(8, Math.max(2.5, err * 3 + 2));
  const eyeDist = cfg.eye ?? 300;
  const imgs = {};
  const culler = makeCuller(rRoot, H.cls, H.grow);
  const PAGE = 1024;
  const hdr = new THREE.WebGLRenderTarget(PAGE * ss, PAGE * ss, { type: THREE.HalfFloatType, samples: 4 });
  const hdr2 = new THREE.WebGLRenderTarget(PAGE * ss, PAGE * ss, { type: THREE.HalfFloatType, depthBuffer: false });
  const ldr = new THREE.WebGLRenderTarget(PAGE, PAGE, { depthBuffer: false });
  const gainData = new Float32Array(PAGE * ss * PAGE * ss * 4);
  const gainTex = new THREE.DataTexture(gainData, PAGE * ss, PAGE * ss, THREE.RGBAFormat, THREE.FloatType);
  const buf = new Uint8Array(PAGE * PAGE * 4);

  // Split charts into capture pages.
  const pages = [];
  {
    let rest = charts.filter((ch) => !ch.o?.paint).map((ch) => ({ ch, w: ch.w, h: ch.h }));
    const big = rest.filter((r) => r.w > PAGE || r.h > PAGE); rest = rest.filter((r) => r.w <= PAGE && r.h <= PAGE);
    while (rest.length) {
      pack(rest, PAGE);
      const now = rest.filter((r) => r.y + r.h <= PAGE); pages.push(now); rest = rest.filter((r) => r.y + r.h > PAGE);
    }
    for (const r of big) {
      // Capture oversized charts in slices.
      for (let y = 0; y < r.h; y += PAGE) for (let x = 0; x < r.w; x += PAGE) {
        const w = Math.min(PAGE, r.w - x), h = Math.min(PAGE, r.h - y), c = r.ch;
        pages.push([{ ch: { ...c, w, h, ou: c.ou + x / c.dens, ov: c.ov - y / c.dens, x: c.x + x, y: c.y + y }, w, h, x: 0, y: 0 }]);
      }
    }
  }
  const modes = cfg.modes ?? ['day', 'night'];
  for (const mode of modes) {
    const night = mode === 'night';
    const ex = await setHour(night ? (cfg.nightHour ?? 20.5) : (cfg.dayHour ?? 11.5), view);
    log[mode + 'Ex'] = +ex.exposure.toFixed(2);
    const sun0 = sunSys.light.intensity, sunPos = sunSys.light.position.clone(), slot0 = R.sharedSlotData().slice(4, 8);
    const shadow0 = sunSys.shadow.intensity; sunSys.shadow.intensity = 0;
    const keyK = sun0 * (cfg.key ?? 0.6);
    calCache.clear();
    const img = (imgs[mode] = new Uint8Array(W * Ht * 4));
    if (!night) for (const ch of charts) ch.cal = calibrate(ch, keyK);
    culler.on();
    for (const pg of pages) {
      hdr.scissorTest = false; hdr.viewport.set(0, 0, PAGE * ss, PAGE * ss);
      renderer.setRenderTarget(hdr); renderer.setClearColor(0, 0); renderer.clear();
      gainData.fill(1);
      for (const r of pg) {
        const ch = r.ch, o = { ...(ch.o ?? {}), ...(H.capture?.(ch, cfg, mode) ?? {}) };
        const front = o.front ?? front0, behind = o.behind ?? (ch.crumb ? behind0 * 0.5 : behind0);
        const dist = Math.max(eyeDist, front + 5);
        placeCam(ch, front, behind, dist);
        const [blo, bhi] = chartBox(ch, front, behind);
        culler.select(blo, bhi, o.mask ?? H.mask ?? 0xffff);
        const e = o.eye ?? ch.F.d, ed = o.eyeDist ?? eyeDist;
        U.uPbEye.value.set(e[0] * ed, e[1] * ed, e[2] * ed, 1);
        const s = R.sharedSlotData(); s[32] = ch.c[0] + e[0] * ed; s[33] = ch.c[1] + e[1] * ed; s[34] = ch.c[2] + e[2] * ed;
        let g = [1, 1, 1];
        if (!night) {
          aimSun(ch.F, keyK);
          const cal = ch.cal ?? calibrate(ch, keyK), l = 0.2126 * cal[0] + 0.7152 * cal[1] + 0.0722 * cal[2];
          // Remove most of the light's tint and level.
          g = cal.map((v) => ((cfg.dayGain ?? 1) * (o.gain ?? 1)) / (l + (v - l) * 0.6));
        } else g = g.map(() => o.gain ?? 1);
        if (!night && o.dayGain) g = g.map((v) => v * o.dayGain);
        const vx = r.x * ss, vy = (PAGE - r.y - r.h) * ss, vw = r.w * ss, vh = r.h * ss;
        if (!night || o.gain) for (let y = vy; y < vy + vh; y++) for (let x = vx; x < vx + vw; x++) { const q = (y * PAGE * ss + x) * 4; gainData[q] = g[0]; gainData[q + 1] = g[1]; gainData[q + 2] = g[2]; }
        hdr.viewport.set(vx, vy, vw, vh); hdr.scissor.set(vx, vy, vw, vh); hdr.scissorTest = true;
        renderer.setRenderTarget(hdr);
        if (o.back) { const b = o.back, q = night ? 1 / (ex.exposure * (cfg.nightGain ?? 1)) : 1; renderer.setClearColor(_c.setRGB(b[0] * q / g[0], b[1] * q / g[1], b[2] * q / g[2]), 1); renderer.clear(true, false, false); renderer.setClearColor(0, 0); }
        renderer.render(scene, cam);
      }
      U.uPbEye.value.w = 0;
      gainTex.needsUpdate = true;
      gainMat.uniforms.t.value = hdr.texture; gainMat.uniforms.g.value = gainTex; blit(gainMat, hdr2);
      const ru = resolveMat.uniforms;
      ru.t.value = hdr2.texture; ru.ss.value = ss; ru.mode.value = night ? 1 : 0;
      const k = night ? (cfg.nightEx ?? ex.exposure) * (cfg.nightGain ?? 1) : 1;
      if (night && cfg.warm) ru.gain.value.set(k * 1.12, k * 0.98, k * 0.8); else ru.gain.value.set(k, k, k); ru.sat.value = night ? (cfg.nightSat ?? 1) : (cfg.daySat ?? 1); ru.cap.value = night ? (cfg.nightCap ?? NIGHT_RANGE) : 1;
      blit(resolveMat, ldr);
      renderer.readRenderTargetPixels(ldr, 0, 0, PAGE, PAGE, buf);
      for (const r of pg) for (let y = 0; y < r.h; y++) {
        const s = ((PAGE - 1 - (r.y + y)) * PAGE + r.x) * 4;
        img.set(buf.subarray(s, s + r.w * 4), ((r.ch.y + y) * W + r.ch.x) * 4);
      }
    }
    culler.off();
    sunSys.light.intensity = sun0; sunSys.light.position.copy(sunPos); sunSys.light.updateMatrixWorld(); R.sharedSlotData().set(slot0, 4); sunSys.shadow.intensity = shadow0;
    for (const ch of charts) if (ch.o?.paint) for (let y = 0; y < ch.h; y++) for (let x = 0; x < ch.w; x++) {
      const c = ch.o.paint(mode, (x + 0.5) / ch.w, (y + 0.5) / ch.h), i = ((ch.y + y) * W + ch.x) * 4;
      img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = 255;
    }
    H.grade?.(img, W, charts, mode, cfg);

    // Fill.
    const mean = [0, 0, 0]; let cnt = 0; const empty = [];
    for (const ch of charts) {
      const m = fillRect(img, W, ch.x, ch.y, ch.w, ch.h, ch.o?.cut ?? 80);
      if (m && ch.o?.post) ch.o.post(img, W, ch, mode);
      ch['m' + mode] = m;
      if (m) { for (let k = 0; k < 3; k++) mean[k] += m[k] * ch.area; cnt += ch.area; } else empty.push(ch);
    }
    const avg = mean.map((v) => (cnt ? v / cnt : 100));
    log[mode] = avg.map(Math.round); log.empty = empty.length;
    const filled = charts.filter((c) => c['m' + mode]).sort((a, b) => b.area - a.area).slice(0, 300);
    for (const ch of empty) {
      let best = avg, bd = Infinity;
      for (const f of filled) { const d = Math.hypot(f.c[0] - ch.c[0], f.c[1] - ch.c[1], f.c[2] - ch.c[2]) * (1.5 - dot(f.F.d, ch.F.d)); if (d < bd) { bd = d; best = f['m' + mode]; } }
      paintRect(img, W, ch.x, ch.y, ch.w, ch.h, best);
    }
    for (let i = 0; i < img.length; i += 4) if (!img[i + 3]) { img[i] = avg[0]; img[i + 1] = avg[1]; img[i + 2] = avg[2]; img[i + 3] = 255; }
  }
  hdr.dispose(); hdr2.dispose(); ldr.dispose(); gainTex.dispose();

  const n = A.length, uv = new Float32Array(n * 6);
  for (let t = 0; t < n; t++) {
    const c = charts[chartOf[t]];
    for (let k = 0; k < 3; k++) {
      if (c.o?.paint) { uv[t * 6 + k * 2] = c.x + 1 + cuv[t * 6 + k * 2] * (c.w - 2); uv[t * 6 + k * 2 + 1] = c.y + 1 + cuv[t * 6 + k * 2 + 1] * (c.h - 2); continue; }
      const p = [S[t * 9 + k * 3], S[t * 9 + k * 3 + 1], S[t * 9 + k * 3 + 2]];
      uv[t * 6 + k * 2] = c.x + (dot(p, c.F.r) - c.ou) * c.dens; uv[t * 6 + k * 2 + 1] = c.y + (c.ov - dot(p, c.F.u)) * c.dens;
    }
  }
  const name = cfg.name ?? id;
  for (const m of modes) await savePng(`${name}.${m}.png`, imgs[m], W, Ht);
  const bin = new Uint8Array(S.byteLength + uv.byteLength + chartOf.byteLength + muv.byteLength);
  let bo = 0; for (const a of [S, uv, chartOf, muv]) { bin.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), bo); bo += a.byteLength; }
  await post(name + '.bin', bin);
  if (cfg.preview) {
    // One close view from the nearest track eye.
    const e = (cfg.eyes ?? [])[Math.min(3, (cfg.eyes?.length ?? 1) - 1)];
    if (e && !cfg.views && !H.views) { const c = lo.map((x, k) => (x + hi[k]) / 2), d = Math.hypot(c[0] - e[0], c[2] - e[2]); cfg = { ...cfg, views: [view, [e.slice(0, 3), [c[0], Math.min(c[1], e[1] + d * 0.25), c[2]]]] }; }
    await preview(name, S, uv, imgs, W, Ht, lo, hi, cfg, view);
  }
  if (hidden.length) isolate(false);
  restore.forEach((f) => f());
  log.ms = Math.round(performance.now() - t0);
  await post(name + '.json', JSON.stringify({ id, W, H: Ht, tris: n, lo, hi, log, front: front ?? undefined, wires: H.wires?.({ cfg }) ?? [],
    charts: charts.map((c) => [c.x, c.y, c.w, c.h, ...c.c.map((v) => +v.toFixed(1)), ...c.F.d.map((v) => +v.toFixed(2)), +c.dens.toFixed(3), c.g, c.kind, c.hasM ? 1 : 0, +(c.o?.fixed ? c.o.k : 0).toFixed(2), c.o?.paint ? 1 : 0]) }));
  return log;
}

const showMat = (tex, night) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: tex }, k: { value: night ? NIGHT_RANGE : 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb * k, 1.0); }' });

async function preview(name, S, uv, imgs, W, H, lo, hi, cfg, view) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(S, 3));
  const t = new Float32Array(uv.length); for (let i = 0; i < uv.length; i += 2) { t[i] = uv[i] / W; t[i + 1] = uv[i + 1] / H; }
  g.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  const PW = 560, PH = 400, modes = Object.keys(imgs);
  const c = lo.map((x, k) => (x + hi[k]) / 2), R0 = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  const a0 = Math.atan2(view[0][2] - c[2], view[0][0] - c[0]);
  const views = cfg.views ?? HEROES[cur.id]?.views ?? [view, ...[2.4].map((da) => { const a = a0 + da, d = R0 * 2.1; return [[c[0] + Math.cos(a) * d, Math.max(c[1] + d * 0.2, 8), c[2] + Math.sin(a) * d], c]; })];
  const sheet = new OffscreenCanvas(PW * 2 * modes.length, PH * views.length), sx = sheet.getContext('2d');
  const pc = new THREE.PerspectiveCamera(45, PW / PH, 1, 8000);
  const rt = new THREE.WebGLRenderTarget(PW, PH, { type: THREE.HalfFloatType, samples: 4 }), out = new THREE.WebGLRenderTarget(PW, PH);
  const buf = new Uint8Array(PW * PH * 4);
  const grab = (col, row, bg, k) => {
    const ru = resolveMat.uniforms; ru.t.value = rt.texture; ru.ss.value = 1; ru.mode.value = 2; if (night && cfg.warm) ru.gain.value.set(k * 1.12, k * 0.98, k * 0.8); else ru.gain.value.set(k, k, k); ru.sat.value = 1; ru.cap.value = 10;
    blit(resolveMat, out);
    renderer.readRenderTargetPixels(out, 0, 0, PW, PH, buf);
    const id = new ImageData(PW, PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const i = ((PH - 1 - y) * PW + x) * 4, o = (y * PW + x) * 4, a = buf[i + 3] / 255;
      for (let q = 0; q < 3; q++) id.data[o + q] = buf[i + q] * a + bg[q] * (1 - a);
      id.data[o + 3] = 255;
    }
    sx.putImageData(id, col * PW, row * PH);
  };
  for (let mi = 0; mi < modes.length; mi++) {
    const mode = modes[mi], night = mode === 'night';
    const ex = await setHour(night ? (cfg.nightHour ?? 20.5) : (cfg.dayHour ?? 11.5), view);
    const bg = night ? [16, 18, 26] : [150, 175, 205];
    const tex = new THREE.DataTexture(imgs[mode], W, H); tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
    const sc = new THREE.Scene(); const mat = showMat(tex, night); sc.add(new THREE.Mesh(g, mat));
    views.forEach((v, row) => {
      pc.position.set(...v[0]); pc.lookAt(...v[1]); pc.updateMatrixWorld();
      renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, pc);
      grab(mi * 2, row, bg, ex.exposure);
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(sc, pc);
      grab(mi * 2 + 1, row, bg, night ? 1 : 0.9);
    });
    tex.dispose(); mat.dispose();
  }
  rt.dispose(); out.dispose(); g.dispose();
  await post(name + '.cmp.jpg', await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
}

async function inspect(id, lods = [0, 1, 2]) {
  await load(id);
  const out = {};
  for (const l of lods) {
    const root = await level(l), list = [];
    root.traverse((o) => {
      if (!o.material) return;
      const g = o.geometry, cnt = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position?.count ?? 0);
      for (const m of matsOf(o)) list.push(`${o.type} ${named(o, m)} [${m.type}] tris=${Math.round(cnt / 3)}${o.isInstancedMesh ? 'x' + o.count : ''} vis=${o.visible} tr=${m.transparent} bl=${m.blending} side=${m.side} at=${m.alphaTest} ${Object.keys(o.userData).join(',')}`);
    });
    out[l] = list;
  }
  return out;
}

await MeshoptSimplifier.ready;
/** Reference views of the desktop landmark from given cameras. */
async function shots(id, cfg) {
  await load(id); await level(cfg.src ?? 0);
  const c = cur.inst.center.toArray();
  const ex = await setHour(cfg.hour ?? 11.5, viewFor(c, c));
  const PW = 800, PH = 400, rt = new THREE.WebGLRenderTarget(PW, PH, { type: THREE.HalfFloatType, samples: 4 }), out = new THREE.WebGLRenderTarget(PW, PH);
  const buf = new Uint8Array(PW * PH * 4), sheet = new OffscreenCanvas(PW * 2, PH * Math.ceil(cfg.views.length / 2)), sx = sheet.getContext('2d');
  const pc = new THREE.PerspectiveCamera(62, PW / PH, 0.5, 8000);
  cfg.views.forEach((v, i) => {
    pc.position.set(...v[0]); pc.lookAt(...v[1]); pc.updateMatrixWorld();
    renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, pc);
    const ru = resolveMat.uniforms; ru.t.value = rt.texture; ru.ss.value = 1; ru.mode.value = 2; ru.gain.value.setScalar(ex.exposure); ru.sat.value = 1; ru.cap.value = 10;
    blit(resolveMat, out); renderer.readRenderTargetPixels(out, 0, 0, PW, PH, buf);
    const id2 = new ImageData(PW, PH);
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const a = ((PH - 1 - y) * PW + x) * 4, o = (y * PW + x) * 4; for (let q = 0; q < 3; q++) id2.data[o + q] = buf[a + q] * buf[a + 3] / 255 + 40 * (1 - buf[a + 3] / 255); id2.data[o + 3] = 255; }
    sx.putImageData(id2, (i % 2) * PW, (i >> 1) * PH);
  });
  await post(cfg.name + '.ref.jpg', await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
  if (hidden.length) isolate(false);
  return { id };
}

window.pb = { inspect, bake: (id, cfg) => (cfg.ref ? shots(id, cfg) : bake(id, cfg)), load, level, THREE };
