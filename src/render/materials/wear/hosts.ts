// Automatic application to existing kits. Each patch checks its anchors and leaves unfamiliar shaders alone.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../lighting/shared/shader';
import { canWear, wearExtension, wearFloors, wearChunk, type WearAttach } from './attach';
import { wearClass, type WearClass } from './presets';
import { wearLite, wearUniforms } from './state';

export const WEAR_HOSTS = { transit: true, interiors: true, library: true };

const cls = (c: WearClass | 'auto' | null) => (c === null ? -1 : c === 'auto' ? 8 : wearClass(c));
// Switch lookups avoid indexed constant arrays.
const table = (name: string, n: number, map: Record<number, WearClass | 'auto' | null>, rest: WearClass | 'auto' | null) =>
  `int ${name}(int i) { switch (i) { ${Array.from({ length: n }, (_, i) => `case ${i}: return ${cls(i in map ? map[i]! : rest)};`).join(' ')} } return -1; }`;
const has = (s: string, ...need: string[]) => need.every((n) => s.includes(n));

/** Up to four dominant floor heights in a set of geometries, from the area of upward faces. */
export function findFloors(geos: { g: THREE.BufferGeometry; m?: THREE.Matrix4 }[]): number[] {
  const bins = new Map<number, number>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (const { g, m } of geos) {
    const p = g.getAttribute('position'), idx = g.index;
    if (!p) continue;
    const n = idx ? idx.count : p.count;
    const step = 3 * Math.max(1, Math.floor(n / 3 / 60000));
    for (let i = 0; i + 2 < n; i += step) {
      a.fromBufferAttribute(p, idx ? idx.getX(i) : i);
      b.fromBufferAttribute(p, idx ? idx.getX(i + 1) : i + 1);
      c.fromBufferAttribute(p, idx ? idx.getX(i + 2) : i + 2);
      if (Math.abs(a.y - b.y) > 0.01 || Math.abs(a.y - c.y) > 0.01) continue;
      const area = 0.5 * ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z));
      if (area <= 0) continue;
      if (m) a.applyMatrix4(m);
      const k = Math.round(a.y * 20);
      bins.set(k, (bins.get(k) ?? 0) + area); total += area;
    }
  }
  const out: number[] = [];
  const sorted = [...bins].sort((x, y) => y[1] - x[1]);
  for (const [k, area] of sorted) {
    if (out.length === 4 || area < sorted[0]![1] * 0.15 || area < total * 0.04) break;
    if (out.every((y) => Math.abs(y - k / 20) > 2.5)) out.push(k / 20);
  }
  return out.sort((x, y) => y - x);
}

function floorsAround(root: THREE.Object3D, world: boolean): number[] {
  const geos: { g: THREE.BufferGeometry; m?: THREE.Matrix4 }[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && mesh.geometry) geos.push({ g: mesh.geometry, m: world ? mesh.matrixWorld : undefined });
  });
  return findFloors(geos);
}

function ancestor(o: THREE.Object3D, name: string) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name === name) return p;
  return null;
}

const SETUP = `mat3 wearV = transpose(mat3(viewMatrix));
  vec3 wearW = wearV * (-vViewPosition - viewMatrix[3].xyz), wearN = normalize(wearV * nonPerturbedNormal);`;

// ---------- MRT stations and entrances ----------
const T_TABLE = table('wearTCls', 26, {
  0: 'auto', 1: 'stone', 2: 'stone', 3: 'paint', 4: 'paint', 5: 'metal', 6: 'concrete', 7: 'tile', 8: 'metal', 9: 'metal',
  10: 'plastic', 11: 'plastic', 12: 'metal', 13: 'stone', 14: 'stone', 15: 'stone', 18: 'glass', 20: 'stone', 21: 'glass', 22: 'metal', 23: 'stone',
}, null);
const T_PARS = `${T_TABLE}
uniform vec4 wearFloors;
vec3 wearTPanel(int p) {
  if (p == 1) return vec3(1.2, 1.2, 0.0);
  if (p == 3 || p == 22) return vec3(1.2, 1.2, 0.0);
  if (p == 4) return vec3(1.6, 1.6, 0.0);
  if (p == 7) return vec3(0.3, 0.3, 0.0);
  if (p == 13) return vec3(0.6, 0.6, 0.0);
  if (p == 14 || p == 23) return vec3(1.2, 0.6, 0.5);
  return vec3(0.0);
}`;
const T_REFL = 'radiance = radiance * (1.0 - tIn) + env * tIn * tCav;';
const T_RUV = 'vec2 ruv = cp.xy / cp.w + tBump * 0.06;';
const T_MR = 'env = mr * uMirror.w;';
const T_GLASS = 'outgoingLight = specC * 1.3 + body;';

const transitFits = (f: string, glass: boolean) => canWear(f) && has(f, 'int pat', 'vec2 tdx', 'float tE', 'float tIn', T_REFL) && (!glass || has(f, T_GLASS));
const fits = new Map<string, boolean>();
/** Whether the host shader has the anchors. An extension that changes nothing would still cost a second program. */
function hostFits(m: THREE.Material, glass: boolean) {
  const key = m.customProgramCacheKey() + glass;
  let ok = fits.get(key);
  if (ok === undefined) {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
    try { m.onBeforeCompile(sh as any, null as any); ok = transitFits(sh.fragmentShader, glass); } catch { ok = true; }
    fits.set(key, ok);
  }
  return ok;
}

function transit(m: THREE.Material, o: THREE.Object3D) {
  const root = ancestor(o, 'transit-station') ?? ancestor(o, 'transit-exits');
  if (!root || !hostFits(m, m.transparent)) return;
  const outside = root.name === 'transit-exits';
  const floors = floorsAround(root, false);
  const glass = m.transparent;
  extendMaterial(m, {
    id: `wear-transit${glass ? '-glass' : ''}${wearLite() ? '-l' : ''}`, order: 30,
    uniforms: { ...wearUniforms, wearFloors: { value: wearFloors(outside ? floors.slice(-1) : floors) } },
    apply(sh) {
      let f = sh.fragmentShader;
      if (!transitFits(f, glass)) return;
      // The kit's own concrete layer carries broad noise and streaks, so no sampler is added.
      f = inject(f, 'lights_pars_begin', `vec4 wearHostMasks(vec2 uv, float fp) {
  vec4 t = textureLod(uAlb, vec3(uv, 6.0), log2(max(fp * 512.0, 1.0)));
  float a = (t.g - 0.5) * 4.0, b = (t.r - 0.59) * 3.5;
  return clamp(0.5 + vec4(a, b, b - a * 0.6, a * 0.5 - b * 0.7), 0.1, 0.9);
}
#define WEAR_HOST_MASKS wearHostMasks
${wearChunk()}${T_PARS}`);
      f = inject(f, 'lights_physical_fragment', `WearOut wearO; vec3 wearJ = vec3(0.0);
{
  ${SETUP}
  vec3 ln = vec3(wearN.x * uAxis.x - wearN.z * uAxis.y, wearN.y, wearN.x * uAxis.y + wearN.z * uAxis.x);
  int wc = ${glass ? 'WEAR_GLASS' : 'pat < 26 ? wearTCls(max(pat, 0)) : WEAR_AUTO'};
  WearIn w = wearInput(wc, vTW, ln);
  w.m = vTUv; w.dx = tdx; w.dy = tdy;
  w.above = wearAbove(vTPos.y, wearFloors);
  #ifdef USE_INSTANCING
  w.above = -1.0; w.touch = 0.5;
  #endif
  // Covered entrance lobbies are cleaned like the station.
  w.indoor = smoothstep(0.1, 0.6, tIn);
  w.panel = wearTPanel(pat);
  if (wc == WEAR_PAINT && tM > 0.5) w.cls = WEAR_METAL;
  ${glass ? '' : 'w.k *= 1.0 - clamp(tE * 4.0, 0.0, 1.0);'}
  // Open floor away from walls carries the traffic; occluded floor gathers grime.
  float open = vTCol.a;
  // Traffic gathers in meandering lanes along the station axis.
  float lane = 0.5 + 0.5 * sin(vTPos.x * 1.3 + sin(vTPos.z * 0.15) * 1.5);
  w.walk = smoothstep(0.8, 1.0, open) * smoothstep(0.3, 0.9, lane) * tIn;
  w.corner = (1.0 - smoothstep(0.55, 0.85, open)) * 0.5 * tIn;
  if (pat == 22) w.k *= 0.6;
  // Station terrazzo is satin: soft, stretched highlights.
  if (wc == WEAR_STONE) w.satin = 1.6;
  wearO = wearApply(w, diffuseColor.rgb, roughnessFactor, metalnessFactor);
  ${glass ? '' : `// Terrazzo chips break up highlights, as in close photos of station floors.
  if ((pat == 1 || pat == 13 || pat == 20) && wearO.dRough != 0.0) {
    float chip = clamp((dot(tAlb, vec3(0.3333)) / max(dot(vTCol.rgb, vec3(0.3333)), 1e-3) - 1.0) * 4.0, -1.0, 1.0) * min(w.k * wearState.x, 1.5);
    wearO.spec *= 1.0 + chip * 0.5;
    if (pat == 1) diffuseColor.rgb *= 1.0 + chip * 0.3;
  }`}
  wearJ = vec3(dot(wearO.tilt, w.T), dot(wearO.tilt, w.B), wc == WEAR_STONE ? clamp(w.k * wearState.x, 0.0, 1.0) : 0.0);
  vec3 tw = vec3(wearO.tilt.x * uAxis.x + wearO.tilt.z * uAxis.y, wearO.tilt.y, -wearO.tilt.x * uAxis.y + wearO.tilt.z * uAxis.x);
  normal = normalize(normal + mat3(viewMatrix) * tw);
}`, 'before');
      f = f.replace(T_REFL, 'env *= wearO.spec;\n  ' + T_REFL).replace(T_RUV, T_RUV + ' ruv += wearJ.xy * 0.35;')
        // Lamp reflections in station terrazzo stay bright although they are soft.
        .replace(T_MR, T_MR + ' env *= 1.0 + wearJ.z * 1.2 * smoothstep(0.6, 2.0, wearLum(mr));');
      if (glass) f = f.replace(T_GLASS, 'body += (tIrr * 0.318 + 0.05 * (1.0 - tIn)) * wearO.haze * 0.06;\n  ' + T_GLASS);
      sh.fragmentShader = f;
    },
  });
}

// ---------- The Shoppes ----------
const S_TABLE = table('wearSCls', 32, {
  0: 'auto', 1: 'paint', 16: 'stone', 17: 'stone', 18: 'paint', 19: 'wood', 20: 'stone', 21: 'wood', 22: 'metal', 26: 'paint', 27: 'paint', 28: 'plastic', 29: 'wood',
}, null);
const S_END = 'roughnessFactor = rough; metalnessFactor = metal; diffuseColor.rgb = alb;';
const S_RAD = 'radiance = rad * uGain.y;';

function shoppes(m: THREE.Material) {
  extendMaterial(m, {
    id: `wear-shoppes${wearLite() ? '-l' : ''}`, order: 30, uniforms: { ...wearUniforms },
    apply(sh) {
      let f = sh.fragmentShader;
      if (!canWear(f) || !has(f, S_END, S_RAD, '#define F1', 'float sheen')) return;
      // The venue's own noise: r broad, b fine, a medium.
      f = inject(f, 'lights_pars_begin', `vec4 wearHostMasks(vec2 uv, float fp) { return textureLod(tNoise, uv, log2(max(fp * 512.0, 1.0))).raba; }
#define WEAR_HOST_MASKS wearHostMasks
${wearChunk()}${S_TABLE}`);
      f = f.replace(S_END, `WearOut wearO;
{
  ${SETUP}
  vec3 ln = mat3(uToLocal) * wearN;
  WearIn w = wearInput(wearSCls(clamp(pat, 0, 31)), wearW, ln);
  bool low = vLoc.y < F1 - 0.05;
  w.above = max(vLoc.y - (low ? F0 : F1), 0.0);
  w.indoor = 1.0;
  bool slab = (pat == 16 || pat == 17) && ln.y > 0.9;
  w.m = slab ? vLoc.xz : vTx; w.dx = slab ? dFdx(vLoc.xz) : dFdx(vTx); w.dy = slab ? dFdy(vLoc.xz) : dFdy(vTx);
  if (pat == 16) w.panel = vec3(1.2, 0.6, 0.5);
  else if (pat == 17) w.panel = vec3(1.5, 0.75, 0.5);
  else if (pat == 18) w.panel = vec3(1.5, 3.0, 0.0);
  else if (pat == 20) w.panel = vec3(1.2, 0.6, 0.5);
  w.k = (pat == 0 || pat == 9 ? 1.0 : 0.6) * (1.0 - clamp(vSurf.z * 30.0, 0.0, 1.0));
  if (slab) {
    vec4 pl = shPlan(vLoc.xz);
    float open = low ? pl.b : pl.a;
    float lane = 1.0 - smoothstep(0.3, 1.8, abs(abs(vLoc.x) - (low ? 7.6 : 9.0)));
    // The venue already dulls its walking lines; only a trace is added here.
    w.walk = lane * 0.3;
    w.corner = (1.0 - smoothstep(0.45, 0.8, open)) * 0.4;
    w.k *= 0.9; w.satin = 0.9;
    if (!low && pat == 16) {
      // Photos of the upper deck show an even, crisp polish and clear tone steps between slabs.
      float ck = clamp(wearState.x, 0.0, 1.0);
      rough = mix(rough, rough * mix(0.8, 0.55, lane), ck);
      sheen = mix(sheen, 1.3, ck);
      w.walk = 0.0; w.satin = 0.6;
      vec2 sg = vLoc.xz / vec2(1.2, 0.6); sg.x += floor(sg.y) * 0.5;
      float tone = wearHash3(mod(floor(sg), 509.0) + 11.5).x - 0.5;
      alb *= 1.0 + tone * 0.16 * ck * (1.0 - smoothstep(0.1, 0.4, length(w.dy)));
    }
  } else w.corner = (1.0 - smoothstep(0.5, 0.8, vLight.y)) * 0.4;
  wearO = wearApply(w, alb, rough, metal);
  jit += wearO.tilt.xz * 0.8;
}
${S_END}`);
      sh.fragmentShader = f.replace(S_RAD, 'radiance = rad * uGain.y * wearO.spec;');
    },
  });
}

// ---------- Generic interior kit ----------
const I_TABLE = table('wearICls', 10, { 0: 'auto', 1: 'paint', 2: 'tile', 3: 'tile', 4: 'metal', 5: 'metal', 6: 'metal', 7: 'wood', 8: 'concrete', 9: 'paint' }, null);

const lateFloors = new WeakMap<THREE.Material, THREE.Vector4>();
let pending = 0;

function kit(m: THREE.Material, o: THREE.Object3D, early: boolean) {
  const floors = early ? [] : floorsAround(o.parent ?? o, true);
  const ext = wearExtension(m, {
    key: 'interior-kit', floors, indoor: 0.7, pars: I_TABLE,
    select: `w.cls = pat < 10 ? wearICls(max(pat, 0)) : WEAR_NONE;
  w.m = vTx; w.dx = dFdx(vTx); w.dy = dFdy(vTx);
  w.k = (pat == 0 || pat == 9 ? 1.0 : 0.6) * (1.0 - clamp(vSurf.z * 30.0, 0.0, 1.0));
  w.panel = pat == 2 ? vec3(0.3, 0.3, 0.0) : pat == 3 ? vec3(0.2, 0.2, 0.0) : vec3(0.0);
  w.walk = 0.6 * smoothstep(0.7, 1.0, vLight.y);
  w.corner = (1.0 - smoothstep(0.5, 0.8, vLight.y)) * 0.7;`,
  })!;
  const apply = ext.apply;
  ext.apply = (sh, r) => { if (has(sh.fragmentShader, 'int pat = int(vSurf.w', 'float iHash')) apply(sh, r); };
  if (early) { lateFloors.set(m, ext.uniforms!.wearFloors!.value); pending++; }
  extendMaterial(m, ext);
}

const seen = new WeakSet<THREE.Material>();

/** Called on draws and precompiles; inspects each material once. */
export function offerWear(m: THREE.Material, o: THREE.Object3D) {
  if (seen.has(m)) {
    if (pending) {
      const f = lateFloors.get(m);
      if (f) { f.copy(wearFloors(floorsAround(o.parent ?? o, true))); lateFloors.delete(m); pending--; }
    }
    return;
  }
  seen.add(m);
  const s = m as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial || m.userData.wear) return;
  const key = m.customProgramCacheKey();
  if (!key.startsWith('sr:')) return;
  if (m.name === 'transit-uber' || m.name === 'transit-glass') {
    if (WEAR_HOSTS.transit && !key.includes('transit-car')) transit(m, o);
  } else if (key.endsWith('|shoppes-main')) {
    if (WEAR_HOSTS.interiors) shoppes(m);
  } else if (key.endsWith('|interior-base') && !s.map) {
    if (WEAR_HOSTS.interiors) kit(m, o, false);
  }
}

/** Called before precompiling, so the plain interior program is not built only to be replaced. Floors wait for the first draw. */
export function offerWearEarly(m: THREE.Material, o: THREE.Object3D) {
  const s = m as THREE.MeshStandardMaterial;
  if (!WEAR_HOSTS.interiors || !s.isMeshStandardMaterial || s.map || m.userData.wear || seen.has(m)) return;
  const key = m.customProgramCacheKey();
  if (!key.startsWith('sr:') || !key.endsWith('|interior-base')) return;
  seen.add(m); kit(m, o, true);
}

const LIBRARY: Record<string, WearClass> = {
  concrete: 'concrete', 'concrete-board': 'concrete', 'concrete-floor': 'concrete', kerb: 'concrete', paving: 'concrete',
  granite: 'stone', 'granite-polished': 'stone', stone: 'stone', marble: 'stone', terrazzo: 'stone', 'ceramic-tile': 'tile',
  plaster: 'paint', 'painted-metal': 'paint', timber: 'wood', 'timber-deck': 'wood',
  'brushed-metal': 'metal', stainless: 'metal', aluminium: 'metal', 'glass-plain': 'glass', 'glass-window': 'glass',
};

/** Extension for a library material in world space. */
export function libraryWear(m: THREE.Material, id: string, groundY: number) {
  const c = LIBRARY[id];
  if (!c || !WEAR_HOSTS.library) return null;
  const o: WearAttach = { preset: c, strength: 0.8, floors: groundY, walk: 0.4 };
  return wearExtension(m, o);
}
