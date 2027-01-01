import type * as THREE from 'three';
import { Tail, type ProbePace, type TailOptions, type TailStats } from './tail';

declare module '../../../core/world-types' { interface ServiceMap { firstDraws: FirstDraws } }

type Draw = (c: THREE.Camera, s: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D, grp: any) => void;
interface Props { currentProgram?: { id: number }; __version?: number; instancing?: boolean; skinning?: boolean; batching?: boolean }
/**
 * Content that would otherwise arrive after release, such as hero buildings. While `FirstDraws.loading`
 * is set its owner keeps one-off captures back; `rampLate` then draws them a few programs at a time.
 */
export interface LateContent {
  /** Resolves once the content is in the scene. */
  ready(): Promise<unknown>;
  /** Whether captures are still owed. */
  owes(): boolean;
}

export interface FirstDrawHost { batch?: { limit: number }; post?: { sceneOnly?: boolean } | null; systems?: { holdCaptures?: boolean }[]; resetCulling?: () => void; probes?: { pace: ProbePace | null } | null }

export const FIRST_DRAWS = {
  /** New programs the first paced frame may draw. Later frames aim for `targetMs` of work. */
  group: 4,
  minGroup: 2,
  maxGroup: 16,
  targetMs: 800,
  /** Longest the end of loading waits for paced frames. */
  rampMs: 8000,
  /** The same for a race started from the menu, on top of its loading wait. */
  menuMs: 6000,
  /** Past that limit the ramp goes on while more than `stretchOver` draws wait, up to this multiple of it. */
  stretch: 2,
  stretchOver: 8,
  /** Longest one paced frame waits for the GPU. */
  waitMs: 4000,
  /** Materials a ramp frame may start linking, so upcoming programs compile in parallel. 0 links only what the frame draws. */
  linkAhead: 12,
  /** Points along an opening camera sweep that the ramp also draws, most important first. */
  ahead: [1, 0.4],
  /** Extra time for those views. The chase view needs about what a direct start does. */
  aheadMs: 8000,
  /** Hard cap on the extra warm-up for late content after the other ramps. 0 turns it off. */
  lateMs: 15000,
  /** Extra time past `lateMs` that only the chase view may use, and only until it is finished. */
  chaseMs: 16000,
  /** Part of that cap spent waiting for late content to arrive. */
  lateWaitMs: 4000,
  /** Gap between paced frames while a menu start is still loading. */
  gapMs: 250,
  /** Main-thread time one paced frame may spend on new draws before it holds the rest back. 0 counts programs only. */
  sliceMs: 0,
  /** Pacing carried past the end of loading. Off when absent. */
  tail: null as TailOptions | null,
};

/** For browsers that compile one program at a time and block the page while they do. */
export const SERIAL_DRAWS: typeof FIRST_DRAWS = { ...FIRST_DRAWS, group: 1, minGroup: 1, maxGroup: 6, targetMs: 500, sliceMs: 400, linkAhead: 0 };

const yieldTask = () => new Promise<void>((ok) => setTimeout(ok, 0));

const isShadow = (m: THREE.Material) => (m as THREE.MeshDepthMaterial).isMeshDepthMaterial || (m as THREE.MeshDistanceMaterial).isMeshDistanceMaterial;

/**
 * The first draw with each program makes the driver build a GPU pipeline. When many arrive in one pass, as
 * they do at the end of loading, that pass can keep the GPU busy for seconds and on some machines the
 * WebGL context is lost. Paced frames each admit a handful of new programs and wait for the GPU between
 * them, so the frame that follows has little left to build. They draw the scene alone, which leaves
 * exposure and temporal history untouched.
 */
export class FirstDraws {
  /** Paced frames drawn so far. */
  frames = 0;
  private seen = new Set<number>();
  /** Per material, the version each kind of object was last drawn with. */
  private drawn = new WeakMap<THREE.Material, number[]>();
  /** New programs that got past the limit in paced frames, counted by pass. */
  unpaced: Record<string, number> = {};
  private budget = Infinity;
  /** New programs the current paced frame admitted, and the time its new draws took. */
  private used = 0;
  private spent = 0;
  private held = 0;
  private waiting = new Set<object>();
  private partial = false;
  private running = false;
  private group: number;
  private pending: { sync: WebGLSync; t: number; used: number } | null = null;
  private nextAt = 0;
  private restore: () => void;
  /** `performance.now()` time by which ramps must end, whatever their own limits. */
  deadline = Infinity;
  /** True from a menu start until its ramps end. */
  loading = false;
  /** Set by the owner of late content during that load. */
  late: LateContent | null = null;
  /** What the last late warm-up did. */
  lateStats: { ms: number; waitMs: number; frames: number; left: number; owed: boolean; chaseMs?: number } = { ms: 0, waitMs: 0, frames: 0, left: 0, owed: false };
  private capturing = false;
  private captured = false;
  private captureCam: THREE.Camera | null = null;
  private tail: Tail | null = null;
  private inTail = false;
  private owed: LateContent | null = null;
  private proxy: ProbePace | null = null;
  /** Programs the last paced frame held back, and whether one has run since loading began. */
  private left = 0;
  private tried = false;
  private fails = 0;
  private side = 0;
  tailStats: TailStats | null = null;

  /** Pacing needs only WebGL2 fences, so it also works where shaders compile one at a time. */
  static supported(r: THREE.WebGLRenderer | undefined): r is THREE.WebGLRenderer {
    if (!(r as any)?.isWebGLRenderer || !r!.properties || typeof r!.renderBufferDirect !== 'function') return false;
    const gl = r!.getContext?.() as WebGL2RenderingContext | undefined;
    return typeof gl?.fenceSync === 'function' && typeof gl.clientWaitSync === 'function';
  }

  constructor(private r: THREE.WebGLRenderer, scene: THREE.Scene, private camera: () => THREE.Camera, private o = FIRST_DRAWS, private host: () => FirstDrawHost = () => ({})) {
    this.group = o.group;
    const draw = r.renderBufferDirect as Draw;
    const mine: Draw = (c, s, g, m, obj, grp) => {
      const pacing = this.budget !== Infinity;
      if (s !== scene && !pacing) { draw.call(r, c, s, g, m, obj, grp); return; }
      const p = r.properties.get(m) as Props, before = p.currentProgram, o = obj as any;
      const inst = !!o.isInstancedMesh, skin = !!o.isSkinnedMesh, bat = !!o.isBatchedMesh;
      if (before && this.seen.has(before.id) && p.__version === m.version && !!p.instancing === inst && !!p.skinning === skin && !!p.batching === bat) { draw.call(r, c, s, g, m, obj, grp); return; }
      const kind = (inst ? 1 : 0) | (skin ? 2 : 0) | (bat ? 4 : 0);
      // Only views redrawn every frame are paced; captures and bakes may draw just once.
      const paced = pacing && s === scene && !isShadow(m);
      const mirror = paced && c !== camera() ? r.getRenderTarget()?.texture : undefined;
      const limited = paced && (c === camera() || c === this.captureCam || mirror?.name === 'water-reflection');
      let kinds = this.drawn.get(m);
      if (limited && this.budget <= 0 && kinds?.[kind] !== m.version) { this.held++; this.waiting.add(before ?? m); if (mirror) mirror.userData.partial = true; return; }
      const t0 = pacing && this.o.sliceMs ? performance.now() : 0;
      draw.call(r, c, s, g, m, obj, grp);
      if (pacing && this.o.sliceMs) this.spent += performance.now() - t0;
      const now = p.currentProgram;
      if (!now) return;
      if (s === scene) { if (!kinds) this.drawn.set(m, (kinds = [])); kinds[kind] = m.version; }
      if (this.seen.has(now.id)) return;
      this.seen.add(now.id);
      if (limited) { this.budget--; this.used++; }
      else if (pacing) {
        const t = r.getRenderTarget(), k = isShadow(m) ? 'shadow' : `${s === scene ? 'scene' : 'other'}:${t ? t.texture.name || `${t.width}x${t.height}` : 'screen'}`;
        this.unpaced[k] = (this.unpaced[k] ?? 0) + 1;
        if (!isShadow(m) && s === scene) this.side++;
      }
      // One slow compile can use up the whole frame. Each frame still admits at least one program.
      if (pacing && this.o.sliceMs && this.used > 0 && this.spent >= this.o.sliceMs) this.budget = 0;
    };
    r.renderBufferDirect = mine as typeof r.renderBufferDirect;
    this.restore = () => { if ((r.renderBufferDirect as Draw) === mine) r.renderBufferDirect = draw as typeof r.renderBufferDirect; };
  }

  /** Programs drawn so far, and programs (or materials without one yet) the last paced frame held back. */
  get counts() { return { done: this.seen.size, waiting: this.held ? this.waiting.size : 0 }; }

  /** True inside a frame that may hold draws back. */
  get pacing() { return this.budget !== Infinity; }

  /** Extra time `rampLate` may take. */
  get lateMs() { return this.late && this.loading && this.o.lateMs ? this.o.lateMs + this.o.chaseMs : 0; }
  get lateEnabled() { return this.o.lateMs > 0; }
  endLoading() { this.loading = false; this.late = null; }

  /** Extra time `rampRest` may take. */
  get extraMs() { return this.o.tail?.extraMs ?? 0; }
  /** Whether frames after loading are still paced. */
  get tailing() { return !!this.tail; }

  /** Whether the current paced frame is meant for held-back captures from `cam`. */
  capturesFrom(cam: THREE.Camera) { return this.capturing && this.budget !== Infinity && cam === this.camera(); }
  /** Whether this paced frame has room for more capture work. */
  get room() { return this.budget > 0 && !this.held && (!this.inTail || !!this.tail?.face); }
  /** Draws one capture through `cam` under this frame's limit. False when draws were held back, so it must be repeated. */
  capture(cam: THREE.Camera, draw: () => void): boolean {
    const before = this.held;
    this.captured = true;
    if (this.inTail) this.tail?.took();
    const usedBefore = this.used;
    this.captureCam = cam;
    try { draw(); } finally { this.captureCam = null; }
    if (this.inTail && this.tail && (this.used > usedBefore || this.held > before)) this.tail.cheap = false;
    return this.held === before;
  }

  private get gl() { return this.r.getContext() as WebGL2RenderingContext; }

  /** One limited frame. Returns the number of new programs it drew. */
  private step(frame: () => void): number {
    const { post, systems = [], batch } = this.host();
    // Linking every new program of the pass up front would block the first paced frame.
    if (batch) batch.limit = this.running ? Math.max(this.group, this.o.linkAhead) : this.group;
    this.budget = this.group; this.used = this.spent = 0; this.held = 0; this.waiting.clear(); this.frames++;
    if (post) post.sceneOnly = true;
    for (const s of systems) s.holdCaptures = true;
    this.tried = true;
    try { frame(); if (this.held) this.partial = true; return this.used; }
    finally { this.left = this.held ? this.waiting.size : 0; this.budget = Infinity; if (batch) batch.limit = Infinity; if (post) post.sceneOnly = false; for (const s of systems) s.holdCaptures = false; }
  }

  private adapt(used: number, ms: number) {
    const want = Math.round((Math.max(1, used) * this.o.targetMs) / Math.max(1, ms));
    this.group = Math.max(this.o.minGroup, Math.min(this.o.maxGroup, this.group * 2, want));
  }

  private fence(): WebGLSync | null {
    const gl = this.gl, sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) gl.flush();
    return sync;
  }
  private busy(sync: WebGLSync) { const gl = this.gl; return gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED && !gl.isContextLost(); }
  private drop() { if (this.pending) { this.gl.deleteSync(this.pending.sync); this.pending = null; } }

  /** Call once per live frame while loading goes on. Draws a paced frame when the GPU has caught up. */
  trickle(frame: () => void, force = false) {
    const now = performance.now(), p = this.pending;
    if (this.running || (!force && now < this.nextAt)) return;
    if (p) {
      if (now - p.t < this.o.waitMs && this.busy(p.sync)) { if (!force) return; this.drop(); }
      else { this.drop(); this.adapt(p.used, now - p.t); }
    }
    const used = this.step(frame);
    this.nextAt = performance.now() + this.o.gapMs;
    const sync = used > 0 ? this.fence() : null;
    if (sync) this.pending = { sync, t: now, used };
  }

  /** Draws `frame` repeatedly, admitting a few new programs each time, until nothing is held back. */
  async ramp(frame: () => void, maxMs = this.o.rampMs): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    this.drop();
    const t0 = performance.now(), span = Math.min(maxMs, this.o.rampMs), end = Math.min(t0 + span, this.deadline), hard = Math.min(t0 + span * this.o.stretch, this.deadline);
    this.held = 0;
    let n = 0;
    try {
      // Stopping with much left would hand it all to the next frame.
      while (performance.now() < end || (this.held > this.o.stretchOver && performance.now() < hard)) {
        const t = performance.now(), used = this.step(frame);
        n++;
        if (used > 0) await this.idle(Math.min(this.o.waitMs, (this.held > this.o.stretchOver ? hard : end) - performance.now()));
        if (!this.held) break;
        if (used <= 0 && this.o.sliceMs) await yieldTask();
        this.adapt(used, performance.now() - t);
      }
    } finally {
      this.running = false; this.held = 0;
      // Occlusion results taken while occluders were missing are stale.
      if (this.partial) { this.partial = false; this.host().resetCulling?.(); }
    }
    return n;
  }

  /**
   * An opening sweep turns the camera through views the first frame doesn't show. Draws them too, so their
   * first draws don't land in play. `hold` moves the camera along the sweep and reports whether one is due.
   */
  async rampAhead(frame: () => void, hold: (u: number | null) => boolean, maxMs = this.o.aheadMs): Promise<number> {
    if (this.running || !hold(null)) return 0;
    const end = performance.now() + maxMs;
    let n = 0;
    try {
      for (const u of this.o.ahead) {
        const left = end - performance.now();
        if (left <= 0) break;
        hold(u);
        this.partial = true;
        n += await this.ramp(frame, left);
      }
    } finally { hold(null); }
    return n;
  }

  /**
   * Finishes what the ramps left and draws late content and its captures, within `lateMs`.
   * The first view drawn, the chase view, may run on for up to `chaseMs` more.
   * `hold` is the one `rampAhead` takes. Cheap frames end this almost at once.
   */
  async rampLate(frame: () => void, hold?: (u: number | null) => boolean): Promise<number> {
    const late = this.late;
    if (this.running || !late || !this.o.lateMs) return 0;
    const t0 = performance.now(), end = Math.min(t0 + this.o.lateMs, this.deadline), chaseEnd = Math.min(t0 + this.o.lateMs + this.o.chaseMs, this.deadline);
    const st: typeof this.lateStats = (this.lateStats = { ms: 0, waitMs: 0, frames: 0, left: 0, owed: false });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { await Promise.race([late.ready().catch(() => {}), new Promise((r) => (timer = setTimeout(r, Math.max(0, Math.min(this.o.lateWaitMs, end - t0)))))]); }
    finally { clearTimeout(timer); }
    st.waitMs = Math.round(performance.now() - t0);
    this.running = true; this.drop();
    let most = 0;
    const loop = async (more: () => boolean, until = end) => {
      // A group grown on a nearly finished view would burst on the next one.
      this.held = 0; this.group = this.o.minGroup;
      while (performance.now() < until) {
        const t = performance.now(), used = this.step(frame);
        st.frames++;
        if (used > 0) await this.idle(Math.min(this.o.waitMs, until - performance.now()));
        if (!more()) break;
        if (used <= 0 && this.o.sliceMs) await yieldTask();
        if (used > 0) this.adapt(used, performance.now() - t);
      }
      st.left += this.held ? this.waiting.size : 0;
      most = Math.max(most, this.held ? this.waiting.size : 0);
    };
    try {
      // The chase view matters most; the midpoint of the sweep shares nearly all of its programs.
      const sweep = !!hold?.(null);
      if (sweep) hold!(this.o.ahead[0]);
      await loop(() => this.held > 0, chaseEnd);
      st.chaseMs = Math.round(performance.now() - t0);
      if (sweep) { hold!(null); await loop(() => this.held > 0); }
      if (late.owes()) {
        this.capturing = true;
        // A frame that drew no capture at all means captures can't run here.
        let idle = 0;
        await loop(() => { idle = this.captured ? 0 : idle + 1; this.captured = false; return idle < 3 && late.owes(); });
        this.capturing = false;
        // A capture can change what the main view draws.
        await loop(() => this.held > 0);
      }
      st.owed = late.owes();
    } finally {
      hold?.(null);
      this.capturing = false; this.running = false; this.held = 0;
      this.left = Math.max(this.left, most);
      st.ms = Math.round(performance.now() - t0);
      if (this.partial) { this.partial = false; this.host().resetCulling?.(); }
    }
    return st.frames;
  }

  /** Keeps pacing the current view for up to `extraMs` while draws still wait. */
  async rampRest(frame: () => void, hold?: (u: number | null) => boolean): Promise<number> {
    if (this.running || !this.extraMs || (this.tried && !this.left)) return 0;
    const was = this.left;
    const end = Math.min(performance.now() + this.extraMs, this.deadline);
    this.running = true; this.drop();
    this.group = this.o.minGroup;
    let n = 0, stuck = 0;
    try {
      if (hold?.(null)) hold(this.o.ahead[0]);
      while (performance.now() < end && stuck < 3) {
        const t = performance.now(), used = this.step(frame);
        n++;
        if (used > 0) await this.idle(Math.min(this.o.waitMs, end - performance.now()));
        if (!this.held) break;
        stuck = used > 0 ? 0 : stuck + 1;
        if (used > 0) this.adapt(used, performance.now() - t); else await yieldTask();
      }
      // Then the view the player sees first.
      if (hold?.(null) && !this.left) {
        hold(null);
        this.left = was; stuck = 0;
        while (performance.now() < end && stuck < 3) {
          const t = performance.now(), used = this.step(frame);
          n++;
          if (used > 0) await this.idle(Math.min(this.o.waitMs, end - performance.now()));
          if (!this.held) break;
          stuck = used > 0 ? 0 : stuck + 1;
          if (used > 0) this.adapt(used, performance.now() - t); else await yieldTask();
        }
      }
    } finally {
      hold?.(null);
      this.running = false; this.held = 0;
      if (this.partial) { this.partial = false; this.host().resetCulling?.(); }
    }
    return n;
  }

  /** Call before the ramps of a load. */
  begin() { this.endTail('reset'); this.left = 0; this.tried = false; this.fails = 0; }

  /** Call when loading ends, before `endLoading`. Carries pacing into the following frames when draws are still waiting. */
  release(failed = false) {
    const o = this.o.tail;
    if (!o || this.tail) return;
    const left = this.tried && !failed ? this.left : Math.max(this.left, o.over + 1);
    if (left <= o.over) return;
    let owed = false;
    try { owed = !!this.late?.owes(); } catch { /* captures then run as usual */ }
    this.drop();
    this.tail = new Tail(o, left, owed, performance.now());
    this.tailStats = this.tail.stats;
    this.owed = this.late;
    const probes = this.host().probes;
    if (probes && probes.pace === this) {
      // Captures see pacing only inside a frame, so their owner's other loading rules stay off.
      const self = this;
      probes.pace = this.proxy = { get loading() { return self.loading || self.inTail; }, get room() { return self.room; }, capturesFrom: (c) => self.capturesFrom(c), capture: (c, d) => self.capture(c, d) };
    }
  }

  private endTail(why: string) {
    const t = this.tail;
    if (!t) return;
    t.stats.end ||= why;
    this.tail = null; this.owed = null;
    const { probes, resetCulling } = this.host();
    if (probes && this.proxy && probes.pace === this.proxy) probes.pace = this;
    this.proxy = null;
    resetCulling?.();
  }

  /** Draws one whole frame, post-processing included, under the limit carried over from loading. */
  drawTail(frame: () => void) {
    const t = this.tail;
    if (!t || this.running) { frame(); return; }
    const { systems = [], batch } = this.host(), now = performance.now();
    if (this.owed && (t.owes ? t.stats.frames % 4 === 0 : t.stats.frames % 30 === 0)) try { t.owe(this.owed.owes()); } catch { this.owed = null; t.owe(false); }
    const free = t.mayCapture(now);
    t.open(); t.cheap = true;
    this.budget = t.budget(now); this.used = this.spent = 0; this.held = 0; this.waiting.clear();
    if (batch) batch.limit = this.budget;
    const cap = free && t.owes, side = t.maySide(now);
    this.inTail = true; this.capturing = cap; this.side = 0;
    for (const s of systems) s.holdCaptures = !side;
    try { frame(); }
    catch (err) { if (++t.errors > 1) this.endTail('error'); throw err; }
    finally { this.budget = Infinity; this.inTail = this.capturing = false; if (batch) batch.limit = Infinity; for (const s of systems) s.holdCaptures = false; }
    const end = performance.now(), waiting = this.held ? this.waiting.size : 0;
    this.held = 0;
    if (this.side) t.side(end);
    if (!t.after(this.used, waiting, end - now, end, cap)) this.endTail('done');
  }

  /**
   * After a paced frame threw. True when the caller should skip this frame and try paced again;
   * false hands drawing back to the ordinary path, still limited where that is allowed.
   */
  failed(): boolean {
    if (!this.o.tail) return false;
    if (++this.fails <= 2) { this.group = this.o.minGroup; this.nextAt = performance.now() + this.o.gapMs; return true; }
    this.release(true);
    return false;
  }

  /** Resolves once submitted work has run, without blocking the page. */
  private idle(maxMs: number): Promise<void> {
    const sync = this.fence();
    if (!sync) return Promise.resolve();
    const end = performance.now() + maxMs;
    return new Promise((ok) => {
      const poll = () => {
        if (performance.now() < end && this.busy(sync)) { setTimeout(poll, 8); return; }
        this.gl.deleteSync(sync); ok();
      };
      setTimeout(poll, 4);
    });
  }

  dispose() { this.endTail('reset'); this.drop(); this.restore(); }
}
