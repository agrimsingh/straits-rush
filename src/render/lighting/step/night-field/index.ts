import { Vector3 } from 'three';
import type { DataTexture, Vector3Like } from 'three';
import type { Entry, LightStore } from '../../city/grid';
import type { ResolvedLight } from '../../city/presets';
import { setSlot } from '../../shared';
import type { RenderContext } from '../../shared';
import { fieldGrade, fieldInput } from './api';
import type { FieldRoute } from './api';
import { LOOK, TEXEL, TILE, TILE_M } from './bake';
import type { RouteField } from './bake';
import { FieldBaker } from './baker';
import { FIELD_KARTS, FIELD_SLOT } from './glsl';
import { overlayTile } from './pack';
import { KART_BOX } from './trim';

const N = 512, SPAN = N / TILE, EXTENT = N * TEXEL, ROW = N * 2;
/** Tiles around the camera that must be in before the field shows. */
const CORE = 5;
const forced = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fieldworker') === '1';

interface GameLike { race?: RaceLike | null; env?: { timeOfDay: number }; track?<T>(p: Promise<T>): Promise<T> }
interface RaceLike { focus?: number; sim: { karts: readonly { groundY?: number }[] }; pose(i: number): { pos: Vector3Like; heading: number } }

export const fieldTune = { gain: 1, ambient: 0.4, streetAmbient: 0.6, dim: 0.3, streetDim: 0.85, duskAmbient: 0.85, leaf: 0.4, highlight: 3 };

/** Keeps a window of baked tiles around the camera in the lower half of the city pool atlas. */
export class NightField {
  baker: FieldBaker | null = null;
  get field(): RouteField | null { return this.baker?.field ?? null; }
  private route: FieldRoute | null = null;
  private inV = -1; private storeV = -1; private since = 1e9; private sig = '';
  private wi = NaN; private wj = NaN; private stale = true;
  private ti = NaN; private tj = NaN; private seen = -1; private pending = false; private whole = false; private ready = false; private coverDirty = false;
  private shown = new Map<number, Uint16Array | null>();
  private cam = new Vector3(); private fwd = new Vector3();
  private order: { i: number; d: number }[] = [];
  private overV = 0; private over = new WeakMap<Uint16Array, Uint16Array>();
  on = false;
  /** Longest main-thread time spent in one update, and in one sync. */
  readonly cost = { update: 0, sync: 0, moves: 0 };

  constructor(private px: Uint16Array, private tex: DataTexture, private send?: (x: number, y: number, w: number, h: number) => void) {
    if (typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__nightField = { sys: this, LOOK, tune: fieldTune, grade: fieldGrade, rebake: () => { this.sig = ''; this.inV = -1; } };
  }

  /** Returns true when the set of covered lights changed. */
  sync(dt: number, store: LightStore, capture: boolean): boolean {
    const t0 = performance.now();
    const r = this.resync(dt, store, capture) || this.coverDirty;
    this.coverDirty = false;
    this.cost.sync = Math.max(this.cost.sync, performance.now() - t0);
    return r;
  }

  private resync(dt: number, store: LightStore, capture: boolean): boolean {
    this.since += dt;
    let changed = false;
    if (fieldInput.route !== this.route) {
      this.route = fieldInput.route;
      this.baker?.dispose();
      const threaded = !capture || forced;
      this.baker = this.route ? new FieldBaker(this.route, threaded) : null;
      this.ready = !!this.baker && !this.baker.threaded;
      this.shown.clear(); this.wi = this.wj = this.ti = this.tj = NaN; this.pending = false;
      this.sig = ''; this.inV = -1; this.stale = true;
      changed = true;
    }
    const f = this.field;
    if (!f) return changed;
    const input = this.inV !== fieldInput.version;
    if (!input && (this.storeV === store.version || (!capture && this.since < 1.5))) return changed;
    this.inV = fieldInput.version; this.storeV = store.version; this.since = 0;
    const live: ResolvedLight[] = [];
    let h = 0;
    for (const e of store.all()) if (f.owns(e.light)) { live.push(e.light); h = (h * 31 + Math.round(e.light.x * 4) + Math.round(e.light.z * 4) * 7 + Math.round(e.light.intensity)) % 1e9; }
    const sig = `${live.length}:${h}`;
    if (!input && sig === this.sig) return changed;
    this.sig = sig;
    this.baker!.setLights(live, [...fieldInput.extra].flat());
    this.stale = true;
    // Ownership depends on the route alone, so new lights need no second cover pass.
    return changed || capture;
  }

  /** Whether a route came or went since the last sync. */
  get moved() { return fieldInput.route !== this.route; }

  /** Start baking around the start while the rest of the race loads. */
  prewarm(ctx: RenderContext, store: LightStore) {
    const game = (ctx as RenderContext & { game?: GameLike }).game, race = game?.race;
    if ((ctx.env.capture && !forced) || !fieldInput.route || !race?.sim?.karts.length) return;
    const hour = game?.env?.timeOfDay ?? 0;
    if (hour > 7 && hour < (fieldInput.route.circuit ? 18 : 18.8)) return;
    if (this.resync(0, store, ctx.env.capture)) this.coverDirty = true;
    const b = this.baker;
    if (!b?.threaded) return;
    const p = race.pose(race.focus ?? 0).pos;
    const ci = Math.floor(p.x / TILE_M), cj = Math.floor(p.z / TILE_M);
    const list: [number, number, number][] = [];
    for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) if (!b.fresh(ci + i, cj + j)) list.push([ci + i, cj + j, Math.hypot(i, j)]);
    list.sort((u, v) => u[2] - v[2]);
    b.want(list.map(([i, j]) => [i, j]));
    this.stale = true; this.since = 1e9;
  }

  covers(e: Entry) { return this.ready && !!this.field && this.field.owns(e.light); }
  owns(l: ResolvedLight) { return this.ready && !!this.field && this.field.owns(l); }

  private blit(wi: number, wj: number, moved: boolean) {
    const px = this.px, half2 = TILE * TILE * 4, b = this.baker!;
    let any = false, j0 = SPAN, j1 = -1;
    for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) {
      let p = b.get(wi + i, wj + j) ?? null;
      const slot = j * SPAN + i;
      if (p && fieldInput.overlay) {
        let q = this.over.get(p);
        if (!q) this.over.set(p, (q = overlayTile(p, wi + i, wj + j, fieldInput.overlay)));
        p = q;
      }
      if (!moved && this.shown.get(slot) === p) continue;
      this.shown.set(slot, p); any = true;
      if (j < j0) j0 = j;
      j1 = j;
      for (let r = 0; r < TILE; r++) {
        const o = ((N + j * TILE + r) * ROW + i * TILE) * 4;
        if (p) { px.set(p.subarray(r * TILE * 4, (r + 1) * TILE * 4), o); px.set(p.subarray(half2 + r * TILE * 4, half2 + (r + 1) * TILE * 4), o + N * 4); }
        else { px.fill(0, o, o + TILE * 4); px.fill(0, o + N * 4, o + N * 4 + TILE * 4); }
      }
    }
    if (!any) return;
    this.cost.moves++;
    if (this.send) this.send(0, N + j0 * TILE, ROW, (j1 - j0 + 1) * TILE); else this.tex.needsUpdate = true;
  }

  private stream(ctx: RenderContext, wi: number, wj: number, jump: boolean, move: boolean) {
    const b = this.baker!, env = ctx.env;
    b.hurry = jump;
    if (!b.threaded) {
      if (!this.ready) { this.ready = true; this.coverDirty = true; this.stale = true; }
      if (!move && !this.stale) return;
      const all = env.capture || jump, t0 = performance.now();
      for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) {
        if (b.fresh(wi + i, wj + j)) continue;
        if (!all && performance.now() - t0 > 3) return;
        b.bakeNow(wi + i, wj + j);
      }
      this.blit(wi, wj, wi !== this.wi || wj !== this.wj || this.stale);
      this.wi = wi; this.wj = wj; this.stale = false;
      return;
    }
    const ci = Math.floor(this.cam.x / TILE_M), cj = Math.floor(this.cam.z / TILE_M);
    const retarget = Number.isNaN(this.ti) || Math.max(Math.abs(wi - this.ti), Math.abs(wj - this.tj)) >= 2;
    if (retarget || this.stale) {
      if (retarget) { this.ti = wi; this.tj = wj; }
      this.stale = false; this.pending = true; this.seen = -1;
      const list: [number, number, number][] = [];
      // Two rings beyond the window are baked ahead, so the next move finds them ready.
      for (let j = -2; j < SPAN + 2; j++) for (let i = -2; i < SPAN + 2; i++) {
        const x = this.ti + i, z = this.tj + j;
        if (b.fresh(x, z)) continue;
        const ring = i < 0 || j < 0 || i >= SPAN || j >= SPAN ? 100 : 0;
        list.push([x, z, ring + Math.hypot(x - ci, z - cj)]);
      }
      list.sort((p, q) => p[2] - q[2]);
      b.want(list.map(([x, z]) => [x, z]));
      if (jump && list.length) {
        const core = list.filter(([x, z]) => Math.max(Math.abs(x - ci), Math.abs(z - cj)) <= CORE + 2).map(([x, z]): [number, number] => [x, z]);
        (ctx as RenderContext & { game?: GameLike }).game?.track?.(b.after(core, 4000));
      }
    }
    if (!this.pending || this.seen === b.arrived) return;
    this.seen = b.arrived;
    const moving = this.ti !== this.wi || this.tj !== this.wj;
    let done = true, core = true;
    for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) {
      const x = this.ti + i, z = this.tj + j;
      if (b.fresh(x, z)) continue;
      done = false;
      // While driving, a stale tile is good enough to show; only missing ones hold the window back.
      if (b.get(x, z) === undefined && Math.max(Math.abs(x - ci), Math.abs(z - cj)) <= CORE) core = false;
    }
    if (!core) return;
    if (moving && !jump && !done && this.missing(b)) return;
    // Rebaked tiles of a settled window go up together.
    if (!moving && !done && this.whole) return;
    this.whole = done || !this.missing(b);
    this.blit(this.ti, this.tj, moving);
    this.wi = this.ti; this.wj = this.tj;
    b.hurry = false;
    if (!this.ready) { this.ready = true; this.coverDirty = true; }
    this.pending = !done;
  }

  private missing(b: FieldBaker) {
    for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) if (b.get(this.ti + i, this.tj + j) === undefined) return true;
    return false;
  }

  update(ctx: RenderContext, night: number) {
    const f = this.field, env = ctx.env;
    const dusk = Math.min(1, Math.max(0, (0.2 - env.sunDir.y) / 0.2));
    const g = Math.max(night, this.route?.circuit ? dusk : 0) * fieldTune.gain;
    this.on = !!f && g > 0.001;
    fieldGrade.weight = this.on ? Math.min(1, g) : 0; fieldGrade.circuit = !!this.route?.circuit; fieldGrade.garden = !!this.route?.garden;
    if (!f || !this.on) { setSlot(FIELD_SLOT, 0, 0, 0, 0); setSlot(FIELD_SLOT + 1, 1, 0, 0, 0); if (!f) setSlot(FIELD_SLOT + 2 + FIELD_KARTS, 0, 0, 0, 0); return; }
    ctx.camera.getWorldPosition(this.cam); ctx.camera.getWorldDirection(this.fwd);
    const fl = Math.hypot(this.fwd.x, this.fwd.z) || 1;
    const cx = this.cam.x + (this.fwd.x / fl) * 70, cz = this.cam.z + (this.fwd.z / fl) * 70;
    const wi = Math.round(cx / TILE_M) - SPAN / 2, wj = Math.round(cz / TILE_M) - SPAN / 2;
    const jump = Number.isNaN(this.wi) || Math.max(Math.abs(wi - this.wi), Math.abs(wj - this.wj)) > 5;
    const move = jump || Math.max(Math.abs(wi - this.wi), Math.abs(wj - this.wj)) >= 2;
    if (this.overV !== fieldInput.overlayV) { this.overV = fieldInput.overlayV; this.over = new WeakMap(); this.stale = true; }
    const t0 = performance.now();
    this.stream(ctx, wi, wj, jump, move);
    this.cost.update = Math.max(this.cost.update, performance.now() - t0);
    if (Number.isNaN(this.wi)) { this.on = false; fieldGrade.weight = 0; setSlot(FIELD_SLOT, 0, 0, 0, 0); setSlot(FIELD_SLOT + 1, 1, 0, 0, 0); return; }
    setSlot(FIELD_SLOT, this.wi * TILE_M, this.wj * TILE_M, 1 / EXTENT, g);

    let n = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    const race = (ctx as RenderContext & { game?: { race?: RaceLike | null } }).game?.race;
    if (race?.sim?.karts) {
      this.order.length = 0;
      for (let i = 0; i < race.sim.karts.length; i++) {
        const p = race.pose(i).pos, d = Math.hypot(p.x - this.cam.x, p.z - this.cam.z);
        if (d < 60) this.order.push({ i, d });
      }
      this.order.sort((a, b) => a.d - b.d);
      for (const { i } of this.order) {
        if (n >= FIELD_KARTS) break;
        const p = race.pose(i), gy = race.sim.karts[i]!.groundY;
        const y = gy !== undefined && Math.abs(gy - p.pos.y) < 3 ? gy : p.pos.y;
        if (p.pos.y - y > 1.5) continue;
        setSlot(FIELD_SLOT + 2 + n++, p.pos.x, y, p.pos.z, p.heading);
        x0 = Math.min(x0, p.pos.x); z0 = Math.min(z0, p.pos.z); x1 = Math.max(x1, p.pos.x); z1 = Math.max(z1, p.pos.z);
      }
    }
    // Kart shadows end 4 m from their centre.
    setSlot(KART_BOX, x0 - 4.1, z0 - 4.1, x1 + 4.1, z1 + 4.1);
    setSlot(FIELD_SLOT + 2 + FIELD_KARTS, this.route?.circuit ? 1 : 0, this.route?.circuit ? fieldTune.dim : fieldTune.streetDim, this.route?.garden ? 1 : 0, fieldTune.leaf);
    setSlot(FIELD_SLOT + 1, this.route?.circuit ? fieldTune.ambient : this.route?.garden ? fieldTune.streetAmbient + ((fieldInput.overlay?.ambient ?? fieldTune.streetAmbient) - fieldTune.streetAmbient) * (fieldInput.overlay?.ambientShare ?? 1) : fieldTune.duskAmbient, n, fieldTune.highlight, Math.min(1, g * 4));
  }

  dispose() { fieldGrade.weight = 0; setSlot(FIELD_SLOT, 0, 0, 0, 0); setSlot(FIELD_SLOT + 1, 1, 0, 0, 0); this.baker?.dispose(); this.baker = null; this.ready = false; this.route = null; }
}
