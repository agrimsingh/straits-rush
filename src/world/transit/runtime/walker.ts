/** Access to on-foot play: the shared 'explore' service when present, otherwise a minimal fallback walker. */
import type * as THREE from 'three';
import type { FrameInfo, RawInput, Traversal, WorldContext } from '../../../core/world-types';
import type { Vec3 } from '../../../core/math';
import { pointInRing } from '../../../core/geo';
import { WALKER, type Carrier, type ExploreService, type Floor, type Interaction, type Release, type WalkPose, type WalkSpace } from '../../../explore/api';

export interface Walker {
  readonly shared: boolean;
  onFoot(): boolean;
  /** Feet position, or null when not walking. */
  feet(): Vec3 | null;
  carrier(): string | null;
  addSpace(s: WalkSpace): Release;
  addInteraction(i: Interaction): Release;
  walk(at: WalkPose, fade?: boolean): Promise<void>;
  fade(mid: () => void | Promise<void>): Promise<void>;
  /** Fade out, prepare, then place the walker where `mid` says. */
  transfer(mid: () => Promise<WalkPose>): Promise<void>;
  notify(text: string, s?: number): void;
  update(f: FrameInfo): void;
  dispose(): void;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const val = <T,>(v: T | (() => T)): T => (typeof v === 'function' ? (v as () => T)() : v);

export class ExploreWalker implements Walker {
  readonly shared = true;
  constructor(readonly ex: ExploreService) {}
  onFoot() { return this.ex.mode === 'foot'; }
  feet() { return this.ex.mode === 'foot' ? this.ex.player().pos : null; }
  carrier() { return this.ex.mode === 'foot' ? this.ex.player().carrier : null; }
  addSpace(s: WalkSpace) { return this.ex.addSpace(s); }
  addInteraction(i: Interaction) { return this.ex.addInteraction(i); }
  walk(at: WalkPose, fade?: boolean) { return this.ex.walk(at, { fade }); }
  fade(mid: () => void | Promise<void>) { return this.ex.fade(mid); }
  // fade() has no time limit, unlike walk()'s `before`; the inner walk takes over the veil and lifts it.
  transfer(mid: () => Promise<WalkPose>) { return this.ex.fade(async () => { await this.ex.walk(await mid(), { fade: true }); }); }
  notify(t: string, s?: number) { this.ex.notify?.(t, s); }
  update() {}
  dispose() {}
}

export class FallbackWalker implements Walker, Traversal {
  readonly shared = false;
  readonly id = 'transit-walk';
  near = 0.12;
  readonly focus: Vec3 = { x: 0, y: 0, z: 0 };
  private heading = 0; private pitch = 0; private eyeY = 0;
  private spaces = new Set<WalkSpace>(); private acts = new Set<Interaction>();
  private car: Carrier | null = null; private carLocal: Vec3 = { x: 0, y: 0, z: 0 }; private carH = 0;
  private vx = 0; private vz = 0;
  private held = { act: false, leave: false };
  private home: WalkPose | null = null;
  private ui: HTMLDivElement; private veil: HTMLDivElement;
  private note = ''; private noteT = 0; private fading = false; private shownText = '';
  private usable: Interaction | null = null;
  private hint = 0;

  constructor(private ctx: WorldContext) {
    this.ui = document.createElement('div');
    this.ui.style.cssText = 'position:fixed;left:50%;bottom:14%;transform:translateX(-50%);padding:8px 16px;border-radius:6px;background:rgba(10,16,28,.72);color:#fff;font:500 15px system-ui,sans-serif;white-space:pre;text-align:center;display:none;z-index:20';
    this.veil = document.createElement('div');
    this.veil.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;transition:opacity .3s;z-index:30';
    ctx.ui.append(this.ui, this.veil);
  }
  onFoot() { return this.ctx.game.traversal === this; }
  feet() { return this.onFoot() ? this.focus : null; }
  carrier() { return this.onFoot() ? this.car?.id ?? null : null; }
  addSpace(s: WalkSpace) { this.spaces.add(s); return () => { this.spaces.delete(s); }; }
  addInteraction(i: Interaction) { this.acts.add(i); return () => { this.acts.delete(i); }; }
  notify(t: string, s = 3.5) { this.note = t; this.noteT = s; }

  async fade(mid: () => void | Promise<void>) {
    if (this.ctx.params.manual) { await mid(); return; }
    this.fading = true; this.veil.style.opacity = '1';
    await new Promise((r) => setTimeout(r, 320));
    try { await mid(); } finally { this.veil.style.opacity = '0'; this.fading = false; }
  }
  transfer(mid: () => Promise<WalkPose>) { return this.fade(async () => { await this.walk(await mid(), false); }); }
  async walk(at: WalkPose, fade = true) {
    const go = () => {
      const r = this.ctx.race; if (!r) return;
      if (!this.onFoot()) { const p = r.pose(r.focus); this.home = { pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z }, heading: p.heading }; this.hint = 7; }
      Object.assign(this.focus, at.pos); this.heading = at.heading ?? 0; this.pitch = 0; this.vx = this.vz = 0; this.car = null;
      const fl = this.floor(this.focus, 0.6); if (fl) { this.focus.y = fl.y; this.attach(fl.f.carrier ?? null); }
      this.eyeY = this.focus.y + WALKER.eye;
      this.held = { act: true, leave: true };
      this.ctx.game.setTraversal(this);
    };
    if (fade) await this.fade(go); else go();
  }
  exit() { this.car = null; this.ui.style.display = 'none'; this.shownText = ''; }
  private leave() {
    if (this.home) this.ctx.game.teleport(this.ctx.race!.focus, { pos: this.home.pos, heading: this.home.heading });
    this.ctx.game.setTraversal(null);
  }
  dispose() { if (this.onFoot()) this.ctx.game.setTraversal(null); this.ui.remove(); this.veil.remove(); }

  private attach(c: Carrier | null) { this.car = c; if (c) { c.toLocal(this.focus, this.carLocal); this.carH = c.heading; } }
  private inSpace(s: WalkSpace, p: Vec3) { return p.y >= s.minY && p.y <= s.maxY && pointInRing(p.x, p.z, s.ring); }
  private floor(p: Vec3, step: number): { y: number; f: Floor; s: WalkSpace } | null {
    let best: { y: number; f: Floor; s: WalkSpace } | null = null;
    for (const s of this.spaces) {
      if (!(this.car && s.carriers?.includes(this.car)) && !this.inSpace(s, p)) continue;
      const f = s.groundAt(p, step); if (!f) continue;
      const bonus = (this.car && f.carrier === this.car ? 0.03 : 0) + (s.priority ?? 0) * 0.01;
      if (!best || f.y + bonus > best.y) best = { y: f.y + bonus, f: { ...f, flow: f.flow && { ...f.flow } }, s };
    }
    if (best) best.y = best.f.y;
    return best;
  }
  private collide() {
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const s of this.spaces) {
        if (!s.wallAt || (!(this.car && s.carriers?.includes(this.car)) && !this.inSpace(s, this.focus))) continue;
        const w = s.wallAt(this.focus, WALKER.radius, WALKER.height);
        if (w && w.depth > 1e-4) { this.focus.x += w.nx * w.depth; this.focus.z += w.nz * w.depth; any = true; }
      }
      if (!any) break;
    }
  }

  private pick(p: Vec3, mode: 'foot' | 'kart') {
    let best: Interaction | null = null, bd = Infinity;
    for (const a of this.acts) {
      if (!(a.modes ?? ['foot']).includes(mode)) continue;
      const q = val(a.pos), d = dist(p, q);
      if (d > a.radius || Math.abs(q.y - p.y) > (a.heightTolerance ?? 2.5) || (a.enabled && !a.enabled())) continue;
      const score = d - (a.priority ?? 0) * 100;
      if (score < bd) { bd = score; best = a; }
    }
    return best;
  }

  private show(text: string) { if (text === this.shownText) return; this.shownText = text; this.ui.textContent = text; this.ui.style.display = text ? '' : 'none'; }

  update(f: FrameInfo, input?: Readonly<RawInput>, cam?: THREE.PerspectiveCamera) {
    const inp = input ?? f.input;
    const capturing = !!(this.ctx.services.get<any>('ui')?.capturing);
    const act = !capturing && (inp.interact || inp.keys.has('Enter') || inp.keys.has('KeyE'));
    const lv = !capturing && inp.keys.has('KeyV');
    if (!cam) {
      // called from the system while driving
      if (this.onFoot() || !this.ctx.race) return;
      this.usable = this.ctx.game.traversal ? null : this.pick(this.ctx.race.pose(this.ctx.race.focus).pos, 'kart');
      this.show(this.usable ? `${inp.gamepad ? 'A' : 'E'}  ·  ${val(this.usable.label)}` : '');
      if (this.usable && ((act && !this.held.act) || (lv && !this.held.leave)) && !this.fading) { this.held = { act, leave: lv }; this.usable.activate(); }
      this.held.act = act; this.held.leave = lv;
      return;
    }
    const dt = Math.min(f.dt, 0.1), k = (c: string) => (inp.keys.has(c) ? 1 : 0), P = this.focus;
    if (this.car) { this.car.toWorld(this.carLocal, P); this.heading += this.car.heading - this.carH; this.carH = this.car.heading; }
    this.heading -= inp.pointer.dx * 0.0035 + (inp.look.x - k('KeyJ') + k('KeyL')) * 1.8 * dt;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - inp.pointer.dy * 0.0035 - (inp.look.y - k('KeyI') + k('KeyK')) * 1.4 * dt));
    const fw = inp.gamepad ? inp.kart.throttle - inp.kart.brake : k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown');
    const lf = inp.gamepad ? inp.kart.steer : k('KeyA') + k('ArrowLeft') - k('KeyD') - k('ArrowRight');
    const sp = (this.fading || capturing ? 0 : k('ShiftLeft') || k('ShiftRight') || inp.kart.drift ? WALKER.runSpeed : 2.6) / Math.max(1, Math.hypot(fw, lf));
    const sn = Math.sin(this.heading), cs = Math.cos(this.heading), e = 1 - Math.exp(-10 * dt);
    this.vx += ((-sn * fw - cs * lf) * sp - this.vx) * e; this.vz += ((-cs * fw + sn * lf) * sp - this.vz) * e;
    const cur = this.floor(P, WALKER.step), flow = cur?.f.flow;
    const mx = (this.vx + (flow?.x ?? 0)) * dt, mz = (this.vz + (flow?.z ?? 0)) * dt;
    const n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.15));
    let fl = cur;
    for (let i = 0; i < n; i++) {
      const bx = P.x, bz = P.z;
      P.x += mx / n; P.z += mz / n; this.collide();
      const g = this.floor(P, WALKER.step);
      if (!g || g.y < P.y - 1.2) { P.x = bx; P.z = bz; continue; }
      P.y = g.y; fl = g; this.attach(g.f.carrier ?? null);
    }
    if (fl) this.attach(fl.f.carrier ?? null);
    const target = P.y + WALKER.eye;
    this.eyeY = this.car || Math.abs(target - this.eyeY) > 1 ? target : this.eyeY + (target - this.eyeY) * (1 - Math.exp(-18 * dt));
    cam.position.set(P.x, this.eyeY, P.z);
    cam.rotation.set(this.pitch, this.heading, 0, 'YXZ');
    if (cam.fov !== 68) { cam.fov = 68; cam.updateProjectionMatrix(); }
    this.usable = this.pick(P, 'foot');
    this.noteT -= dt; this.hint -= dt;
    const lines: string[] = [];
    if (this.noteT > 0) lines.push(this.note);
    if (this.usable) lines.push(`E  ·  ${val(this.usable.label)}`);
    if (this.hint > 0) lines.push('WASD walk · drag or IJKL look · Shift run · V return to kart');
    this.show(lines.join('\n'));
    const doAct = act && !this.held.act, doLeave = lv && !this.held.leave;
    this.held.act = act; this.held.leave = lv;
    if (!this.fading) { if (doAct) this.usable?.activate(); else if (doLeave) void this.fade(() => this.leave()); }
  }
}
