/** What stands beside one stretch of a route, read from the live city and race dressing. */
import type * as THREE from 'three';
import { inMask, type Exclusion } from '../../../core/masks';
import type { WorldContext } from '../../../core/world-types';
import { registeredLights } from '../../../render/lighting/shared';
import type { Track } from '../../../sim/track';
import { makeFrame, type Frame } from '../../../sim/track/surface';
import { deckHeight, landmarkIndex, pointInRing, type Collider, type DeckSurface } from '../../landmarks/_kit/api';
import type { Trackside } from '../../trackside/types';
import { clearanceBounds, clearanceSpan, registry, type Clearance } from '../core/api';
import { maskEffect } from '../runtime/clearing';
import { fixturesNear, touchesFixture, type Fixture } from './fixtures';
import type { Band } from './types';

interface Hit { y: number; kind: string }
interface Roads { surfaceAt?(x: number, z: number, y?: number, out?: Hit): Hit | null; levelsAt?(x: number, z: number): number[] }
type Box = [number, number, number, number];
interface Solid { c: Collider; b: Box }

const NEVER = new Set(['water', 'footbridge']);
const TARMAC = new Set(['road', 'junction', 'parking']);

function boxOf(c: Collider): Box {
  if (c.shape === 'cylinder') return [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r];
  if (c.shape === 'box') { const r = Math.hypot(c.w, c.d) / 2; return [c.x - r, c.z - r, c.x + r, c.z + r]; }
  return ringBox(c.ring);
}
function ringBox(r: readonly (readonly [number, number])[]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
  return b;
}
const touches = (b: readonly number[], x: number, z: number, r: number) => x > b[0] - r && z > b[1] - r && x < b[2] + r && z < b[3] + r;
const overlap = (a: readonly number[], b: readonly number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
function inCollider(c: Collider, x: number, z: number, r: number) {
  if (c.shape === 'cylinder') return Math.hypot(x - c.x, z - c.z) < c.r + r;
  if (c.shape === 'box') {
    const a = c.rotY ?? 0, co = Math.cos(a), si = Math.sin(a), dx = x - c.x, dz = z - c.z;
    return Math.hypot(Math.max(0, Math.abs(dx * co - dz * si) - c.w / 2), Math.max(0, Math.abs(dx * si + dz * co) - c.d / 2)) <= r;
  }
  if (pointInRing(x, z, c.ring)) return true;
  if (r > 0) for (let i = 0, j = c.ring.length - 1; i < c.ring.length; j = i++) if (segDist(x, z, c.ring[j][0], c.ring[j][1], c.ring[i][0], c.ring[i][1]) < r) return true;
  return false;
}

export interface Spot { x: number; y: number; z: number; e: number; kind: string }

export class Site {
  readonly box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  private roads: Roads | undefined;
  private hit = {} as Hit;
  private f: Frame = makeFrame();
  private solids: Solid[] = [];
  private decks: { d: DeckSurface; b: Box }[] = [];
  private roofs: { ring: Collider & { shape: 'prism' }; b: Box }[] = [];
  private route: { x: number; y: number; z: number; lx: number; lz: number; l: number; r: number }[] = [];
  private props: { x: number; z: number; r: number; soft: boolean; wide: boolean }[] = [];
  private people: [number, number][] = [];
  private fixtures: Fixture[];
  private lamps: { x: number; y: number; z: number }[] | null = null;
  private masks: Exclusion[] = [];
  private hard: Exclusion[] = [];
  private clears: { c: Clearance; b: Box; soft: boolean; pole: boolean }[] = [];

  constructor(private ctx: WorldContext, readonly t: Track, readonly ts: Trackside | undefined, readonly s0: number, readonly s1: number, reach = 50, dressing?: THREE.Object3D) {
    this.roads = ctx.world.services.get('roads') as Roads | undefined;
    for (let s = s0; s <= s1 + 20; s += 20) {
      const p = t.pointAt(0, Math.min(s, s1), 0), b = this.box;
      b[0] = Math.min(b[0], p.x - reach); b[1] = Math.min(b[1], p.z - reach); b[2] = Math.max(b[2], p.x + reach); b[3] = Math.max(b[3], p.z + reach);
    }
    this.fixtures = fixturesNear(dressing, t, this.box, s0, s1);
    const B = this.box, cx = (B[0] + B[2]) / 2, cz = (B[1] + B[3]) / 2;
    const owners = new Set<string>();
    for (const m of landmarkIndex.near(cx, cz, Math.hypot(B[2] - B[0], B[3] - B[1]) / 2)) {
      owners.add(m.id);
      for (const c of m.colliders) {
        if (c.kind === 'camera' || c.y0 > 40 || c.y1 - c.y0 < 0.8) continue;
        const b = boxOf(c);
        if (overlap(b, B)) this.solids.push({ c, b });
      }
      for (const d of m.surfaces) { if (d.strip) continue; const b = ringBox(d.ring); if (overlap(b, B)) this.decks.push({ d, b }); }
      for (const sh of m.shelters ?? []) { const b = ringBox(sh.ring); if (overlap(b, B)) this.roofs.push({ ring: { shape: 'prism', ring: sh.ring, y0: sh.top - 1, y1: sh.top }, b }); }
    }
    for (const path of t.data.paths) {
      const step = Math.max(1, Math.round(2 / path.spacing));
      for (let i = 0; i < path.samples.length; i += step) {
        const q = path.samples[i];
        if (!q.solid || !touches(B, q.pos.x, q.pos.z, 20)) continue;
        const n = Math.hypot(q.left.x, q.left.z) || 1;
        this.route.push({ x: q.pos.x, y: q.pos.y, z: q.pos.z, lx: q.left.x / n, lz: q.left.z / n, l: q.halfWidth + q.shoulderL + q.runoffL, r: q.halfWidth + q.shoulderR + q.runoffR });
      }
    }
    for (const k of ts?.footprints ?? []) if (touches(B, k.x, k.z, k.r) && k.kind !== 'clutter') this.props.push({ x: k.x, z: k.z, r: k.r, soft: !k.kind && k.r === 4, wide: !k.kind });
    for (const k of ts?.edgeCover?.closures ?? []) if (touches(B, k.x, k.z, k.r)) this.props.push({ x: k.x, z: k.z, r: Math.min(k.r, 3), soft: false, wide: true });
    for (const a of ts?.spectators ?? []) for (const r of a.rows) for (const p of r.points) if (touches(B, p.x, p.z, 2)) this.people.push([p.x, p.z]);
    const seen = new Set<Exclusion>();
    for (const set of [ctx.world.masks, ctx.exclusions]) for (const e of set?.all() ?? []) {
      if (seen.has(e) || (!e.ring?.length && !e.corridor)) continue;
      seen.add(e);
      const b = e.bounds;
      if (!overlap([b.minX, b.minZ, b.maxX, b.maxZ], B) || !maskEffect(e).all) continue;
      // The route's own corridor and its verge bands only guard against oversized canopies.
      if (e.owner.startsWith('track:') && (e.flags?.includes('zone:drive') || (e.appliesTo.length === 1 && e.appliesTo[0] === 'vegetation'))) continue;
      (owners.has(e.owner) || e.flags?.includes('landmark') ? this.masks : this.hard).push(e);
    }
    for (const c of registry.clearances) {
      if (c.affects === 'understory' || c.affects === 'medians') continue;
      const b = clearanceBounds(c);
      if (!overlap(b, B)) continue;
      const size = Math.max(b[2] - b[0], b[3] - b[1]);
      // Small circles guard a pole or a lamp; sightlines to signs stay open.
      const pole = !!c.corridor && size < 9;
      const sign = !!c.polygon && c.margin === 0.2 && c.yMin !== undefined;
      this.clears.push({ c, b, pole, soft: !pole && !sign && c.headroom === undefined });
    }
  }

  frame(s: number) { return this.t.frameAt(0, s, this.f); }
  /** World point `e` metres outside the barrier. */
  at(s: number, side: number, e: number) {
    const f = this.frame(s), d = side > 0 ? f.L + e : -(f.R + e);
    return { x: f.x + f.fz * d, y: f.y + f.g * (side > 0 ? f.L : -f.R), z: f.z - f.fx * d };
  }

  /** Metres from the nearest route edge at about this height. */
  gap(x: number, y: number, z: number, up = 12) {
    let best = 99;
    for (const q of this.route) {
      const dx = x - q.x, dz = z - q.z;
      if (dx > 45 || dx < -45 || dz > 45 || dz < -45 || q.y < y - 6 || q.y > y + up) continue;
      const lat = dx * q.lx + dz * q.lz, along = Math.abs(dx * q.lz - dz * q.lx);
      const out = lat > 0 ? lat - q.l : -lat - q.r;
      const g = along < 1.5 ? out : Math.hypot(Math.max(out, 0), along - 1.5);
      if (g < best) best = g;
    }
    return best;
  }

  surface(x: number, z: number, y: number): Hit {
    const g = this.roads?.surfaceAt?.(x, z, y, this.hit);
    let gy = g ? g.y : this.ctx.world.groundHeight(x, z), kind = g ? g.kind : 'ground';
    for (const { d, b } of this.decks) {
      if (!touches(b, x, z, 0) || !pointInRing(x, z, d.ring)) continue;
      const h = deckHeight(d, x, z);
      if (h > gy - 0.2 && h < y + 1.5) { gy = h; kind = d.material === 'asphalt' ? 'road' : d.material === 'grass' ? 'grass' : d.material === 'water' ? 'water' : 'deck'; }
    }
    return { y: gy, kind };
  }

  solid(x: number, z: number, y0: number, y1: number, r: number) {
    for (const { c, b } of this.solids) if (c.y1 > y0 && c.y0 < y1 && touches(b, x, z, r) && inCollider(c, x, z, r)) return true;
    return false;
  }
  wall(x: number, z: number, y: number, r: number, h = 8) {
    return !!this.ts?.site?.inBuilding?.(x, z, r) || this.solid(x, z, y + 0.8, y + h, r);
  }
  busy(x: number, z: number, r: number, crowd = 1.2, through = false) {
    for (const k of this.props) {
      if (k.soft || (through && k.wide)) continue;
      if ((k.x - x) ** 2 + (k.z - z) ** 2 < ((through ? Math.min(k.r, 0.6) : k.r) + r) ** 2) return true;
    }
    for (const [px, pz] of this.people) if ((px - x) ** 2 + (pz - z) ** 2 < (r + crowd) ** 2) return true;
    return false;
  }
  private masked(x: number, y: number, z: number, claim: boolean) {
    for (const e of this.hard) if (inMask(e, x, z, y + 1)) return true;
    if (!claim) for (const e of this.masks) if (inMask(e, x, z, y + 1)) return true;
    return false;
  }
  private cleared(x: number, y: number, z: number, claim: boolean) {
    for (const k of this.clears) {
      if (!touches(k.b, x, z, 0) || (claim && k.soft)) continue;
      if (k.pole) {
        const L = k.c.corridor!, a = L[0], b = L[L.length - 1];
        if (segDist(x, z, a[0], a[a.length - 1], b[0], b[b.length - 1]) < Math.min(1.3, (k.c.halfWidth ?? 1) * 0.7)) return true;
        continue;
      }
      const sp = clearanceSpan(k.c, x, z, 0);
      if (sp && y + 6 > sp[0] && y < sp[1]) return true;
    }
    return false;
  }

  /** Ground a plant may stand on, ignoring neighbours. */
  ground(band: Band, s: number, e: number): Spot | null {
    const p = this.at(s, band.side, e);
    if (this.ts?.site?.waterAt?.(p.x, p.z) != null) return null;
    const { y, kind } = this.surface(p.x, p.z, p.y);
    if (NEVER.has(kind) || (!band.tarmac && TARMAC.has(kind))) return null;
    if (Math.abs(p.y - y) > (band.step ?? 1.5)) return null;
    return { x: p.x, y, z: p.z, e, kind };
  }

  /** Whether a trunk fits here. */
  fits(band: Band, q: Spot, h: number, wall: number, keep: number) {
    const { x, y, z } = q;
    if (this.gap(x, y, z, h) < keep) return false;
    if (this.wall(x, z, y, wall, Math.min(h, 10))) return false;
    if (this.roads?.levelsAt?.(x, z).some((v) => v > y + 2.5 && v < y + h + 2)) return false;
    for (const { ring, b } of this.roofs) if (ring.y1 > y + 1.5 && ring.y0 < y + h && touches(b, x, z, 1) && inCollider(ring, x, z, 1)) return false;
    // Crowns stay off gantry legs and leave flags in view.
    for (const f of this.fixtures) if (touchesFixture(f, x, z, f.h > 7 ? 5 : f.pole ? 2.5 : 1.2)) return false;
    return !this.busy(x, z, 0.8, 1.2, band.through) && !this.masked(x, y, z, !!band.claim) && !this.cleared(x, y, z, !!band.claim);
  }
  /** Whether no street lamp or floodlight hangs within `r` metres. */
  unlit(q: Spot, r: number) {
    if (!this.lamps) {
      this.lamps = [];
      for (const b of registeredLights().batches) for (const l of b) {
        const p = l.position;
        if ((l.preset === 'street' || l.preset === 'flood') && touches(this.box, p.x, p.z, 0)) this.lamps.push({ x: p.x, y: p.y, z: p.z });
      }
    }
    for (const l of this.lamps) if (l.y > q.y + 5 && l.y < q.y + 16 && (l.x - q.x) ** 2 + (l.z - q.z) ** 2 < r * r) return false;
    return true;
  }
  fitsLow(band: Band, q: Spot, r: number, keep: number) {
    const { x, y, z } = q;
    for (const f of this.fixtures) if (!f.pole && touchesFixture(f, x, z, 0.7)) return false;
    return this.gap(x, y, z, 4) >= keep && !this.wall(x, z, y, r, 2) && !this.busy(x, z, r * 0.6, 0.6, band.through) && !this.masked(x, y, z, !!band.claim);
  }
}
