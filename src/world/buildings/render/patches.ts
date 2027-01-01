// Streams close-tier patches around the camera, so only nearby buildings hold close geometry.
import type { Mod } from '../core/build';
import type { PatchData } from '../core/patch';
import type { Vec2 } from '../core/types';
import type { CloseHandle } from './close';
import type { TileMesh } from './material';

export interface PatchJob { ids: string[]; mods: Record<string, Mod>; spans: Int32Array; ox: number; oz: number; detail: number; level: number }
interface Patch { host: Host; job: PatchJob; box: [number, number, number, number]; state: 0 | 1 | 2; h: CloseHandle | null }
interface Host { mesh: TileMesh; list: Patch[]; dead: boolean }
export interface PatchSource { id: string; poly: Vec2[]; c: Vec2; mod?: Mod; /** index into the tile's spans */ k: number; alone?: boolean }

/** Side of the grid that groups buildings into patches, and the most buildings in one. */
const CELL = 80, MAX = 14;

export class PatchStream {
  private hosts = new Set<Host>();
  private queue: Patch[] = [];
  private busy = 0;
  private x = 1e9; private z = 1e9; private dirty = true;

  constructor(private build: (j: PatchJob) => Promise<PatchData | null>, private reach: () => number, private cap: () => number, private changed: () => void) {}

  get pending() { return this.busy + this.queue.length; }

  add(mesh: TileMesh, src: PatchSource[], spans: Int32Array, ox: number, oz: number, detail: number, level: number) {
    const host: Host = { mesh, list: [], dead: false }, cells = new Map<string, PatchSource[]>();
    for (const s of src) {
      if (!spans[s.k * 3 + 1]) continue;
      const key = s.alone ? s.id : `${Math.floor(s.c[0] / CELL)}_${Math.floor(s.c[1] / CELL)}`;
      const l = cells.get(key); if (l) l.push(s); else cells.set(key, [s]);
    }
    for (const l of cells.values()) for (let i = 0; i < l.length; i += MAX) {
      const part = l.slice(i, i + MAX), sp = new Int32Array(part.length * 3), mods: Record<string, Mod> = {};
      const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
      part.forEach((s, j) => {
        sp.set(spans.subarray(s.k * 3, s.k * 3 + 3), j * 3); if (s.mod) mods[s.id] = s.mod;
        for (const [x, z] of s.poly) { if (x < box[0]) box[0] = x; if (z < box[1]) box[1] = z; if (x > box[2]) box[2] = x; if (z > box[3]) box[3] = z; }
      });
      host.list.push({ host, job: { ids: part.map((s) => s.id), mods, spans: sp, ox, oz, detail, level }, box, state: 0, h: null });
    }
    this.hosts.add(host); this.dirty = true;
    return host;
  }

  drop(host: Host) {
    host.dead = true; this.hosts.delete(host);
    for (const p of host.list) { p.h?.dispose(); p.h = null; }
    this.queue = this.queue.filter((p) => p.host !== host);
  }

  private dist(p: Patch) { const b = p.box; return Math.hypot(Math.max(b[0] - this.x, 0, this.x - b[2]), Math.max(b[1] - this.z, 0, this.z - b[3])); }

  update(x: number, z: number) {
    if (!this.dirty && Math.abs(x - this.x) + Math.abs(z - this.z) < 8) return;
    this.x = x; this.z = z; this.dirty = false;
    const r = this.reach(), q: [number, Patch][] = [];
    for (const h of this.hosts) for (const p of h.list) {
      const d = this.dist(p);
      if (p.state === 0 && d < r + 30) q.push([d, p]);
      else if (p.state === 2 && d > r + 80) { p.h?.dispose(); p.h = null; p.state = 0; }
    }
    this.queue = q.sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    this.pump();
  }

  pump() {
    while (this.busy < this.cap() && this.queue.length) {
      const p = this.queue.shift()!;
      if (p.state !== 0 || p.host.dead) continue;
      p.state = 1; this.busy++;
      void this.build(p.job).catch(() => null).then((d) => {
        this.busy--;
        if (!p.host.dead) { p.state = 2; if (d) p.h = p.host.mesh.addPatch(d); }
        this.pump();
      });
    }
    this.changed();
  }
}
