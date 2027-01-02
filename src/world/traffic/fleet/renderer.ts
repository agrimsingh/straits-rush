import { releaseFixed } from '../../../perf/mem/vehicles/fixed';
import * as THREE from 'three';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { env as srEnv } from '../../../render/lighting/shared';
import { CLASSES } from '../sim/classes';
import type { FleetRenderer, LifeFrame, VehicleView } from '../sim/shared';
import type { ModelId } from './catalog';
import type { MeshData, ModelData } from './generate';
import { DATA_W, LODS } from './layout';
import { loadFleet } from './load';
import { NM_W } from './normals';
import { GLARE, glareTexels } from './glare';
import { GRAIN } from './grain';
import { lin } from './paint';
import { Surround } from './surround';
import { SUN_STRIDE, SunShadow } from './sunShadow';
import { LIVERIES, pickLivery, RANGES } from './livery';
import { BEAM_ROWS, BODY_KINDS, bodyGroups, createBodyMaterial, type BodyKind, createDepthMaterial, createGroundMaterial, FACADE_BYTES, facadeTexture } from './material';
import { G } from './parts';
import { DEFAULT_DESTS, PLATE_RANGES, TextAtlas, TW, TH, type PlateKind } from './text';

export const MAX_INSTANCES = 640;
const STRIDE = 20, GSTRIDE = 20, GNAMES = ['gA', 'gB', 'gC', 'gD', 'gE'];
/** Per-model batches; with the distant and ground batches this keeps the fleet at 25 draws. */
const MAX_DRAWS = 23, GROUND_TRIS = 12;

export const hash = (s: number, k: number) => {
  let h = Math.imul((s ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

type Pick = [ModelId, number][];
interface ClassLook { models: Pick; livery: keyof typeof RANGES; plate: PlateKind; groups: number[]; fitHeight: boolean }
const LOOKS: Record<string, ClassLook> = {
  sedan: { models: [['sedan', 3], ['liftback', 1.5], ['exec', 2], ['hatch', 2]], livery: 'private', plate: 'car', groups: [], fitHeight: true },
  suv: { models: [['crossover', 1.2], ['suvbox', 1], ['hatch', 0.8]], livery: 'private', plate: 'car', groups: [], fitHeight: true },
  mpv: { models: [['mpv', 1.2], ['suvbox', 0.8]], livery: 'private', plate: 'car', groups: [], fitHeight: true },
  taxi: { models: [['liftback', 3], ['sedan', 1], ['exec', 0.7]], livery: 'taxi', plate: 'taxi', groups: [G.taxi], fitHeight: false },
  van: { models: [['van', 1.3], ['lorry', 1]], livery: 'van', plate: 'van', groups: [], fitHeight: true },
  rider: { models: [['scooter', 1]], livery: 'rider', plate: 'bike', groups: [], fitHeight: false },
  ebike: { models: [['scooter', 1]], livery: 'ebike', plate: 'bike', groups: [], fitHeight: false },
  police: { models: [['sedan', 1]], livery: 'police', plate: 'police', groups: [G.police], fitHeight: false },
  ambulance: { models: [['ambulance', 1]], livery: 'ambulance', plate: 'police', groups: [], fitHeight: true },
  'bus-dd': { models: [['busdd', 1]], livery: 'bus', plate: 'bus', groups: [], fitHeight: true },
  'bus-sd': { models: [['bussd', 1]], livery: 'bus', plate: 'bus', groups: [], fitHeight: true },
};
const OPS: Record<string, number> = { SBST: 0, SMRT: 1, TTS: 2, GAS: 3 };

interface Batch {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>;
  data: Float32Array; buf: THREE.InstancedInterleavedBuffer;
  n: number; cap: number; tris: number; still?: number;
}

interface Baked { def: ModelData; geo: THREE.InstancedBufferGeometry[]; tris: number[]; size: [number, number, number] }

function toGeometry(m: MeshData) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('aNrm', new THREE.BufferAttribute(m.nrm, 4, true));
  g.setAttribute('aUv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('aCol', new THREE.BufferAttribute(m.col, 4, true));
  g.setAttribute('aMeta', new THREE.BufferAttribute(m.meta, 4));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  return g;
}
function geoBytes(g: THREE.BufferGeometry) {
  let b = g.index ? g.index.array.byteLength : 0;
  for (const k in g.attributes) { const a = g.attributes[k] as THREE.BufferAttribute; if (!(a as any).isInterleavedBufferAttribute) b += a.array.byteLength; }
  return b;
}

interface Cached {
  id: number; seed: number; cls: number; model: number; livery: number; plate: number; bits: number; dest: number; gen: number;
  route: string | undefined; frame: number; sx: number; sy: number; sz: number; rad: number; slot: number; cast: number; beam: number; lit: number; rise: Float32Array | null; rx: number; rz: number; rh: number; tone: number[];
}

export class Fleet implements FleetRenderer {
  readonly group = new THREE.Group();
  readonly text = new TextAtlas();
  models: Baked[] = [];
  private batches: Batch[] = [];
  private casters: Batch[] = [];
  private ground!: Batch;
  /** Headlamp beams, drawn ahead of every contact shadow. */
  private beams!: Batch;
  private spill = new Int32Array(MAX_INSTANCES);
  private spillEff = new Float32Array(MAX_INSTANCES);
  private roads: { deckHeight?(x: number, z: number, y: number): number | null } | undefined;
  private refits = 0;
  private distant!: Batch;
  private uPx = { value: 2 / 720 };
  private bodyPrograms = 1;
  private mats = {} as Record<BodyKind, THREE.MeshStandardMaterial>;
  private depth!: THREE.MeshDepthMaterial;
  private gmat!: THREE.ShaderMaterial;
  private tex: THREE.Texture[] = [];
  private textTex!: THREE.CanvasTexture;
  private u = {
    uData: { value: null as THREE.Texture | null }, uMarks: { value: null as THREE.Texture | null }, uText: { value: null as THREE.Texture | null },
    uMarksInv: { value: new THREE.Vector2() }, uNorm: { value: null as THREE.Texture | null }, uNormInv: { value: 1 }, uEnv: { value: new THREE.Vector4() }, uSky: { value: new THREE.Vector4() },
    uHor: { value: new THREE.Vector4() }, uGnd: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(-0.6, 0.6, 0.4) }, uGrain: { value: null as THREE.Texture | null }, flFill: { value: new THREE.Vector4() }, uFog: { value: 0 },
    uRing: { value: null as THREE.Texture | null }, uFacade: { value: null as THREE.Texture | null },
  };
  private looks: { idx: number[]; cdf: number[]; look: ClassLook }[] = [];
  private cache = new Map<number, Cached>();
  private frame = 0;
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private planes = new Float32Array(112);
  private keys = new Float32Array(MAX_INSTANCES);
  private vis = new Int32Array(MAX_INSTANCES);
  private sortIdx = new Float64Array(MAX_INSTANCES);
  private info = { visible: 0, draws: 0, tris: 0, hero: 0, mid: 0, far: 0, shadowTris: 0, shadowDraws: 0 };
  private bytes = { geo: 0, tex: 0 };
  buildMs = 0;
  /** Debug overrides for the sandbox. */
  forceLod = -1;
  private around!: Surround;
  private sun = new SunShadow();
  private sunB!: Batch;

  constructor(private ctx: WorldContext, root: THREE.Group) {
    this.group.name = 'traffic-fleet';
    this.group.userData.perfLayer = 'traffic';
    this.group.userData.reflection = false;
    this.group.matrixAutoUpdate = false;
    root.add(this.group);
    this.around = new Surround(ctx);
    this.around.tone = (v) => this.entry(v).tone;
    this.u.uRing.value = this.around.tex;
  }

  async build() {
    const t0 = performance.now();
    const gen = await loadFleet();
    const { data, rows, normals: nrm, normalRows: nRows, marks: px, marksW, marksH: H } = gen;
    for (const { def, lods } of gen.models) {
      const geo = lods.map(toGeometry);
      for (const g of geo) this.bytes.geo += geoBytes(g);
      this.models.push({ def, geo, tris: lods.map((m) => m.idx.length / 3), size: [def.W, def.H, def.L] });
    }
    const dt = new THREE.DataTexture(data, DATA_W, rows, THREE.RGBAFormat, THREE.FloatType);
    dt.needsUpdate = true;
    const nt = new THREE.DataTexture(nrm, NM_W, nRows, THREE.RGFormat, THREE.HalfFloatType);
    nt.minFilter = nt.magFilter = THREE.LinearFilter; nt.needsUpdate = true;
    this.u.uNorm.value = nt; this.u.uNormInv.value = 1 / nRows; this.tex.push(nt);
    const gt = new THREE.DataTexture(gen.grain, GRAIN, GRAIN);
    gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.generateMipmaps = true;
    gt.minFilter = THREE.LinearMipmapLinearFilter; gt.magFilter = THREE.LinearFilter; gt.needsUpdate = true;
    this.u.uGrain.value = gt; this.tex.push(gt);
    this.u.uFacade.value = facadeTexture(gen.facade);
    const mk = new THREE.DataArrayTexture(px, marksW, H, 2);
    mk.format = THREE.RGBAFormat; mk.generateMipmaps = true;
    mk.minFilter = THREE.LinearMipmapLinearFilter; mk.magFilter = THREE.LinearFilter;
    mk.needsUpdate = true;
    this.u.uMarksInv.value.set(1 / marksW, 1 / H);
    this.textTex = new THREE.CanvasTexture(this.text.canvas as HTMLCanvasElement);
    this.textTex.flipY = false;
    this.textTex.format = THREE.RedFormat;
    this.textTex.colorSpace = THREE.NoColorSpace;
    this.textTex.anisotropy = 4;
    this.u.uData.value = dt; this.u.uMarks.value = mk; this.u.uText.value = this.textTex;
    this.tex.push(dt, mk, this.textTex);
    releaseFixed('traffic fleet', [mk, nt, dt, gt]);
    this.bytes.tex = data.byteLength + nrm.byteLength + GRAIN * GRAIN * 4 * 1.333 + px.byteLength * 1.333 + TW * TH * 1.333;
    this.setDestinations(DEFAULT_DESTS);

    this.looks = CLASSES.map((cl) => {
      const look = LOOKS[cl.id] ?? LOOKS.sedan;
      let list = look.models.map(([id, w]) => [this.models.findIndex((m) => m.def.id === id), w] as const).filter(([i]) => i >= 0);
      if (!list.length) list = [[0, 1]];
      const tot = list.reduce((s, x) => s + x[1], 0);
      let acc = 0;
      return { look, idx: list.map((x) => x[0]), cdf: list.map((x) => (acc += x[1] / tot)) };
    });

    const groups = bodyGroups(this.ctx?.params?.raw?.get('fleetshare'));
    this.bodyPrograms = groups.length;
    for (const k of Object.keys(BODY_KINDS) as BodyKind[]) this.mats[k] = createBodyMaterial(this.u, k, groups);
    this.depth = createDepthMaterial(this.u);
    const glare = new THREE.DataTexture(glareTexels(), GLARE, GLARE);
    glare.wrapS = glare.wrapT = THREE.RepeatWrapping; glare.generateMipmaps = true;
    glare.minFilter = THREE.LinearMipmapLinearFilter; glare.magFilter = THREE.LinearFilter; glare.needsUpdate = true;
    this.tex.push(glare); this.bytes.tex += GLARE * GLARE * 4 * 1.333;
    this.gmat = createGroundMaterial({ uEnv: this.u.uEnv, uFog: this.u.uFog, uPx: this.uPx, uHor: this.u.uHor, uGlare: { value: glare } });
    const fg = toGeometry(gen.far);
    this.bytes.geo += geoBytes(fg);
    this.distant = this.batch(fg, this.mats.far, 256, STRIDE, ['iA', 'iB', 'iC', 'iD', 'iE'], gen.far.idx.length / 3);
    this.distant.mesh.name = 'fleet-distant';
    this.distant.mesh.receiveShadow = true;
    this.models.forEach((m, i) => {
      const d = m.def, kind: BodyKind = d.cabin?.kind === 1 ? 'bus' : 'car';
      for (let l = 0; l < LODS; l++) {
        const b = this.batch(this.share(m.geo[l]), this.mats[l === 0 && d.hull && kind === 'car' ? (d.lettering?.length ? 'van' : 'near') : l === 2 ? 'far' : kind], [8, 48, 128][l], STRIDE, ['iA', 'iB', 'iC', 'iD', 'iE'], m.tris[l]);
        b.mesh.name = `fleet-${m.def.id}-${l}`;
        b.mesh.receiveShadow = true;
        this.batches[i * LODS + l] = b;
      }
      const c = this.batch(this.share(m.geo[1]), this.mats.car, 24, STRIDE, ['iA', 'iB', 'iC', 'iD', 'iE'], m.tris[1]);
      c.mesh.name = `fleet-shadow-${m.def.id}`;
      c.mesh.castShadow = true;
      c.mesh.customDepthMaterial = this.depth;
      // drawn in the shadow pass only
      const g = c.mesh.geometry;
      g.drawRange.count = 0;
      c.mesh.onBeforeShadow = (_r, _o, _c, cam) => {
        // moving traffic stays out of cascades that do not redraw every frame
        const n = this.sun.stale(cam) ? c.still ?? 0 : Math.max(c.n, 1);
        g.instanceCount = n; g.drawRange.count = n ? Infinity : 0;
      };
      c.mesh.onAfterShadow = () => { g.drawRange.count = 0; };
      this.casters.push(c);
    });
    const q = new THREE.InstancedBufferGeometry();
    const qp: number[] = [], qi: number[] = [];
    for (let k = 0; k < 7; k++) { if (k === 1) continue; const o = qp.length / 3; qp.push(-1, k, 0, 1, k, 0, 1, k, 1, -1, k, 1);
      if (k === 0) qi.push(o, o + 2, o + 1, o, o + 3, o + 2); else qi.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    q.setAttribute('position', new THREE.BufferAttribute(new Float32Array(qp), 3));
    q.setIndex(qi);
    this.ground = this.batch(q, this.gmat, 256, GSTRIDE, GNAMES, GROUND_TRIS);
    this.ground.mesh.name = 'fleet-ground';
    this.ground.mesh.renderOrder = -1;
    const bq = new THREE.InstancedBufferGeometry(), bp: number[] = [], bi: number[] = [];
    for (let r = 0; r < BEAM_ROWS; r++) {
      const t = r / (BEAM_ROWS - 1), o = r * 2;
      bp.push(-1, 1, t, 1, 1, t);
      // the pool runs toward -z, so it keeps the winding of the lamp points
      if (r < BEAM_ROWS - 1) bi.push(o, o + 1, o + 3, o, o + 3, o + 2);
    }
    bq.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bp), 3));
    bq.setIndex(bi);
    this.beams = this.batch(bq, this.gmat, 64, GSTRIDE, GNAMES, bi.length / 3);
    this.beams.mesh.name = 'fleet-beams';
    this.beams.mesh.renderOrder = -1.5;
    this.sunB = this.batch(SunShadow.quad(), this.sun.mat, 32, SUN_STRIDE, ['sA', 'sB', 'sC', 'sD'], 2);
    this.sunB.mesh.name = 'fleet-sunshadow';
    this.sunB.mesh.renderOrder = -2;
    this.buildMs = performance.now() - t0;
    await this.precompile();
  }

  private share(src: THREE.InstancedBufferGeometry) {
    // each batch owns its instancing state but shares vertex buffers
    if (!(src as any)._used) { (src as any)._used = true; return src; }
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'aNrm', 'aUv', 'aCol', 'aMeta']) g.setAttribute(k, src.getAttribute(k));
    g.setIndex(src.index);
    return g;
  }

  private batch(g: THREE.InstancedBufferGeometry, mat: THREE.Material, cap: number, stride: number, names: string[], tris: number): Batch {
    const data = new Float32Array(cap * stride);
    const buf = new THREE.InstancedInterleavedBuffer(data, stride, 1).setUsage(THREE.DynamicDrawUsage);
    names.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)));
    g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    this.group.add(mesh);
    return { mesh, data, buf, n: 0, cap, tris };
  }
  private grow(b: Batch, stride: number) {
    const g = b.mesh.geometry as THREE.BufferGeometry;
    const names = Object.keys(g.attributes).filter((k) => (g.attributes[k] as any).isInterleavedBufferAttribute);
    const data = new Float32Array(b.data.length * 2); data.set(b.data);
    const buf = new THREE.InstancedInterleavedBuffer(data, stride, 1).setUsage(THREE.DynamicDrawUsage);
    for (const k of names) g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, (g.attributes[k] as THREE.InterleavedBufferAttribute).offset));
    b.data = data; b.buf = buf; b.cap *= 2;
  }

  private async precompile() {
    const r = this.ctx.renderer as THREE.WebGLRenderer | undefined;
    if (!r?.compile) return;
    // The shared warmer compiles colour and shadow variants without blocking the race start.
    const w = this.ctx.services?.get<any>('perfPrewarm');
    if (w?.stats?.().enabled && !this.ctx.params?.manual && !this.ctx.sandbox) { void w.prewarm(this.group, { timeoutMs: 4000 }).catch(() => {}); return; }
    const list = [...Object.values(this.mats).map((mt) => [...this.batches, this.distant].find((b) => b.mesh.material === mt)!).filter(Boolean), this.ground, this.sunB];
    for (const b of list) { b.mesh.visible = true; b.mesh.geometry.instanceCount = 1; }
    const prev = r.getRenderTarget();
    let rt: THREE.WebGLRenderTarget | null = null;
    const c = this.casters[0];
    try {
      // Compile against an offscreen target when a post pipeline renders the scene into one.
      const post = this.ctx.services?.get<any>('render')?.pipeline?.post;
      if (post) { rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); r.setRenderTarget(rt); }
      r.compile(this.group, this.ctx.camera, this.ctx.scene);
      // Depth programs only compile when drawn, so one tiny offscreen draw warms all three.
      if (c && this.ctx.quality?.shadows !== false) {
        rt ??= new THREE.WebGLRenderTarget(4, 4);
        c.mesh.visible = true; c.mesh.geometry.instanceCount = 1;
        c.data[16] = c.data[17] = c.data[18] = 0.001; c.data[1] = -500;
        r.setRenderTarget(rt);
        // Keep the scene's lights but skip everyone else's geometry.
        const hidden: THREE.Object3D[] = [], shown: THREE.Object3D[] = [];
        for (let o: THREE.Object3D | null = this.group; o; o = o.parent) { if (!o.visible) { shown.push(o); o.visible = true; } }
        this.ctx.scene.traverse((o) => {
          const any = o as any;
          if ((any.isMesh || any.isPoints || any.isLine || any.isSprite) && o.visible && o.parent !== this.group) { hidden.push(o); o.visible = false; }
        });
        const bg = this.ctx.scene.background; this.ctx.scene.background = null;
        try { r.render(this.ctx.scene, this.ctx.camera); } finally { this.ctx.scene.background = bg; for (const o of hidden) o.visible = true; for (const o of shown) o.visible = false; }
      }
    } catch (e) { console.warn('[traffic-fleet] precompile', e); }
    finally {
      r.setRenderTarget(prev);
      rt?.dispose();
      for (const b of [...list, c]) if (b) { b.mesh.visible = false; b.mesh.geometry.instanceCount = 0; b.data.fill(0); }
    }
  }

  setDestinations(list: { route: string; destination: string; operator: string }[]) {
    if (!list.length) return;
    this.destByRoute.clear();
    this.text.reset();
    this.known = list;
    this.learn(list);
    this.cache.clear();
  }
  private known = DEFAULT_DESTS;
  private destByRoute = new Map<string, string>();
  private learn(list: { route: string; destination: string }[]) {
    // Long timetables overflow the atlas; the rest are drawn when a bus first shows them.
    for (const d of list) {
      if (!this.destByRoute.has(d.route)) this.destByRoute.set(d.route, d.destination);
      if (!this.text.full) this.text.dest(d.route, d.destination, true, -10);
    }
    this.flushText();
  }
  private flushText() { if (this.text.dirty) { this.textTex.needsUpdate = true; this.text.dirty = false; } }
  private destFor(v: VehicleView) {
    let route = v.route, dest = v.destination;
    if (!route) { const d = this.known[Math.floor(hash(v.seed, 11) * this.known.length)]; route = d.route; dest = d.destination; }
    const s = this.text.dest(route, dest ?? this.destByRoute.get(route) ?? '', true, this.frame);
    return s < 0 ? 0 : s;
  }

  /** Resolve the stable appearance of a view. */
  appearance(cls: number, seed: number, operator?: string) {
    const L = this.looks[cls] ?? this.looks[0], C = CLASSES[cls] ?? CLASSES[0];
    const um = hash(seed, 1);
    let k = 0; while (k < L.cdf.length - 1 && um >= L.cdf[k]) k++;
    const model = L.idx[k], def = this.models[model].def;
    let livery = pickLivery(RANGES[def.livery ?? L.look.livery], hash(seed, 2));
    const isBus = L.look.livery === 'bus';
    if (isBus) {
      const op = OPS[operator ?? ''] ?? Math.floor(hash(seed, 2) * 4);
      livery = RANGES.bus.start + (op === 0 && hash(seed, 9) < 0.12 ? 4 : op);
    }
    const [p0, pn] = PLATE_RANGES[L.look.plate];
    let bits = Math.floor(hash(seed, 3) * 128) << 16;
    for (const g of L.look.groups) bits |= 1 << (g + 7);
    if (hash(seed, 4) < 0.6) bits |= 1 << (G.rails + 7);
    if (def.alt) bits |= L.look.livery === 'private' && hash(seed, 12) < 0.5 ? 128 | (1 << (G.extra + 7)) : 1 << (G.alt + 7);
    if (def.variants) bits |= 1 << ((hash(seed, 12) < def.variants ? G.extra : G.alt) + 7);
    if (L.look.livery === 'rider' || L.look.livery === 'ebike') bits |= 1 << ((LIVERIES[livery].decal ? G.extra : G.alt) + 7);
    if (L.look.plate !== 'bike' && hash(seed, 5) < (isBus ? 0.85 : 0.22)) bits |= 8;
    if (def.cabin?.kind === 2 && hash(seed, 13) < 0.8) bits |= 1 << (G.fit + 7);
    if (L.look.livery === 'taxi') {
      // bit 16 means hired: it turns the roof sign red
      if (hash(seed, 6) < 0.5) { bits |= 16; if (hash(seed, 7) < 0.7) bits |= 32; if (hash(seed, 7) < 0.25) bits |= 64; }
    } else {
      if (hash(seed, 6) < 0.35) bits |= 16;
      if (hash(seed, 7) < 0.15) bits |= 32;
      if (hash(seed, 7) < 0.08) bits |= 64;
    }
    if ((L.look.livery === 'ambulance' && hash(seed, 8) < 0.6) || (L.look.livery === 'police' && hash(seed, 8) < 0.35)) bits |= 4;
    const fit = (a: number, b: number) => Math.min(1.12, Math.max(0.88, a / b));
    return {
      model, livery, plate: p0 + Math.floor(hash(seed, 10) * pn), bits,
      sx: fit(C.width, def.W), sz: fit(C.length, def.L), sy: def.cargo ? 1 : L.look.fitHeight ? fit(C.height, def.H) : C.kind === 'rider' ? Math.min(1.06, C.height / def.H) : 1,
      rad: Math.hypot(C.length, C.width, C.height) / 2,
    };
  }

  private entry(v: VehicleView): Cached {
    let c = this.cache.get(v.id);
    if (!c || c.seed !== v.seed || c.cls !== v.cls || c.route !== v.route) {
      const a = this.appearance(v.cls, v.seed, v.operator);
      const bus = CLASSES[v.cls]?.kind === 'bus';
      const k = lin(LIVERIES[a.livery].a);
      c = { id: v.id, seed: v.seed, cls: v.cls, route: v.route, frame: 0, gen: -1, dest: bus ? 0 : -1, ...a, slot: 0, cast: 0, beam: 0, lit: -10, rise: null, rx: 0, rz: 0, rh: 0, tone: [k.r, k.g, k.b, this.models[a.model].def.L, this.models[a.model].def.H] };
      this.cache.set(v.id, c);
    }
    c.frame = this.frame;
    if (c.dest >= 0) {
      if (c.gen !== this.text.evictions) { c.dest = this.destFor(v); c.gen = this.text.evictions; }
      this.text.touch(c.dest, this.frame);
    }
    return c;
  }

  private setEnv(life: LifeFrame) {
    const live = !!this.ctx.scene?.environment;
    const n = Math.min(1, Math.max(0, life.night));
    const exposure = live ? Math.max(0.5, srEnv.baseExposure || 1) : 1;
    // Exposed-space targets scaled back into scene units, keeping some physical contrast.
    const gain = live ? 1 / Math.pow(exposure, 0.85) : 0.8;
    const lamps = Math.min(1, Math.max(THREE.MathUtils.smoothstep(n, 0.05, 0.5), (this.ctx.env?.rain ?? 0) > 0.4 ? 0.6 : 0));
    this.u.uEnv.value.set(life.time % 3600, n, gain, lamps);
    const sky = this.u.uSky.value, hor = this.u.uHor.value, g = this.u.uGnd.value;
    const wet = this.ctx.env?.wetness ?? 0;
    if (live) {
      const s = srEnv.skyColor, h = srEnv.horizonColor, l = srEnv.lightColor, I = (srEnv.lightIntensity * Math.max(0, srEnv.lightDir.y)) / Math.PI;
      sky.set(s.r + l.r * I * 0.25, s.g + l.g * I * 0.25, s.b + l.b * I * 0.25, 0);
      hor.set(h.r, h.g, h.b, wet);
      this.u.uSun.value.copy(srEnv.lightDir);
      g.set((s.r + l.r * I * 0.7) * 0.16 + 0.03 * n * n, (s.g + l.g * I * 0.7) * 0.155 + 0.026 * n * n, (s.b + l.b * I * 0.7) * 0.15 + 0.022 * n * n);
      // Street lighting that the sky probe lacks.
      const f = 0.07 * n;
      this.u.flFill.value.set(f, f * 0.85, f * 0.7, (this.ctx.quality?.level ?? 1) >= 2 ? 1 : 0);
    } else {
      const cl = this.ctx.env?.cloud ?? 0.2, k = 1 - n;
      sky.set(0.36 * k + 0.03, 0.48 * k + 0.035 + cl * 0.02, 0.7 * k + 0.05, 1);
      hor.set(0.75 * k + 0.05, 0.85 * k + 0.055, 0.98 * k + 0.07, wet);
      g.set(0.2 * k + 0.03, 0.19 * k + 0.028, 0.18 * k + 0.026);
      this.u.flFill.value.set(0, 0, 0, (this.ctx.quality?.level ?? 1) >= 2 ? 1 : 0);
    }
    const fog = this.ctx.scene?.fog as THREE.FogExp2 | null;
    this.u.uFog.value = fog?.isFogExp2 ? fog.density : 0.0005;
    return lamps;
  }

  draw(views: readonly VehicleView[], count: number, f: FrameInfo, life: LifeFrame) {
    this.frame++;
    const lamps = this.setEnv(life);
    for (let i = 0; i < this.batches.length; i++) this.batches[i].n = 0;
    for (let i = 0; i < this.casters.length; i++) { this.casters[i].n = 0; this.casters[i].still = 0; }
    this.sunB.n = 0;
    const G0 = this.ground, FB = this.distant; G0.n = 0; FB.n = 0;
    const cv = (this.ctx.renderer as THREE.WebGLRenderer | undefined)?.domElement;
    if (cv?.height) this.uPx.value = 2 / Math.min(cv.height, 1080);
    count = Math.min(count, MAX_INSTANCES);

    // Gather frusta of all views.
    const cams = this.ctx.views?.length ? this.ctx.views : null;
    const nv = cams ? Math.min(cams.length, 4) : 1;
    const P = this.planes;
    let zoom = 1;
    for (let k = 0; k < nv; k++) {
      const cam = cams ? cams[k].camera : this.ctx.camera;
      cam.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (let i = 0; i < 6; i++) { const p = this.frustum.planes[i], o = k * 28 + i * 4; P[o] = p.normal.x; P[o + 1] = p.normal.y; P[o + 2] = p.normal.z; P[o + 3] = p.constant; }
      const e = cam.matrixWorld.elements;
      P[k * 28 + 24] = e[12]; P[k * 28 + 25] = e[13]; P[k * 28 + 26] = e[14];
      if (k === 0) zoom = Math.min(2, Math.max(0.5, Math.tan((cam.fov * Math.PI) / 360) / 0.577));
    }
    const scaleK = Math.max(0.3, life.scale) * (life.racing ? 0.67 : 1);
    const distK = Math.sqrt(scaleK) / Math.max(0.6, Math.min(1.3, zoom));
    // below the high tiers the full close-up shading is kept for the nearest few
    const high = this.u.flFill.value.w > 0;
    const heroD = (high ? 20 : 14) * distK, midD = 75 * distK, proxyD = 130 * Math.min(1, distK), farD = 1000;
    const shadows = this.ctx.quality?.shadows !== false && (!this.ctx.scene?.environment || srEnv.lightIntensity > 0.05);
    const shadowD = 36 * Math.min(1.5, distK);
    if (shadows) this.sun.update(this.ctx.scene, this.frame, this.u.uFog.value); else this.sun.fresh = 0;
    let nVis = 0, nSpill = 0;
    const B0 = this.beams, beaming = lamps > 0.05 || B0.n > 0;
    B0.n = 0;
    this.roads = beaming && this.ctx.inCity ? this.ctx.world?.services?.get('roads') : undefined;
    this.refits = 12;
    for (let i = 0; i < count; i++) {
      const v = views[i];
      if (v.fade <= 0.003) continue;
      const c = this.entry(v);
      const r = c.rad, y = v.y + 1;
      let best = Infinity, seen = false;
      for (let k = 0; k < nv; k++) {
        const o = k * 28;
        const dx = v.x - P[o + 24], dy = y - P[o + 25], dz = v.z - P[o + 26];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
        if (!seen) {
          const rr = lamps > 0.05 && d < 10000 ? r + 8 : r + 0.5;
          let inside = true;
          for (let p = o; p < o + 24; p += 4) if (P[p] * v.x + P[p + 1] * y + P[p + 2] * v.z + P[p + 3] < -rr) { inside = false; break; }
          seen = inside;
        }
      }
      best = Math.sqrt(best);
      // normalise by size so buses keep detail further out
      const eff = Math.max(0, best - r * 0.5) / Math.sqrt(Math.max(0.6, Math.min(2.2, r / 2.6)));
      if (!seen && beaming && eff < 140 && (!v.parked || c.beam > 0.01) && this.beamSeen(v, this.models[c.model].def, nv)) { this.spillEff[nSpill] = eff; this.spill[nSpill++] = i; }
      if (!seen && !(shadows && best < shadowD * 0.6)) continue;
      this.vis[nVis] = seen ? i : i + MAX_INSTANCES;
      this.keys[nVis] = eff;
      this.sortIdx[nVis] = (Math.min(eff * 16, 4000000) | 0) * 1024 + nVis;
      nVis++;
    }
    this.sortIdx.fill(Infinity, nVis);
    this.sortIdx.sort();

    const triBudget = 135000 * scaleK - nVis * GROUND_TRIS;
    let tris = 0, heroes = 0, cast = 0, open = 0;
    const maxDraws = MAX_DRAWS - (this.sun.fresh ? 1 : 0) - (beaming ? 1 : 0);
    const ease = f.dt > 0 ? Math.min(1, f.dt / 0.4) : 1;
    const maxHero = high ? Math.round(6 * Math.max(0.5, scaleK)) : Math.max(1, Math.round(2 * scaleK));
    const info = this.info; info.hero = info.mid = info.far = info.shadowTris = 0;
    let remaining = 0;
    for (let s = 0; s < nVis; s++) { const q = this.vis[s]; if (q < MAX_INSTANCES) remaining += FB.tris; }
    const time = life.time;
    const around = this.around, reach = (this.u.flFill.value.w > 0 ? 45 : 30) * Math.min(1.3, distK);
    around.lamps = lamps;
    around.begin(P[24], P[25], P[26], views, count, !!this.ctx.params?.manual, f.dt || 0);
    for (let s = 0; s < nVis; s++) {
      const slot = this.sortIdx[s] % 1024, q = this.vis[slot], eff = this.keys[slot];
      const v = views[q >= MAX_INSTANCES ? q - MAX_INSTANCES : q];
      const c = this.cache.get(v.id)!, m = this.models[c.model];
      const phase = (time * 1.4 + (c.bits >>> 16) / 128) % 1;
      const on = v.indicator !== 0 && v.indicator !== undefined && phase < 0.55;
      // Parked: lamps off and nobody aboard.
      const bits = v.parked ? (c.bits & ~116) | 32768 : c.bits + (on ? (v.indicator === 2 ? 3 : v.indicator > 0 ? 1 : 2) : 0);
      const odo = v.odometer % 20000;
      // vehicles already casting keep their place a little longer, so shadows do not flicker at the limits
      const held = c.cast === this.frame - 1;
      if (shadows && eff < shadowD + (held ? 4 : 0) && cast < (held ? 18 : 14) && v.fade > (held ? 0.3 : 0.5)) {
        const b = this.casters[c.model];
        if (b.n < b.cap) {
          write(b, v, c, bits, odo, 0, 1, 1); cast++; info.shadowTris += b.tris; c.cast = this.frame;
          if (this.sun.fresh) {
            if (v.parked) keepFirst(b);
            else {
              const sb = this.sunB;
              if (sb.n >= sb.cap) this.grow(sb, SUN_STRIDE);
              this.sun.write(sb.data, sb.n++ * SUN_STRIDE, m.def, v.x, v.y, v.z, v.heading, v.pitch || 0, c.sx, c.sy, c.sz, Math.min(1, Math.max(0, (shadowD + 4 - eff) / 8)) * Math.min(1, v.fade));
            }
          }
        }
        if (q >= MAX_INSTANCES) continue;
      } else if (q >= MAX_INSTANCES) continue;
      c.slot = eff < reach ? around.slot(v) : 0;
      if (c.slot) c.slot += 16 * around.flags;
      const floorT = FB.tris;
      remaining -= floorT;
      const spare = triBudget - tris - remaining; // available for this vehicle
      let lod = 2, xf = 0;
      const fade = Math.min(1, v.fade);
      if (this.forceLod >= 0) lod = this.forceLod;
      else if (eff > farD) continue;
      else if (eff < heroD && heroes < maxHero && m.tris[0] <= spare) {
        lod = 0; heroes++;
        xf = Math.max(0, (eff - heroD * 0.85) / (heroD * 0.15));
        if (fade < 1 || m.tris[0] + m.tris[1] > spare) xf = 0;
      } else if (eff < midD && m.tris[1] <= spare) {
        lod = 1;
        xf = Math.max(0, (eff - midD * 0.85) / (midD * 0.15));
        if (fade < 1 || m.tris[1] + m.tris[2] + floorT > spare) xf = 0;
      }
      else if (eff >= proxyD || m.tris[2] > spare) lod = 3;
      else {
        xf = Math.max(0, (eff - proxyD * 0.85) / (proxyD * 0.15));
        if (fade < 1 || m.tris[2] + floorT > spare) xf = 0;
      }
      if (lod < 3 && this.forceLod < 0) {
        // Past the draw cap, spill into the shared distant batch.
        const want = this.batches[c.model * LODS + lod];
        if (!want.n && open >= maxDraws) { lod = 3; xf = 0; }
        else {
          if (!want.n) open++;
          if (xf > 0.02 && lod < 2 && !this.batches[c.model * LODS + lod + 1].n) { if (open >= maxDraws) xf = 0; else open++; }
        }
      }
      const b = lod < 3 ? this.batches[c.model * LODS + lod] : FB;
      if (b.n >= b.cap) this.grow(b, STRIDE);
      if (xf > 0.02 && xf < 0.98) {
        // complementary dither between the two levels
        const b2 = lod < 2 ? this.batches[c.model * LODS + lod + 1] : FB;
        if (b2.n >= b2.cap) this.grow(b2, STRIDE);
        write(b, v, c, bits, odo, xf, 1, lod);
        write(b2, v, c, bits, odo, 0, xf, lod + 1);
        tris += b2.tris;
      } else if (xf >= 0.98) {
        lod++;
        const b2 = lod < 3 ? this.batches[c.model * LODS + lod] : FB;
        if (b2.n >= b2.cap) this.grow(b2, STRIDE);
        write(b2, v, c, bits, odo, 0, fade, lod);
        tris += b2.tris - b.tris;
      } else write(b, v, c, bits, odo, 0, fade, lod);
      tris += b.tris;
      if (lod === 0) info.hero++; else if (lod === 1) info.mid++; else info.far++;

      this.lay(v, c, m, bits, eff, fade, lamps, ease);
    }
    for (let k = 0; k < nSpill; k++) {
      const v = views[this.spill[k]], c = this.cache.get(v.id)!;
      this.lay(v, c, this.models[c.model], c.bits, this.spillEff[k], Math.min(1, v.fade), lamps, ease);
    }
    around.end();
    this.flushText();
    info.draws = 0; info.shadowDraws = 0; info.tris = tris; info.visible = info.hero + info.mid + info.far;
    for (let i = 0; i < this.batches.length; i++) if (upload(this.batches[i], STRIDE)) info.draws++;
    for (let i = 0; i < this.casters.length; i++) if (upload(this.casters[i], STRIDE)) info.shadowDraws++;
    if (upload(FB, STRIDE)) info.draws++;
    if (upload(this.sunB, SUN_STRIDE)) { info.draws++; info.tris += this.sunB.n * 2; }
    if (upload(G0, GSTRIDE)) { info.draws++; info.tris += G0.n * GROUND_TRIS; }
    if (upload(B0, GSTRIDE)) { info.draws++; info.tris += B0.n * B0.tris; }
    if (this.cache.size > 1500 || ((this.frame & 255) === 0 && this.cache.size > 700)) for (const [k, c] of this.cache) if (this.frame - c.frame > 300) this.cache.delete(k);
  }

  /** Whether the road lit ahead of a vehicle outside the view reaches into it. */
  private beamSeen(v: VehicleView, def: ModelData, nv: number) {
    const P = this.planes, reach = def.L / 2 + (def.twoWheeler ? 14 : def.L > 8 ? 26 : 22);
    const x = v.x - Math.sin(v.heading) * reach * 0.5, z = v.z - Math.cos(v.heading) * reach * 0.5, rr = reach * 0.5 + 8;
    for (let k = 0; k < nv; k++) {
      let inside = true;
      for (let p = k * 28; p < k * 28 + 24; p += 4) if (P[p] * x + P[p + 1] * v.y + P[p + 2] * z + P[p + 3] < -rr) { inside = false; break; }
      if (inside) return true;
    }
    return false;
  }

  /** Contact shadow, light on the road and distant lamp points of one vehicle. */
  private lay(v: VehicleView, c: Cached, m: Baked, bits: number, eff: number, fade: number, lamps: number, ease: number) {
    const pts = lamps > 0.05 && !v.parked ? lamps * fade : 0;
    const G0 = this.ground;
    // beams ease in and out; one that comes back into view after a while starts at full strength
    const near = v.parked ? 0 : lamps * Math.max(0, Math.min(1, (130 - eff) / 50));
    if (c.lit < this.frame - 1) c.beam = near;
    else c.beam += Math.max(-ease, Math.min(ease, near - c.beam));
    c.lit = this.frame;
    const beam = c.beam;
    if (eff < 360 || pts > 0.01) {
      if (G0.n >= G0.cap) this.grow(G0, GSTRIDE);
      const o = G0.n++ * GSTRIDE, d = G0.data, two = !!m.def.twoWheeler;
      const gf = fade * Math.max(0, Math.min(1, (360 - eff) / 80));
      const la = m.def.lampAt?.[c.bits & 128 ? 1 : 0], ly = m.def.lampY;
      d[o + 12] = (la ? la[0][1] : ly ? ly[0] : 0.75) * c.sy; d[o + 13] = (la ? la[1][1] : ly ? ly[1] : 0.95) * c.sy;
      d[o + 14] = pts; d[o + 15] = (bits & 3) + 4 * ((c.bits >>> 16) & 63);
      const hx = two ? 0 : m.def.W * 0.4 * c.sx, hz = (m.def.L * c.sz) / 2 - 0.1;
      d[o + 16] = la ? la[0][0] * c.sx : hx; d[o + 17] = la ? la[0][2] * c.sz : -hz;
      d[o + 18] = la ? la[1][0] * c.sx : hx; d[o + 19] = la ? la[1][2] * c.sz : hz;
      d[o] = v.x; d[o + 1] = v.y; d[o + 2] = v.z; d[o + 3] = v.heading;
      d[o + 4] = (m.def.L * c.sz) / 2; d[o + 5] = two ? 0.25 : (m.def.W * c.sx) / 2; d[o + 6] = v.pitch; d[o + 7] = gf;
      d[o + 8] = two ? 1 : m.def.L > 8 ? 2 : 0; d[o + 9] = v.brake; d[o + 10] = beam; d[o + 11] = v.parked ? 0 : lamps * Math.max(0, Math.min(1, (70 - eff) / 30));
      if (beam > 0.01) {
        const B0 = this.beams;
        if (B0.n >= B0.cap) this.grow(B0, GSTRIDE);
        const b = B0.n++ * GSTRIDE, e = B0.data;
        for (let i = 0; i < 12; i++) e[b + i] = d[o + i];
        const rise = this.fit(v, c, d[o + 4], two ? 14 : m.def.L > 8 ? 26 : 22);
        for (let i = 0; i < BEAM_ROWS; i++) e[b + 12 + i] = rise ? rise[i] : 0;
      }
    }
  }

  /** How far the road ahead lies above the plane the vehicle stands on, so its beam follows the slope. */
  private fit(v: VehicleView, c: Cached, half: number, len: number) {
    const R = this.roads;
    if (!R?.deckHeight) return null;
    const moved = (v.x - c.rx) ** 2 + (v.z - c.rz) ** 2;
    if (c.rise && moved < 400 && ((moved < 0.5 && Math.abs(v.heading - c.rh) < 0.03) || this.refits-- <= 0)) return c.rise;
    const rise = (c.rise ??= new Float32Array(BEAM_ROWS));
    c.rx = v.x; c.rz = v.z; c.rh = v.heading;
    const under = R.deckHeight(v.x, v.z, v.y);
    if (under === null || Math.abs(under - v.y) > 0.4) return rise.fill(0);
    const s = Math.sin(v.heading), k = Math.cos(v.heading), sp = Math.sin(v.pitch || 0), cp = Math.cos(v.pitch || 0);
    const step = len / (BEAM_ROWS - 1), most = 0.1 + step * 0.1;
    let off = under - v.y, trend = 0;
    for (let i = 0; i < BEAM_ROWS; i++) {
      const a = half - 0.3 + i * step, plane = v.y + a * sp, guess = off + trend;
      const h = R.deckHeight(v.x - s * a * cp, v.z - k * a * cp, plane + guess);
      const next = h === null ? NaN : h - plane;
      // jumps to another deck or down an embankment are not followed
      if (Math.abs(next - guess) <= (i > 0 ? most : 0.3)) { trend = i > 0 ? (next - off) * 0.7 : 0; off = next; }
      else { trend *= 0.5; off += trend; }
      rise[i] = off;
    }
    return rise;
  }

  stats(): Record<string, number> {
    const MB = 1048576;
    let inst = this.ground.data.byteLength + this.beams.data.byteLength + this.distant.data.byteLength;
    for (const b of this.batches) inst += b.data.byteLength;
    return {
      ...this.info, programs: 3 + this.bodyPrograms, buildMs: Math.round(this.buildMs),
      textureMB: +((this.bytes.tex + this.around.bytes + FACADE_BYTES) / MB).toFixed(2), gpuMB: +((this.bytes.tex + this.around.bytes + FACADE_BYTES + this.bytes.geo + inst) / MB).toFixed(2),
    };
  }

  dispose() {
    this.group.removeFromParent();
    for (const b of [...this.batches, ...this.casters, this.ground, this.beams, this.distant, this.sunB]) b?.mesh.geometry.dispose();
    for (const mt of Object.values(this.mats)) mt.dispose(); this.depth?.dispose(); this.gmat?.dispose();
    for (const t of this.tex) t.dispose();
    this.around.dispose(); this.sun.dispose(); this.u.uFacade.value?.dispose();
    this.cache.clear();
  }
}


function write(b: Batch, v: VehicleView, c: Cached, bits: number, odo: number, lo: number, hi: number, lod: number) {
  const d = b.data, o = b.n++ * STRIDE;
  d[o] = v.x; d[o + 1] = v.y; d[o + 2] = v.z; d[o + 3] = v.heading;
  d[o + 4] = v.pitch || 0; d[o + 5] = v.roll || 0; d[o + 6] = v.dive || 0; d[o + 7] = v.steer || 0;
  d[o + 8] = odo || 0; d[o + 9] = v.brake || 0; d[o + 10] = lo; d[o + 11] = hi;
  d[o + 12] = c.livery; d[o + 13] = bits; d[o + 14] = c.plate + 64 * (c.dest + 1); d[o + 15] = v.doors || 0;
  d[o + 16] = c.sx; d[o + 17] = c.sy; d[o + 18] = c.sz; d[o + 19] = c.model + 32 * lod + 128 * c.slot;
}

/** Moves the newest caster ahead of the moving ones. */
function keepFirst(b: Batch) {
  const d = b.data, a = (b.still ?? 0) * STRIDE, z = (b.n - 1) * STRIDE;
  if (a !== z) for (let i = 0; i < STRIDE; i++) { const t = d[a + i]; d[a + i] = d[z + i]; d[z + i] = t; }
  b.still = (b.still ?? 0) + 1;
}

function upload(b: Batch, stride: number) {
  const on = b.n > 0;
  b.mesh.visible = on;
  b.mesh.geometry.instanceCount = b.n;
  if (on) { b.buf.clearUpdateRanges(); b.buf.addUpdateRange(0, b.n * stride); b.buf.needsUpdate = true; }
  return on;
}
