import { Box3, Euler, Matrix4, Quaternion, Vector3, Vector4 } from 'three';
import type { Mesh, Object3D, PerspectiveCamera } from 'three';
import type { QualitySettings } from '../../../core/quality';
import type { TrafficService } from '../../../world/traffic/api';

export const MAX_MOVERS = 24;
const RANGE = 140;

interface Mover { prev: Matrix4; cur: Matrix4; seen: number; center: Vector3; half: Vector3; dist: number }
interface KartView { root?: Object3D; pivot?: Object3D }
export interface GameLike {
  quality?: QualitySettings;
  params?: { raw?: URLSearchParams };
  race?: { sim: { karts: readonly unknown[] }; pose(i: number): { pos: Vector3; quat: Quaternion } } | null;
  services?: { get<T>(key: string): T | undefined };
}

const make = (): Mover => ({ prev: new Matrix4(), cur: new Matrix4(), seen: -10, center: new Vector3(), half: new Vector3(), dist: 0 });
const byDist = (a: Mover, b: Mover) => a.dist - b.dist;

/** Camera reprojection and rigid per-object motion for karts and traffic, in current view space. */
export class Motion {
  /** Current view -> previous clip for static geometry. */
  readonly reproject = new Matrix4();
  /** Same for points at infinity. */
  readonly reprojectSky = new Matrix4();
  readonly toBox = Array.from({ length: MAX_MOVERS }, () => new Matrix4());
  readonly toPrev = Array.from({ length: MAX_MOVERS }, () => new Matrix4());
  readonly rects = Array.from({ length: MAX_MOVERS }, () => new Vector4());
  /** Union of all rects, widened to cover where movers were last frame. */
  readonly bounds = new Vector4();
  count = 0;
  /** Approximate image motion at the screen centre, in pixels. */
  shift = 0;
  limit = 8;

  private curViewProj = new Matrix4();
  private prevViewProj = new Matrix4();
  private prevPos = new Vector3();
  private prevFwd = new Vector3();
  private pos = new Vector3();
  private fwd = new Vector3();
  private v = new Vector3();
  private tmp = new Matrix4();
  private inv = new Matrix4();
  private e = new Euler(0, 0, 0, 'YXZ');
  private frame = 0;
  private karts = new Map<number, Mover>();
  private cars = new Map<number, Mover>();
  private objects = new Map<Object3D, Mover>();
  private active: Mover[] = [];

  add(o: Object3D): () => void {
    if (!this.objects.has(o)) {
      o.updateMatrixWorld();
      const inv = o.matrixWorld.clone().invert();
      const box = new Box3(), part = new Box3(), rel = new Matrix4();
      o.traverse((child) => {
        const c = child as Mesh;
        if (!c.isMesh || !c.geometry) return;
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        box.union(part.copy(c.geometry.boundingBox!).applyMatrix4(rel.multiplyMatrices(inv, c.matrixWorld)));
      });
      if (box.isEmpty()) box.set(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
      const m = make();
      box.getCenter(m.center);
      box.getSize(m.half).multiplyScalar(0.5).addScalar(0.08);
      this.objects.set(o, m);
    }
    return () => { this.objects.delete(o); };
  }

  private take(map: Map<number, Mover>, id: number): Mover {
    let m = map.get(id);
    if (!m) { m = make(); map.set(id, m); }
    this.advance(m);
    return m;
  }

  private advance(m: Mover): void {
    m.prev.copy(m.cur);
    if (m.seen !== this.frame - 1) m.seen = -10;
  }

  private offer(m: Mover): void {
    const live = m.seen === this.frame - 1;
    m.seen = this.frame;
    if (!live) return;
    const a = m.cur.elements, b = m.prev.elements;
    let d = 0;
    for (let i = 0; i < 15; i++) d = Math.max(d, Math.abs(a[i]! - b[i]!));
    if (d < 1e-5 || d > 25) return;
    m.dist = this.v.copy(m.center).applyMatrix4(m.cur).distanceTo(this.pos);
    if (m.dist < RANGE) this.active.push(m);
  }

  private readonly car = (id: number, x: number, y: number, z: number, heading: number, pitch: number, length: number, width: number, height: number, speed: number) => {
    const known = this.cars.get(id);
    if (!known && speed < 0.05) return;
    const m = this.take(this.cars, id);
    m.cur.makeRotationFromEuler(this.e.set(pitch, heading, 0)).setPosition(x, y, z);
    // Start just above the road so the tarmac under the body stays static.
    const lo = 0.12, hi = height + 0.15;
    m.center.set(0, (lo + hi) / 2, 0);
    m.half.set(width / 2 + 0.15, (hi - lo) / 2, length / 2 + 0.2);
    this.offer(m);
  };

  jumped(cam: PerspectiveCamera): boolean {
    if (this.frame === 0) return true;
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    return this.pos.distanceTo(this.prevPos) >= 25 || cam.getWorldDirection(this.v).dot(this.prevFwd) <= 0.8;
  }

  /** Prepare this frame's transforms. Returns false on a camera cut. */
  update(cam: PerspectiveCamera, proj: Matrix4, w: number, h: number, game?: GameLike): boolean {
    const ok = !this.jumped(cam);
    this.frame++;
    this.curViewProj.multiplyMatrices(proj, cam.matrixWorldInverse);
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(this.fwd);
    // Composed in double precision so sites kilometres from the origin stay exact.
    this.reproject.multiplyMatrices(this.prevViewProj, cam.matrixWorld);
    this.v.set(2, -1, -10).applyMatrix4(this.reproject);
    const sx = this.v.x - 0.2 * proj.elements[0]! + proj.elements[8]!, sy = this.v.y + 0.1 * proj.elements[5]! + proj.elements[9]!;
    this.shift = ok ? Math.hypot(sx * w, sy * h) / 2 : 0;
    this.tmp.copy(cam.matrixWorld).setPosition(this.prevPos);
    this.reprojectSky.multiplyMatrices(this.prevViewProj, this.tmp);

    this.active.length = 0;
    for (const [o, m] of this.objects) {
      if (!o.visible) continue;
      this.advance(m);
      m.cur.copy(o.matrixWorld);
      this.offer(m);
    }
    const race = game?.race;
    const n = Math.min(race?.sim?.karts?.length ?? 0, 32);
    const views = n ? game?.services?.get<{ views?: readonly (KartView | undefined)[] }>('vehicles')?.views : undefined;
    for (let i = 0; i < n; i++) {
      const view = views?.[i];
      if (view?.root && !view.root.visible) continue;
      const m = this.take(this.karts, i);
      if (view?.pivot) {
        // The pivot sits half a metre above the kart's ground point.
        m.cur.multiplyMatrices(view.pivot.matrixWorld, this.tmp.makeTranslation(0, -0.5, 0));
      } else if (view?.root) m.cur.copy(view.root.matrixWorld);
      else {
        const p = race!.pose(i);
        if (!p) continue;
        m.cur.makeRotationFromQuaternion(p.quat).setPosition(p.pos);
      }
      m.center.set(0, 0.95, 0);
      m.half.set(0.95, 0.87, 1.3);
      this.offer(m);
    }
    const traffic = game?.services?.get<TrafficService>('traffic');
    if (traffic?.forEachDrawn) traffic.forEachDrawn(this.pos.x, this.pos.z, RANGE, this.car);
    else if (traffic?.near) for (const t of traffic.near(this.pos.x, this.pos.z, RANGE)) this.car(t.id, t.pos.x, t.pos.y, t.pos.z, t.heading, 0, t.length, t.width, t.height ?? 1.6, t.speed);
    if (this.frame % 120 === 0) for (const [id, m] of this.cars) if (m.seen < this.frame - 1) this.cars.delete(id);
    this.active.sort(byDist);

    this.count = 0;
    this.bounds.set(2, 2, -1, -1);
    const limit = Math.min(this.limit, MAX_MOVERS);
    for (const m of this.active) {
      if (this.count === limit) break;
      const rect = this.rects[this.count]!;
      if (!this.project(m, this.curViewProj, m.cur, rect)) continue;
      if (rect.z < 0 || rect.w < 0 || rect.x > 1 || rect.y > 1) continue;
      rect.x -= 3 / w; rect.z += 3 / w; rect.y -= 3 / h; rect.w += 3 / h;
      this.grow(rect);
      if (this.project(m, this.curViewProj, m.prev, scratch)) this.grow(scratch);
      this.inv.copy(m.cur).invert();
      this.tmp.makeTranslation(-m.center.x, -m.center.y, -m.center.z);
      this.toBox[this.count]!.makeScale(1 / m.half.x, 1 / m.half.y, 1 / m.half.z).multiply(this.tmp).multiply(this.inv).multiply(cam.matrixWorld);
      this.toPrev[this.count]!.multiplyMatrices(this.prevViewProj, m.prev).multiply(this.inv).multiply(cam.matrixWorld);
      this.count++;
    }
    this.prevViewProj.copy(this.curViewProj);
    this.prevPos.copy(this.pos);
    this.prevFwd.copy(this.fwd);
    return ok;
  }

  private grow(r: Vector4): void {
    const b = this.bounds;
    b.set(Math.min(b.x, r.x - 0.01), Math.min(b.y, r.y - 0.01), Math.max(b.z, r.z + 0.01), Math.max(b.w, r.w + 0.01));
  }

  private project(m: Mover, vp: Matrix4, model: Matrix4, rect: Vector4): boolean {
    rect.set(2, 2, -1, -1);
    const e = this.tmp.multiplyMatrices(vp, model).elements;
    let behind = 0;
    for (let k = 0; k < 8; k++) {
      const v = this.v.set(m.center.x + (k & 1 ? 1 : -1) * m.half.x, m.center.y + (k & 2 ? 1 : -1) * m.half.y, m.center.z + (k & 4 ? 1 : -1) * m.half.z);
      if (e[3]! * v.x + e[7]! * v.y + e[11]! * v.z + e[15]! <= 0.05) { behind++; continue; }
      v.applyMatrix4(this.tmp);
      const u = v.x * 0.5 + 0.5, t = v.y * 0.5 + 0.5;
      rect.set(Math.min(rect.x, u), Math.min(rect.y, t), Math.max(rect.z, u), Math.max(rect.w, t));
    }
    if (behind === 8) return false;
    if (behind) rect.set(0, 0, 1, 1);
    return true;
  }
}

const scratch = new Vector4();
