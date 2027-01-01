import * as THREE from 'three';

interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry; material: THREE.Material; group: unknown }
interface Props { currentProgram?: unknown; __version?: number; lightsStateVersion?: number }
type Draw = (c: THREE.Camera, s: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D, grp: any) => void;
type ShadowDraw = (this: unknown, lights: THREE.Light[], scene: THREE.Object3D, camera: THREE.Camera, ...rest: unknown[]) => void;

/** Hands three's compiler a flat list of objects, each with the one material it is about to draw. */
class Batch extends THREE.Object3D {
  items: Item[] = [];
  override traverseVisible() { /* lights come from the stand-in scene */ }
  override traverse(cb: (o: THREE.Object3D) => void) {
    for (const it of this.items) {
      const o = it.object as THREE.Mesh, prev = o.material;
      o.material = it.material;
      try { cb(o); } finally { o.material = prev; }
    }
  }
}

/**
 * three links each new program just before its first draw and then waits for it, so a frame with many new
 * materials compiles them one after another. This starts all of a pass's new programs together before the
 * first draw, which lets the driver compile them in parallel. The same programs are built either way.
 */
export class CompileBatch {
  batches = 0;
  programs = 0;
  /** Most materials compiled ahead in one pass. */
  limit = Infinity;
  private on = true;
  private depth = 0;
  private probing = false;
  private passed = false;
  private batch = new Batch();
  private lights: THREE.Object3D[] = [];
  private stand = new THREE.Scene();
  private seen = new Set<THREE.Material>();
  private restore: () => void;

  static supported(r: THREE.WebGLRenderer | undefined): r is THREE.WebGLRenderer {
    return !!(r as any)?.isWebGLRenderer && !!(r as any).renderLists && !!r!.shadowMap && r!.extensions.has('KHR_parallel_shader_compile');
  }

  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene) {
    this.stand.traverseVisible = (cb) => { for (const l of this.lights) cb(l); };
    const render = r.render, draw = r.renderBufferDirect as Draw, sm = r.shadowMap as unknown as { render: ShadowDraw }, shadow = sm.render;
    const self = this;
    const myRender: typeof render = (s, c) => {
      self.depth++;
      try { render.call(r, s, c); } finally { self.depth--; }
    };
    const myDraw: Draw = (c, s, g, m, o, grp) => {
      if (self.probing) { self.passed = true; return; }
      draw.call(r, c, s, g, m, o, grp);
    };
    // three calls this once per pass, after building the render list and before drawing it.
    const myShadow: ShadowDraw = function (lights, s, c, ...rest) {
      if (self.on && self.depth === 1 && s === scene) {
        try { self.issue(c); } catch (err) { self.on = false; console.warn('[stream] batched compiling disabled', err); }
      }
      shadow.call(this, lights, s, c, ...rest);
    };
    r.render = myRender; r.renderBufferDirect = myDraw as typeof r.renderBufferDirect; sm.render = myShadow;
    this.restore = () => {
      if (r.render === myRender) r.render = render;
      if ((r.renderBufferDirect as Draw) === myDraw) r.renderBufferDirect = draw as typeof r.renderBufferDirect;
      if (sm.render === myShadow) sm.render = shadow;
    };
  }

  private props(m: THREE.Material) { return this.r.properties.get(m) as Props; }

  private collect(list: Item[], cam: THREE.Camera) {
    for (let i = 0; i < list.length; i++) {
      const it = list[i], m = it.material as THREE.Material & { isNodeMaterial?: boolean };
      const p = this.props(m);
      if (p.currentProgram !== undefined) {
        // Two-pass transparency bumps the version on every draw.
        if (p.__version === m.version || (m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass)) continue;
      }
      if (this.seen.has(m)) continue;
      this.seen.add(m);
      if (m.isNodeMaterial || !it.geometry) continue;
      // Passes such as reflections filter draws in their own wrapper; ask it without drawing.
      this.probing = true; this.passed = false;
      try { (this.r.renderBufferDirect as Draw).call(this.r, cam, this.scene, it.geometry, m, it.object, it.group); } finally { this.probing = false; }
      if (this.passed) this.batch.items.push(it);
    }
  }

  private issue(cam: THREE.Camera) {
    const r = this.r, s = this.scene;
    if (s.overrideMaterial || r.localClippingEnabled || r.clippingPlanes.length || (cam as THREE.ArrayCamera).isArrayCamera) return;
    const list = r.renderLists.get(s, 0) as unknown as { opaque: Item[]; transparent: Item[] };
    const items = this.batch.items;
    try {
      this.collect(list.opaque, cam); this.collect(list.transparent, cam);
      if (items.length > this.limit) items.length = this.limit;
      if (items.length < 2) return;
      this.compile(cam);
    } finally {
      if (this.seen.size) {
        items.length = 0; this.lights.length = 0; this.seen.clear();
        this.stand.environment = null; this.stand.fog = null;
      }
    }
  }

  private compile(cam: THREE.Camera) {
    const r = this.r, s = this.scene;
    s.traverseVisible((o) => { if ((o as THREE.Light).isLight) this.lights.push(o); });
    this.stand.environment = s.environment; this.stand.fog = s.fog;
    const before = r.info.programs?.length ?? 0;
    try { r.compile(this.batch, cam, this.stand); } finally {
      // Make the real draw bind these materials to the pass's own light state.
      for (const it of this.batch.items) { const p = this.props(it.material); if (p.currentProgram) p.lightsStateVersion = -1; }
    }
    this.batches++; this.programs += (r.info.programs?.length ?? 0) - before;
  }

  dispose() { this.on = false; this.restore(); }
}
