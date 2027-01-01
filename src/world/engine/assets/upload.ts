import * as THREE from 'three';

interface Upload { run: () => void; bytes: number; done: () => void }

/**
 * Spreads GPU uploads over tasks. Runs inline while the current slice has budget, so small
 * batches cost nothing extra, then yields through a MessageChannel (no timers).
 */
export class UploadQueue {
  private q: Upload[] = [];
  private ch: MessageChannel | null = null;
  private waiting = false;
  private spent = 0;
  private used = 0;
  private rt?: THREE.WebGLRenderTarget;
  private scene?: THREE.Scene;
  private cam = new THREE.OrthographicCamera();
  private proxy?: THREE.Mesh;
  private empty?: THREE.BufferGeometry;
  budgetMs = 4;
  budgetBytes = 16 * 1048576;
  enabled = true;
  readonly stats = { uploads: 0, slices: 0, maxSliceMs: 0, bytes: 0 };

  get pending() { return this.q.length; }

  push(run: () => void, bytes = 0): Promise<void> {
    if (!this.enabled) { this.exec(run, bytes); return Promise.resolve(); }
    if (!this.q.length && this.room()) { this.slice(run, bytes); return Promise.resolve(); }
    return new Promise<void>((done) => this.q.push({ run, bytes, done }));
  }
  private room() { return this.spent < this.budgetMs && this.used < this.budgetBytes; }
  private slice(run: () => void, bytes: number) {
    if (!this.waiting) {
      this.waiting = true; this.stats.slices++;
      if (typeof MessageChannel !== 'undefined' && typeof document !== 'undefined') {
        if (!this.ch) { this.ch = new MessageChannel(); this.ch.port1.onmessage = () => this.next(); }
        this.ch.port2.postMessage(0);
      } else queueMicrotask(() => this.next());
    }
    const t0 = performance.now();
    this.exec(run, bytes);
    this.spent += performance.now() - t0; this.used += bytes;
    if (this.spent > this.stats.maxSliceMs) this.stats.maxSliceMs = this.spent;
  }
  private next() {
    this.waiting = false; this.spent = 0; this.used = 0;
    while (this.q.length && this.room()) { const u = this.q.shift()!; this.slice(u.run, u.bytes); u.done(); }
  }
  private exec(run: () => void, bytes: number) {
    try { run(); this.stats.uploads++; this.stats.bytes += bytes; } catch (err) { console.warn('[assets] upload failed', err); }
  }
  flush() { for (const u of this.q.splice(0)) { this.exec(u.run, u.bytes); u.done(); } }

  texture(r: THREE.WebGLRenderer, t: THREE.Texture, bytes: number) { return this.push(() => r.initTexture(t), bytes); }

  /** three has no public buffer upload call: culling pass of a hidden-material mesh uploads the buffers and draws nothing. */
  geometry(r: THREE.WebGLRenderer, g: THREE.BufferGeometry, bytes: number) {
    return this.push(() => this.uploadGeometry(r, g), bytes);
  }
  private uploadGeometry(r: THREE.WebGLRenderer, g: THREE.BufferGeometry) {
    if (!g.attributes.position || (g as any).wireframe || (this.scene && r.getContext().isContextLost())) return;
    if (!this.proxy) {
      this.rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
      this.scene = new THREE.Scene();
      this.scene.matrixWorldAutoUpdate = false;
      this.empty = new THREE.BufferGeometry();
      this.proxy = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false }));
      this.proxy.frustumCulled = false;
      this.scene.add(this.proxy);
      this.cam.matrixWorldAutoUpdate = false;
    }
    const prev = r.getRenderTarget(), auto = r.autoClear, xr = r.xr.enabled, sh = r.shadowMap.enabled;
    this.proxy.geometry = g; r.autoClear = false; r.xr.enabled = false; r.shadowMap.enabled = false;
    try { r.setRenderTarget(this.rt!); r.render(this.scene!, this.cam); }
    finally { this.proxy.geometry = this.empty!; r.setRenderTarget(prev); r.autoClear = auto; r.xr.enabled = xr; r.shadowMap.enabled = sh; }
  }
  dispose() {
    this.flush();
    this.ch?.port1.close(); this.ch = null; this.waiting = false; this.spent = this.used = 0;
    this.rt?.dispose(); (this.proxy?.material as THREE.Material | undefined)?.dispose();
    this.rt = this.proxy = this.scene = undefined;
  }
}

export function collectObject(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  root.traverse((o: any) => {
    if (o.geometry?.isBufferGeometry) geometries.add(o.geometry);
    for (const m of [o.material].flat()) if (m?.isMaterial) {
      materials.add(m);
      for (const k in m) if (m[k]?.isTexture) textures.add(m[k]);
    }
  });
  return { geometries, materials, textures };
}

export function geometryBytes(g: THREE.BufferGeometry, seen = new Set<object>()): number {
  let n = 0;
  const add = (a: any) => {
    const arr = a?.array ?? a?.data?.array;
    const buf = a?.data ?? a;
    if (arr && !seen.has(buf)) { seen.add(buf); n += arr.byteLength ?? 0; }
  };
  for (const k in g.attributes) add(g.attributes[k]);
  for (const k in g.morphAttributes) for (const a of (g.morphAttributes as any)[k]) add(a);
  add(g.index);
  return n;
}

export function textureBytes(t: THREE.Texture): number {
  const any = t as any;
  if (any.isCompressedCubeTexture) return (t.image as any[]).reduce((s, f) => s + f.mipmaps.reduce((x: number, m: any) => x + m.data.byteLength, 0), 0);
  const mips = t.mipmaps as any[] | undefined;
  if (mips?.length && mips[0]?.data) return mips.reduce((s, m) => s + (m.data?.byteLength ?? 0), 0) * (t.generateMipmaps ? 4 / 3 : 1);
  const img: any = Array.isArray(t.image) ? t.image[0] : t.image;
  if (!img) return 0;
  const base = img.data?.byteLength ?? (img.width ?? 0) * (img.height ?? 0) * 4;
  return Math.round(base * (Array.isArray(t.image) ? t.image.length : 1) * (t.generateMipmaps ? 4 / 3 : 1));
}
