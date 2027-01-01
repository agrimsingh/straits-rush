import { clamp, wrapAngle, type Vec3 } from '../core/math';
import { RoamGuide } from '../sim/race/edge/guide';
import { WALKER, type Carrier, type WalkSpace } from './api';
import { copyGround, makeGround, type Ground, type WalkWorld } from './walkWorld';

export interface MoveIntent { x: number; z: number; run: boolean; jump: boolean }

const GRAVITY = 15, JUMP_V = 4.7, SNAP_DOWN = 0.5, SUBSTEP = 0.12;

/** Pure walking physics against a WalkWorld. */
export class Walker {
  readonly pos: Vec3 = { x: 0, y: 0, z: 0 };
  /** Own velocity relative to the supporting frame. */
  readonly vel: Vec3 = { x: 0, y: 0, z: 0 };
  /** Velocity contributed by carrier and flow this frame. */
  readonly carried: Vec3 = { x: 0, y: 0, z: 0 };
  readonly ground = makeGround();
  grounded = false;
  /** True while waiting for a floor inside a space that is still loading. */
  waiting = false;
  /** Heading change imposed by the carrier during the last update. */
  turn = 0;
  /** Discontinuous height change (stairs) accumulated during the last update. */
  stepped = 0;
  canSprint = true;
  /** In the open, default pace is a brisk walk. */
  open = false;
  /** Replaces the default walking pace when set. */
  pace: number | null = null;
  cap = Infinity;
  onLand: ((impact: number) => void) | null = null;
  onFall: (() => void) | null = null;
  /** Soft limit on the playable edge. */
  readonly edge = new RoamGuide();

  private carrier: Carrier | null = null;
  private local: Vec3 = { x: 0, y: 0, z: 0 };
  private cHeading = 0;
  private owner: WalkSpace | null = null;
  private takeoffY = 0;
  private airTime = 0;
  private jumpBuffer = 0;
  private runTime = 0;
  private grade = 0;
  private bridged = false;
  private uphill = true;
  private stuckTime = 0;
  private waitTime = 0;
  private g = makeGround();
  private q: Vec3 = { x: 0, y: 0, z: 0 };
  private clip = (nx: number, nz: number) => {
    const d = this.vel.x * nx + this.vel.z * nz;
    if (d < 0) { this.vel.x -= nx * d; this.vel.z -= nz * d; }
  };

  constructor(readonly world: WalkWorld) {}

  get frame(): Carrier | null { return this.carrier; }
  get frameId(): string | null { return this.carrier?.id ?? this.ground.carrier?.id ?? null; }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  /** Put the walker on the floor at or near p. Returns false when no floor was found. */
  place(p: Vec3): boolean {
    Object.assign(this.pos, { x: p.x, y: p.y, z: p.z });
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.carried.x = this.carried.y = this.carried.z = 0;
    this.edge.reset();
    this.carrier = null; this.owner = null; this.turn = 0; this.stepped = 0;
    this.grade = this.airTime = this.runTime = this.stuckTime = this.waitTime = this.jumpBuffer = 0;
    this.takeoffY = p.y;
    copyGround(this.ground, makeGround()); this.ground.y = p.y;
    let g = this.world.groundAt(this.pos, WALKER.step + 0.1, this.world.carrierAt(this.pos), this.g);
    if (!g) g = this.world.groundAt(this.pos, 2, null, this.g);
    if (g) {
      this.pos.y = g.y;
      const rest = this.world.resolve(this.pos, g.carrier?.id ?? null);
      let ok = rest < 0.05 && !!this.world.groundAt(this.pos, WALKER.step, g.carrier?.id ?? null, this.g) && Math.abs(this.g.y - this.pos.y) < 0.6;
      if (!ok) ok = this.relocate(p, 10);
      if (ok) { this.pos.y = this.g.y; this.support(this.g); this.waiting = false; this.takeoffY = this.pos.y; return true; }
      Object.assign(this.pos, { x: p.x, y: p.y, z: p.z });
    } else if (!this.world.exclusiveAt(this.pos) && this.relocate(p, 40, 4, 30)) {
      this.support(this.g); this.waiting = false; this.takeoffY = this.pos.y; return true;
    } else if (this.world.exclusiveAt(this.pos) && this.relocate(p, 2.5, 1, 1.5)) {
      this.support(this.g); this.waiting = false; this.takeoffY = this.pos.y; return true;
    }
    this.grounded = false;
    this.waiting = true;
    return false;
  }

  private relocate(p: Vec3, r: number, up = 1, down = 2): boolean {
    const s = this.world.findSpot(p, r, { up, down, carrier: this.frameId });
    if (!s) return false;
    Object.assign(this.pos, s.pos); copyGround(this.g, s.ground);
    return true;
  }

  get waitSeconds() { return this.waitTime; }

  private support(g: Ground) {
    copyGround(this.ground, g);
    this.bridged = this.world.bridged;
    this.grounded = true; this.airTime = 0; this.takeoffY = g.y;
    this.attach(g.carrier, g.space);
  }

  private attach(c: Carrier | null, s: WalkSpace | null) {
    this.carrier = c; this.owner = c ? s : null;
    if (c) this.remember();
  }
  private remember() {
    if (!this.carrier) return;
    this.carrier.toLocal(this.pos, this.local);
    this.cHeading = this.carrier.heading ?? 0;
  }

  /** Follow the carrier's motion since the previous frame. */
  private carry(dt: number) {
    this.turn = 0;
    const c = this.carrier;
    if (!c) return;
    if (this.owner && !this.world.has(this.owner)) { this.carrier = null; this.owner = null; return; }
    const t = c.toWorld(this.local, this.q);
    const dx = t.x - this.pos.x, dy = t.y - this.pos.y, dz = t.z - this.pos.z;
    // A carrier that teleports takes its passengers along.
    this.pos.x = t.x; this.pos.y = t.y; this.pos.z = t.z; this.takeoffY += dy;
    if (c.vel) Object.assign(this.carried, c.vel);
    else if (dt > 0 && dx * dx + dz * dz < (80 * dt + 1) ** 2) { this.carried.x = dx / dt; this.carried.y = dy / dt; this.carried.z = dz / dt; }
    this.turn = wrapAngle((c.heading ?? 0) - this.cHeading);
    this.cHeading = c.heading ?? 0;
    if (this.turn) {
      const cs = Math.cos(this.turn), sn = Math.sin(this.turn), vx = this.vel.x, vz = this.vel.z;
      this.vel.x = vx * cs + vz * sn; this.vel.z = -vx * sn + vz * cs;
    }
  }

  update(dt: number, m: MoveIntent) {
    this.stepped = 0;
    this.carried.x = this.carried.y = this.carried.z = 0;
    if (this.waiting) {
      this.waitTime += dt;
      const waited = this.waitTime, p = { ...this.pos };
      if (this.world.groundAt(p, 2, null, this.g)) this.place(p);
      if (this.waiting) this.waitTime = waited;
      return;
    }
    this.carry(dt);
    if (dt <= 0) { this.remember(); return; }
    dt = Math.min(dt, 0.1);

    // Refresh support: doors close, lifts and floors change under a standing walker.
    if (this.grounded) {
      const g = this.world.supportAt(this.pos, WALKER.step, this.frameId, this.g, SNAP_DOWN);
      if (g && g.y - this.pos.y > -SNAP_DOWN) {
        const d = g.y - this.pos.y;
        if (Math.abs(d) > 0.08) this.stepped += d;
        this.pos.y = g.y; this.support(g);
      } else if (this.bridged && this.relocate(this.pos, 0.6, WALKER.step, SNAP_DOWN)) {
        // The far side of a bridged seam moved away: step back onto the remaining floor.
        this.support(this.g); this.bridged = false;
      } else { this.bridged = false; this.leaveGround(); }
    }
    const rest = this.world.resolve(this.pos, this.frameId, WALKER.radius, this.clip);
    this.stuckTime = rest > 0.08 ? this.stuckTime + dt : 0;
    if (this.stuckTime > 0.4 && this.relocate(this.pos, 6, 1, 1.5)) { this.support(this.g); this.stuckTime = 0; }

    // Horizontal intent.
    const space = this.ground.space;
    let mag = Math.hypot(m.x, m.z), ix = m.x, iz = m.z;
    if (mag > 1) { ix /= mag; iz /= mag; mag = 1; }
    this.runTime = m.run && mag > 0.5 ? (this.canSprint ? this.runTime + dt : Math.max(0, this.runTime - dt * 4)) : Math.max(0, this.runTime - dt * 3);
    let top = m.run ? WALKER.runSpeed + (WALKER.sprintSpeed - WALKER.runSpeed) * clamp((this.runTime - 1.6) / 1.2, 0, 1) : this.pace ?? (this.open ? WALKER.briskSpeed : WALKER.walkSpeed);
    top = Math.min(top * (space?.speedScale ?? 1), space?.maxSpeed ?? Infinity, this.cap);
    // Climbing is slower than flat running.
    // Look a stride ahead so pace drops before the first tread.
    let grade = this.grade, up = this.uphill;
    if (this.grounded && mag > 0.05 && top > 1.8) {
      const ax = ix / mag, az = iz / mag, q = this.q;
      let y = this.pos.y, s = 0, steps = 0, sloped = 0;
      for (; s < 4; s++) {
        q.x = this.pos.x + ax * 0.25 * (s + 1); q.z = this.pos.z + az * 0.25 * (s + 1); q.y = y;
        const f = this.world.groundAt(q, 0.3, this.frameId, this.vg);
        if (!f || f.y < y - 0.3) break;
        const dy = Math.abs(f.y - y);
        if (dy > 0.1) steps++; else sloped += dy;
        y = f.y;
      }
      // A lone kerb is not a slope.
      if (s >= 3 && (steps > 1 || sloped > 0.12)) { const a = (y - this.pos.y) / (s * 0.25); if (Math.abs(a) > grade) { grade = Math.abs(a); up = a > 0; } }
    }
    if (grade > 0.15) top = Math.min(top, Math.max(up ? 1.7 : 2, (up ? 1.4 : 1.9) / grade));
    const tx = ix * top, tz = iz * top;
    let dvx = tx - this.vel.x, dvz = tz - this.vel.z;
    const dl = Math.hypot(dvx, dvz);
    const accel = (this.grounded ? (mag > 0.05 ? 16 + top * 2.2 : 20 + Math.hypot(this.vel.x, this.vel.z) * 2.5) : 5) * dt;
    if (dl > accel) { dvx *= accel / dl; dvz *= accel / dl; }
    this.vel.x += dvx; this.vel.z += dvz;
    if (this.edge.bounds && !this.carrier && !space?.exclusive) this.edge.walk(this.pos.x, this.pos.z, this.vel, dt); else this.edge.reset();

    // Jump with a little buffering and coyote time.
    this.jumpBuffer = m.jump ? 0.15 : Math.max(0, this.jumpBuffer - dt);
    if (this.jumpBuffer > 0 && (this.grounded || (this.airTime < 0.1 && this.vel.y <= 0)) && !space?.noJump) {
      this.leaveGround(); this.vel.y = JUMP_V; this.airTime = 0.1; this.jumpBuffer = 0;
    }

    // Vertical integration happens before the horizontal pass so ledges jumped onto are reachable.
    if (!this.grounded) {
      this.airTime += dt;
      this.vel.y = Math.max(-40, this.vel.y - GRAVITY * dt);
      let ny = this.pos.y + this.vel.y * dt;
      if (this.vel.y > 0) {
        const ceil = this.world.ceilingAt(this.pos, this.frameId);
        if (ny + WALKER.height > ceil) { ny = Math.max(this.pos.y, ceil - WALKER.height); this.vel.y = 0; }
      }
      const g = this.vel.y > 0 ? this.world.groundAt(this.pos, 0.05, this.frameId, this.g) : this.world.supportAt(this.pos, 0.2, this.frameId, this.g, SNAP_DOWN);
      if (g && this.vel.y <= 0 && ny <= g.y) {
        const impact = -this.vel.y;
        this.pos.y = g.y; this.vel.y = 0; this.support(g);
        if (impact > 2.5) this.onLand?.(impact);
      } else this.pos.y = ny;
    }

    const fx = this.grounded ? this.ground.flowX : 0, fz = this.grounded ? this.ground.flowZ : 0;
    this.carried.x += fx; this.carried.z += fz;
    const mx = (this.vel.x + fx) * dt, mz = (this.vel.z + fz) * dt;
    const n = Math.min(12, Math.ceil(Math.hypot(mx, mz) / SUBSTEP));
    const x0 = this.pos.x, y0 = this.pos.y, z0 = this.pos.z;
    for (let i = 0; i < n; i++) this.substep(mx / n, mz / n);
    const run = Math.hypot(this.pos.x - x0, this.pos.z - z0);
    if (run > 1e-3 && this.grounded) {
      const rise = this.pos.y - y0;
      if (rise !== 0) this.uphill = rise > 0;
      this.grade += (Math.min(0.8, Math.abs(rise) / run) - this.grade) * (1 - Math.exp(-run / 1.0));
    }

    if (!this.grounded && (this.takeoffY - this.pos.y > 40 || this.airTime > 3.5)) { this.airTime = 0; this.vel.y = 0; this.onFall?.(); }
    this.remember();
  }

  private leaveGround() {
    if (!this.grounded) return;
    this.grounded = false; this.airTime = 0; this.takeoffY = this.pos.y; this.vel.y = 0;
  }

  /** Try moving to q. Commits on success. */
  private tryMove(dx: number, dz: number): boolean {
    const q = this.q, id = this.frameId;
    q.x = this.pos.x + dx; q.y = this.pos.y; q.z = this.pos.z + dz;
    if (this.world.resolve(q, id, WALKER.radius, this.clip) > 0.12) return false;
    // Never accept a shove much larger than the step itself.
    const moved = Math.hypot(q.x - this.pos.x, q.z - this.pos.z);
    if (moved > Math.hypot(dx, dz) + 0.25) return false;
    const step = this.grounded ? WALKER.step : 0.35;
    const ref = this.grounded ? this.pos.y : Math.max(this.pos.y, this.takeoffY);
    const g = this.world.supportAt(q, step, id, this.g, SNAP_DOWN);
    const maxDrop = this.ground.space?.maxDrop ?? WALKER.maxDrop;
    if ((!g || ref - g.y > maxDrop) && maxDrop !== Infinity) {
      // Already unsupported in the air: keep moving freely.
      if (this.grounded || !this.overVoid()) return false;
    }
    if (g && g.y - this.pos.y > -SNAP_DOWN) {
      if (g.space?.ceilingAt) {
        const c = g.space.ceilingAt(q);
        if (c !== null && c - g.y < WALKER.height * 0.92 && g.y >= this.pos.y - 0.01) {
          const here = this.world.ceilingAt(this.pos, id) - this.pos.y;
          if (c - g.y <= here) return false;
        }
      }
      if (this.grounded) {
        const d = g.y - this.pos.y, len = Math.max(moved, 1e-3);
        // Steeper than a walkable ramp counts as a step and is smoothed by the camera.
        if (Math.abs(d) > len * 0.85 && Math.abs(d) > 0.015) this.stepped += d;
        this.pos.y = g.y;
        this.pos.x = q.x; this.pos.z = q.z;
        this.support(g);
        return true;
      }
      if (this.vel.y <= 0.5 && g.y > this.pos.y) {
        this.stepped += g.y - this.pos.y;
        this.pos.y = g.y; this.vel.y = 0;
        this.pos.x = q.x; this.pos.z = q.z;
        this.support(g);
        return true;
      }
    }
    this.pos.x = q.x; this.pos.z = q.z;
    if (this.grounded) this.leaveGround();
    return true;
  }
  private vg = makeGround();
  private overVoid() {
    const maxDrop = this.ground.space?.maxDrop ?? WALKER.maxDrop;
    const g = this.world.groundAt(this.pos, 0.35, this.frameId, this.vg);
    return !g || Math.max(this.pos.y, this.takeoffY) - g.y > maxDrop;
  }

  private substep(dx: number, dz: number) {
    const vx = this.vel.x, vz = this.vel.z;
    if (this.tryMove(dx, dz)) return;
    this.vel.x = vx; this.vel.z = vz;
    // Slide along the ledge: find the smallest deflection that is still supported.
    for (const a of SLIDES) {
      for (let s = 1; s >= -1; s -= 2) {
        const c = Math.cos(a * s), sn = Math.sin(a * s), k = Math.cos(a);
        const ex = (dx * c + dz * sn) * k, ez = (-dx * sn + dz * c) * k;
        if (this.tryMove(ex, ez)) {
          const l = Math.hypot(ex, ez);
          if (l > 1e-9) {
            const ux = ex / l, uz = ez / l, along = Math.max(0, this.vel.x * ux + this.vel.z * uz);
            this.vel.x = ux * along; this.vel.z = uz * along;
          }
          return;
        }
      }
      this.vel.x = vx; this.vel.z = vz;
    }
    this.vel.x = this.vel.z = 0;
  }
}
const SLIDES = [0.3, 0.6, 0.9, 1.2, 1.4];
