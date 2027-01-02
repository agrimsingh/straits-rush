// Runtime half of the shophouse kit: draws pre-rendered rooms over tagged panes and plants vegetation
// where tiles ask for it. Both follow the visibility of the tile geometry that carries them.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem } from '../../../../core/world-types';
import { extendMaterial, inject } from '../../../../render/lighting/shared/shader';
import { plant } from '../../../vegetation/api';
import type { VegHandle } from '../../../vegetation/api';
import type { MeshData } from '../../core/sink';
import type { BuildingMaterials, TileMesh } from '../../render/material';
import { freeCanvas } from '../../../../perf/mem/buildings/shed';
import { keepCardVertices } from '../../../../perf/mem/buildings/tile';
import { leanArray, leanTextures } from '../../render/texpack';
import { getBuildingsRuntime } from '../../runtime';
import { LAYERS, ROOM_ASSET, ROOM_SHAPE, SHEET_COLS, readCarriers } from './interiors';
import type { Card, Sown } from './interiors';

const VERT_PARS = /* glsl */ `
attribute vec2 rUv; attribute vec4 rCard; attribute vec2 rSize;
varying vec2 vRUv; flat varying vec4 vRCard; flat varying vec2 vRSize; varying vec3 vRWorld; varying vec3 vRN;`;
const VERT_MAIN = /* glsl */ `
vRUv = rUv; vRCard = rCard; vRSize = rSize;
vRWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vRN = mat3(modelMatrix) * objectNormal;
// win the depth test against the pane underneath
vec3 rTo = cameraPosition - vRWorld; float rL = length(rTo);
transformed += rTo / max(rL, 1e-3) * min(rL * 0.5, 0.006 + rL * 0.0008);`;
const FRAG_PARS = /* glsl */ `
uniform mediump sampler2DArray rRooms; uniform vec4 rEnv; uniform vec3 rTune;
varying vec2 vRUv; flat varying vec4 vRCard; flat varying vec2 vRSize; varying vec3 vRWorld; varying vec3 vRN;`;
// rCard: layer, gain, flags (1 flip, 2 open, 4 flat)
const FRAG_MAIN = /* glsl */ `
vec3 rEmit = vec3(0.0); float rDirect = 1.0, rSpec = 1.0;
{
  vec3 N = normalize(vRN), V = normalize(cameraPosition - vRWorld);
  int fl = int(vRCard.z + 0.5);
  float night = smoothstep(0.15, 0.9, rEnv.x);
  vec2 duv = fwidth(vRUv);
  if ((fl & 4) != 0) {
    vec3 c = texture(rRooms, vec3(vRUv, vRCard.x)).rgb;
    diffuseColor.rgb = c * 0.7;
    rEmit = c * vRCard.y * mix(0.25, 1.0, night) * rEnv.z;
  } else {
    vec3 T = vec3(N.z, 0.0, -N.x);
    vec3 d = vec3(-dot(V, T), -V.y, max(dot(V, N), 0.05));
    float facing = d.z;
    // wide fronts hold several bays of the same room
    float bays = max(1.0, floor(vRSize.x / (vRSize.y * ${(ROOM_SHAPE.w / ROOM_SHAPE.h).toFixed(3)}) + 0.1));
    float W = vRSize.x / bays, H = vRSize.y;
    float x = clamp(vRUv.x, 0.0, 0.9999) * bays, bay = floor(x);
    vec3 p = vec3(x - bay, clamp(vRUv.y, 0.001, 0.999), 0.0);
    // ease grazing rays inward so the side walls keep their shape
    float obl = 1.0 - smoothstep(0.25, 0.8, d.z);
    float D = clamp(H * 1.6, 4.0, 6.5) * mix(1.0, 0.45, obl);
    d = normalize(vec3(d.x * mix(1.0, 0.22, obl), d.y * mix(1.0, 0.7, obl), max(d.z, 0.3)));
    vec3 r = d / vec3(W, H, D);
    vec3 inv = (step(0.0, r) * 2.0 - 1.0) / max(abs(r), vec3(1e-5));
    vec3 tb = (step(0.0, r) - p) * inv;
    float th = max(min(min(tb.x, tb.y), tb.z), 0.0);
    vec3 h = clamp(p + r * th, 0.0, 1.0);
    vec2 iuv = 0.5 + (h.xy - 0.5) / (1.0 + h.z);
    bool flip = ((fl & 1) != 0) != (mod(bay, 2.0) > 0.5);
    if (flip) iuv.x = 1.0 - iuv.x;
    float px = max(duv.x * bays, duv.y) / (1.0 + h.z);
    vec2 gd = vec2(max(px, 1e-4), 0.0);
    vec3 c = textureGrad(rRooms, vec3(iuv, vRCard.x), gd, gd.yx).rgb;
    if (tb.x <= th + 1e-4 && h.z < 0.6 && obl > 0.0) {
      // seen along the street, a side wall borrows an unstretched, mirrored run of the back wall
      float su = abs(fract(h.z * D / W * 0.5 + 0.2) * 2.0 - 1.0);
      vec2 wuv = 0.5 + (vec2(su, h.y) - 0.5) * 0.5;
      vec2 gs = max(gd, vec2(0.004, 0.0));
      vec3 side = textureGrad(rRooms, vec3(wuv, vRCard.x), gs, gs.yx).rgb * 0.7;
      c = mix(c, side, (1.0 - smoothstep(0.3, 0.6, h.z)) * min(1.0, obl * 1.6));
    }
    c = min(c / 0.3, vec3(3.4));
    float lum = dot(c, vec3(0.3, 0.6, 0.1));
    // by day the eye adapts to the street: rooms sink into shade and only fittings hold
    vec3 day = mix(vec3(lum), c, 0.85) * (0.8 + 0.6 * smoothstep(1.8, 3.2, lum));
    // after dark keep the mid-tones down so fittings and displays carry the light
    vec3 lit = c * (0.7 + 0.5 * smoothstep(1.2, 3.2, lum));
    c = mix(day, lit, night) * vRCard.y * mix(1.0, 0.8, obl);
    // shade under the lintel and along the jambs
    vec2 m = vRUv * vRSize;
    float occ = mix(0.55, 1.0, smoothstep(0.0, 0.7, vRSize.y - m.y)) * mix(0.75, 1.0, smoothstep(0.0, 0.3, min(m.x, vRSize.x - m.x)));
    bool open = (fl & 2) != 0;
    float k = mix(rTune.x, rTune.y, night) * rEnv.z;
    if (!open) k *= mix(0.5, 1.0, smoothstep(0.1, 0.6, facing)) * 0.85;
    rEmit = c * k * occ;
    rEmit /= 1.0 + max(rEmit.r, rEmit.g) * 1.2 * night;
    diffuseColor.rgb = min(c, vec3(2.0)) * rTune.z * occ;
    rDirect = 0.05; rSpec = open ? 0.0 : 1.0;
  }
}`;
const FRAG_AO = /* glsl */ `
reflectedLight.directDiffuse *= rDirect; reflectedLight.directSpecular *= rSpec; reflectedLight.indirectSpecular *= rSpec;`;

async function loadRooms(size: number, lean?: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
  const buf = await assetIO.tryRead(ROOM_ASSET);
  if (!buf) return null;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
  const rows = Math.ceil(LAYERS.length / SHEET_COLS), W = size * SHEET_COLS;
  const cv = new OffscreenCanvas(W, size * rows), cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
  const src = new Uint32Array(cx.getImageData(0, 0, cv.width, cv.height).data.buffer), out = new Uint32Array(size * size * LAYERS.length);
  for (let l = 0; l < LAYERS.length; l++) {
    const ox = (l % SHEET_COLS) * size, oy = Math.floor(l / SHEET_COLS) * size;
    // rows run bottom up
    for (let y = 0; y < size; y++) { const s = (oy + size - 1 - y) * W + ox; out.set(src.subarray(s, s + size), (l * size + y) * size); }
  }
  freeCanvas(cv);
  if (lean) {
    // the worker takes the pixels, so a failure decodes again
    try { const c = await leanArray(new Uint8Array(out.buffer), size, LAYERS.length, lean); if (c) { c.anisotropy = 4; return c; } }
    catch (e) { console.warn('[shophouse] rooms left uncompressed', e); return loadRooms(size); }
  }
  const t = new THREE.DataArrayTexture(new Uint8Array(out.buffer), size, size, LAYERS.length);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

function roomMaterial(tex: THREE.Texture, env: BuildingMaterials['env'], tune: THREE.Vector3) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0 });
  m.name = 'shophouse-rooms'; m.userData.shared = true; m.userData.pbr = 'own';
  m.defines = { ...m.defines, SR_SIMPLE_WET: '' };
  extendMaterial(m, {
    id: 'shophouse-rooms-1', order: -10,
    uniforms: { rRooms: { value: tex }, rEnv: env, rTune: { value: tune } },
    apply: (s) => {
      s.vertexShader = inject(inject(s.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT_MAIN);
      let f = inject(s.fragmentShader, 'common', FRAG_PARS);
      f = inject(f, 'map_fragment', FRAG_MAIN);
      f = inject(f, 'emissivemap_fragment', 'totalEmissiveRadiance = rEmit;');
      s.fragmentShader = inject(f, 'aomap_fragment', FRAG_AO);
    },
  });
  return m;
}

/** What hides a carried vertex: its tile range, toggleable building and frontage. */
interface Owner { range?: string; part?: string; front?: string }

function owners(d: MeshData): (v: number) => Owner {
  const spans: [number, string][] = [];
  for (const k in d.ranges ?? {}) { const [s, n] = d.ranges![k]; if (n) spans.push([d.idx[s], k]); }
  spans.sort((a, b) => a[0] - b[0]);
  const parts = Object.entries(d.parts ?? {});
  return (v) => {
    let range: string | undefined;
    for (const [s, k] of spans) { if (s <= v) range = k; else break; }
    return { range, part: parts.find(([, p]) => v >= p[2] && v < p[3])?.[0], front: d.infill.find((f) => v >= f.start && v < f.start + f.count)?.frontage };
  };
}

interface Live { attach(m: THREE.Material): void; drop(): void }

function furnishTile(t: TileMesh, d: MeshData, cards: Card[], sown: Sown[], co: Owner[], so: Owner[], mode: (id: string) => string): Live {
  const off = new Set<string>(), offParts = new Set<string>(), opened = new Set<string>();
  for (const o of co) if (o.front && mode(o.front) !== 'closed') opened.add(o.front);
  const shown = (o: Owner) => !(o.range && off.has(o.range)) && !(o.part && offParts.has(o.part)) && !(o.front && opened.has(o.front));
  let geo: THREE.BufferGeometry | null = null, mesh: THREE.Mesh | null = null, veg: VegHandle | null = null, vegN = -1;

  const writeIdx = () => {
    if (!geo) return;
    const I = geo.index!.array as Uint32Array;
    for (let i = 0; i < cards.length; i++) {
      const b = i * 4, o = i * 6;
      if (shown(co[i])) { I[o] = b; I[o + 1] = b + 1; I[o + 2] = b + 2; I[o + 3] = b; I[o + 4] = b + 2; I[o + 5] = b + 3; } else I.fill(b, o, o + 6);
    }
    geo.index!.needsUpdate = true;
  };
  const sync = () => {
    writeIdx();
    const list = sown.filter((_, i) => shown(so[i]));
    if (list.length === vegN) return;
    vegN = list.length; veg?.remove();
    veg = list.length ? plant(list.map((s) => ({ species: s.species, position: [s.x, s.y, s.z], height: s.height, crown: s.crown }))) : null;
  };
  sync();

  const { setOpen, setRangeVisible, setPartVisible, dispose } = t;
  t.setOpen = (id, m) => { setOpen(id, m); if (m === 'closed') opened.delete(id); else opened.add(id); sync(); };
  t.setRangeVisible = (k, on) => { setRangeVisible(k, on); if (on === !off.has(k)) return; if (on) off.delete(k); else off.add(k); sync(); };
  t.setPartVisible = (id, on) => { const r = setPartVisible(id, on); if (r && on === offParts.has(id)) { if (on) offParts.delete(id); else offParts.add(id); sync(); } return r; };
  const drop = () => { veg?.remove(); veg = null; mesh?.removeFromParent(); geo?.dispose(); geo = mesh = null; };
  t.dispose = () => { drop(); dispose(); };

  return {
    drop,
    attach(mat) {
      if (!cards.length || mesh) return;
      const n = cards.length * 4, pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), card = new Float32Array(n * 4), size = new Float32Array(n * 2);
      cards.forEach((c, i) => {
        for (let k = 0; k < 4; k++) {
          const s = c.v + k, o = i * 4 + k;
          for (let a = 0; a < 3; a++) { pos[o * 3 + a] = d.pos[s * 3 + a]; nrm[o * 3 + a] = d.nrm[s * 4 + a] / 127; }
          uv[o * 2] = d.uv[s * 2]; uv[o * 2 + 1] = d.uv[s * 2 + 1];
          card.set([c.layer, c.gain, (c.flip ? 1 : 0) | (c.open ? 2 : 0) | (c.flat ? 4 : 0), 0], o * 4);
          size[o * 2] = c.w; size[o * 2 + 1] = c.h;
        }
      });
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      geo.setAttribute('rUv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('rCard', new THREE.BufferAttribute(card, 4)); geo.setAttribute('rSize', new THREE.BufferAttribute(size, 2));
      geo.setIndex(new THREE.BufferAttribute(new Uint32Array(cards.length * 6), 1));
      geo.computeBoundingSphere(); writeIdx();
      mesh = new THREE.Mesh(geo, mat); mesh.name = 'shophouse-rooms'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
      t.group.add(mesh);
    },
  };
}

export default (): GameSystem => {
  let mats: BuildingMaterials | null = null, orig: BuildingMaterials['createTile'] | null = null;
  let mat: THREE.Material | null = null, tex: THREE.Texture | null = null, dead = false;
  const live = new Set<Live>();
  return {
    id: 'shophouse-live', order: 1, inSandbox: false,
    init(ctx) {
      const rt = getBuildingsRuntime();
      if (!rt || ctx.quality.level < 1 || ctx.params.raw.get('shoplive') === '0') return;
      mats = rt.mats;
      const make = (orig = mats.createTile);
      // day emission, night emission, albedo
      const q = ctx.params.raw.get('shoptune')?.split(',').map(Number);
      const tune = new THREE.Vector3(q?.[0] ?? 0.02, q?.[1] ?? 0.36, q?.[2] ?? 0.01);
      const load = () => void ctx.track(loadRooms(ctx.quality.level >= 2 ? 512 : 384, leanTextures(ctx.quality.level) ? ctx.renderer : undefined).then((t) => {
        if (!t || dead) { t?.dispose(); return; }
        tex = t; mat = roomMaterial(t, rt.mats.env, tune);
        ctx.materials.extend?.(mat, { wettable: 0 });
        for (const l of live) l.attach(mat);
      }).catch((e) => console.warn('[shophouse] rooms', e)));
      let asked = false;
      mats.createTile = (d, shadows, mode, defer) => {
        const { cards, sown } = d.ranges ? readCarriers(d) : { cards: [], sown: [] };
        if (!cards.length && !sown.length) return make.call(rt.mats, d, shadows, mode, defer);
        // owners are read before the tile hides any open frontage
        const own = owners(d), co = cards.map((c) => own(c.v)), so = sown.map((s) => own(s.v));
        const t = make.call(rt.mats, d, shadows, mode, defer);
        const [src, own2] = keepCardVertices(d, cards);
        const l = furnishTile(t, src, own2, sown, co, so, mode ?? (() => 'closed'));
        const drop = l.drop; l.drop = () => { live.delete(l); drop(); };
        const end = t.dispose; t.dispose = () => { live.delete(l); end(); };
        live.add(l);
        if (mat) l.attach(mat);
        else if (!asked && cards.length) { asked = true; load(); }
        return t;
      };
    },
    dispose() {
      dead = true;
      if (mats && orig) mats.createTile = orig;
      for (const l of [...live]) l.drop();
      mat?.dispose(); tex?.dispose();
    },
  };
};
