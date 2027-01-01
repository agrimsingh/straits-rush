// Turns poles and signs into placed parts, lamps and sign faces.
import { wrapAngle } from '../../kit/geom';
import { keepPole, keepSign } from '../select';
import type { TileCtx } from '../../kit/layer';
import { resolve } from '../draw';
import type { Clearing } from '../draw-signs';
import { A_AMBER, A_BEACON, A_COUNT, A_GREEN, A_RED, A_SPILL, A_STOP, A_WAIT, A_WALK, G_BLOCK, G_DIGIT, G_GLOBE, G_MAN_STOP, G_MAN_WALK, type FaceOut, type Lamp } from '../lamps';
import type { Head, Pole } from '../layout';
import { abbreviate, namePlate, type Plate } from '../legend';
import { wx, wz } from '../shape';
import type { Sign } from '../signs';
import { blockedAt, liftOver, replaced, seatY } from '../site';
import { groundAt } from '../race-route';
import { onRace, rich, sightline } from '../stretch';
import { BEACON_H, H_ARM, H_LENS, H_OFF, H_PITCH, NECK, postRadius, W_HALF, W_OFF } from './parts';

/** One placed part. Parts of one object share `g`. */
export interface Placed { k: string; x: number; y: number; z: number; h: number; s: number; g: number; big?: boolean }

const q = (v: number, step = 0.05) => +(Math.round(v / step) * step).toFixed(2);
const HEAD_Y = 3.15, WALK_Y = 2.95, MAST_K = 1.4, RACE_K = 1.6, POLE_H = 3.75;

export class Assembly {
  parts: Placed[] = [];
  private g = 0;
  private rich: boolean;
  constructor(readonly ctx: TileCtx, readonly lamps: Lamp[], readonly faces: FaceOut[], readonly clearing: Clearing[]) { this.rich = rich(ctx.quality); }
  private put(k: string, x: number, y: number, z: number, h: number, s = 1, big = false) { this.parts.push(big ? { k, x, y, z, h, s, g: this.g, big } : { k, x, y, z, h, s, g: this.g }); }
  private lamp(x: number, y: number, z: number, h: number, r: number, slot: number, aspect: number, glyph: number, phase = 0) { this.lamps.push({ x, y, z, heading: h, r, slot, aspect, glyph, phase }); }
  private face(p: Plate, x: number, y: number, z: number, h: number, hero: 1 | 2 = 1) { this.faces.push({ face: p.face, x, y, z, h, w: p.w, t: p.h, s: p.shape, g: p.face.k === 'vms' ? 2 : 0.3, hero }); }

  /** Detail added over geometry that stays in the tile mesh. */
  extra(k: string, x: number, y: number, z: number, h: number) { this.g++; this.put(k, x, y, z, h, 1, true); }

  private head(h: Head, x: number, y: number, z: number, k = 1, flat = false) {
    const at = (dx: number, dy: number, r: number, a: number, g: number, ph = 0) => this.lamp(x + wx(h.heading, dx * k, -0.004), y + dy * k, z + wz(h.heading, dx * k, -0.004), h.heading, r * k, h.slot, a, g, ph);
    if (h.kind === 'walk') {
      this.put('walk', x, y, z, h.heading);
      at(0, W_HALF, 0.135, A_STOP, G_MAN_STOP, 2); at(0, -W_HALF, 0.135, A_WALK, G_MAN_WALK);
      // countdown digits share the upper aspect; local -X is the viewer's right
      at(0.058, W_HALF, 0.1, A_COUNT, G_DIGIT, 1); at(-0.058, W_HALF, 0.1, A_COUNT, G_DIGIT, 0);
      return;
    }
    this.put(flat ? 'hhead' : 'head', x, y, z, h.heading, k, flat);
    // Singapore horizontal heads carry red on the right.
    [A_RED, A_AMBER, A_GREEN].forEach((a, i) => { const o = (1 - i) * H_PITCH; at(flat ? -o : 0, flat ? 0 : o, H_LENS, a, h.glyph); });
    // faked pool of coloured light on the ground in front of the head
    if (this.rich && h.kind === 'main' && !h.secondary) this.lamp(x + wx(h.heading, 0, -1.5), this.ground + 0.12, z + wz(h.heading, 0, -1.5), h.heading, flat ? 4.5 : 3.2, h.slot, A_SPILL, G_BLOCK);
  }
  private ground = 0;

  private blade(p: Plate, x: number, y: number, z: number, bh: number, r: number, hero: 1 | 2) {
    const off = -(p.w / 2 + r + 0.06), cx = x + wx(bh, off, 0), cz = z + wz(bh, off, 0);
    this.put(`blade:${p.w.toFixed(2)}:${p.h.toFixed(2)}`, cx, y, cz, bh);
    this.put(`mount:${p.h.toFixed(2)}:${r}`, x, y, z, bh);
    for (const h of [bh, bh + Math.PI]) this.face(p, cx + wx(h, 0, -0.019), y, cz + wz(h, 0, -0.019), h, hero);
  }

  pole(p: Pole) {
    const r = resolve(this.ctx, p);
    if (!r || !keepPole(this.ctx, p, r)) return;
    this.g++;
    const { x, y, z } = r, M = r.mast ? p.mast : undefined;
    if (p.kind === 'beacon') {
      this.put('beacon', x, y, z, 0);
      this.lamp(x, y + BEACON_H + 0.05 + 0.17 * 0.9, z, 0, 0.17, 0, A_BEACON, G_GLOBE, p.phase);
      return;
    }
    const vehicles = p.heads.filter((h) => h.kind !== 'walk');
    this.ground = p.roadY;
    if (M) {
      const len = Math.hypot(M.x - x, M.z - z) || 1, ux = (M.x - x) / len, uz = (M.z - z) / len;
      const cy = M.y + (r.lift ?? 0) + 0.45;
      // High tiers: a second head over the next lane. Beside a street name the arm reaches one head further.
      const again = this.rich && p.at ? M.heads.find((q) => q.kind === 'main') : undefined;
      const ext = again && p.street && len < 12 && liftOver(this.ctx.clear, M.x, M.z, M.x + ux * 2.5, M.z + uz * 2.5, cy - 0.5, cy + 0.5, 0) === 0 ? 2 : 0;
      // local +X of the arm points along (ux, uz)
      const ah = Math.atan2(-uz, ux);
      this.put(`column:${Math.ceil((cy - NECK - y) * 4) / 4}`, x, y, z, ah, 1, true);
      this.put(`arm:${Math.ceil((len + ext + 0.5) * 2) / 2}`, x, cy, z, ah, 1, true);
      // keep trunks off the column and out of the bend
      this.clearing.push({ corridor: [[x, z], [x + ux * 2, z + uz * 2]], halfWidth: 1.8, affects: 'trees', yMin: y - 2, yMax: cy + 2 });
      // Several heads hang side by side along the arm, keeping their left-to-right order.
      const h0 = M.heads[0].heading, dir = wx(h0, -1, 0) * ux + wz(h0, -1, 0) * uz >= 0 ? 1 : -1;
      // Heads over a race are drawn larger so they read through the wide chase lens.
      const k = p.at ? RACE_K : MAST_K, pitch = 1.25 * k;
      [...M.heads].sort((a, b) => (b.shift - a.shift) * dir).forEach((h, i) => {
        const d = len - i * pitch;
        this.head(h, x + ux * d + wx(h.heading, 0, -H_ARM * k), cy, z + uz * d + wz(h.heading, 0, -H_ARM * k), k, true);
      });
      if (again && ext) this.head({ ...again, secondary: true }, x + ux * (len + ext) + wx(h0, 0, -H_ARM * k), cy, z + uz * (len + ext) + wz(h0, 0, -H_ARM * k), k, true);
      if (p.at) this.armExtras(p, x, y, z, cy, ux, uz, len - M.heads.length * pitch + 0.3, h0, p.street ? undefined : again);
    } else this.put(`pole:${vehicles.length ? POLE_H : 3.45}:0.085`, x, y, z, p.heads[0]?.heading ?? 0);
    for (const h of p.heads) {
      if (r.moved && (h.kind === 'walk' || h.secondary)) continue;
      const walk = h.kind === 'walk';
      let dy = walk ? WALK_Y : HEAD_Y;
      if (walk && vehicles.some((o) => Math.abs(wrapAngle(o.heading - h.heading)) < 2.0)) dy = HEAD_Y - 1.05;
      const off = (walk ? W_OFF : H_OFF) + (M ? 0.08 : 0), lx = -h.shift * 0.9;
      // High tiers draw heads beside a race slightly larger.
      const k = this.rich && p.at && !walk ? 1.2 : 1, o = off + (k - 1) * 0.2;
      this.head(h, x + wx(h.heading, lx, -o), y + dy, z + wz(h.heading, lx, -o), k);
    }
    if (!r.moved) for (const b of p.buttons) {
      this.put('button', x, y + 1.1, z, b.heading);
      this.lamp(x + wx(b.heading, 0, -0.18), y + 1.17, z + wz(b.heading, 0, -0.18), b.heading, 0.03, b.slot, A_WAIT, G_BLOCK);
    }
    // cross-street name above the heads
    const main = p.street && !M && (!r.moved || (this.rich && p.at)) ? p.heads.find((h) => h.kind === 'main' && !h.secondary) : undefined;
    if (main && (this.ctx.clear.empty || !blockedAt(this.ctx.clear, r, POLE_H + 0.9))) {
      this.put('post:0.85:0.04:0', x, y + POLE_H - 0.05, z, 0);
      this.blade(namePlate(abbreviate(p.street!)), x, y + POLE_H + 0.5, z, main.heading, 0.04, 2);
    }
  }

  /**
   * Street name board on a race mast. The high tiers add a second head over the inner lanes, a
   * framed board, cameras, a junction box and the controller cabinet.
   */
  private armExtras(p: Pole, x: number, y: number, z: number, cy: number, ux: number, uz: number, room: number, h: number, again?: Head) {
    const along = (d: number, o = 0): [number, number] => [x + ux * d + wx(h, 0, o), z + uz * d + wz(h, 0, o)];
    if (again && room > 5.4) { const [hx, hz] = along(Math.max(4.2, room - 1.4), -H_ARM * RACE_K); this.head({ ...again, secondary: true }, hx, cy, hz, RACE_K, true); }
    if (p.street && room > 4.6) {
      const n = namePlate(abbreviate(p.street)), k = Math.min(2.4, (room - 2.2) / n.w), b = { ...n, w: q(n.w * k, 0.1), h: q(n.h * k, 0.05) };
      const d = room - b.w / 2, [bx, bz] = along(d), [fx, fz] = along(d, -0.185);
      this.put(`board:${b.w}:${b.h}`, bx, cy, bz, h, 1, true);
      this.face(b, fx, cy, fz, h, 2);
    }
    if (!this.rich) return;
    const [ex, ez] = along(2.4);
    this.put('eye', ex, cy + 0.05, ez, h, 1.6, true);
    const [cx, cz] = along(3.3);
    this.put('eye', cx, cy + 0.05, cz, h + Math.PI, 1.4, true);
    this.put('jbox', x, y + 2.2, z, h + Math.PI, 1.2);
    for (const [a, o] of [[-1.6, 0.4], [-1.4, 1.6], [0, 2.2], [0, -2.2], [-2.4, 0]]) {
      const c = groundAt(this.ctx.city, this.ctx.clear, x + ux * a + wx(h, 0, o), z + uz * a + wz(h, 0, o), p.roadY, 2, 0.8);
      if (c) { this.put('cabinet', c.x, c.y, c.z, h, 1.2); break; }
    }
  }

  sign(s: Sign) {
    const { clear, city } = this.ctx, fit = s.fit!, hero = fit.city && !(fit.race && this.rich) ? 2 : 1;
    const twin = fit.mount === 'twin', gapY = 0.08;
    const total = s.plates.reduce((a, p) => a + p.h + gapY, 0);
    const bladeH = fit.blade ? fit.blade.plate.h + 0.25 : 0;
    const H = s.kind === 'camera' ? 4.2 : s.base + total + (s.plates.length ? 0 : bladeH);
    if (!clear.empty && !fit.race) {
      const e = city.edge(s.edge), st = city.data.structures[e.structure];
      if (replaced(clear, e) || (s.geo && clear.isReplaced(s.geo)) || (st && clear.skipped(st)) || blockedAt(clear, s, H, twin ? 1.2 : 0.4) || (!fit.city && onRace(clear, s.x, s.z, s.y, 0.8))) return;
    }
    if (!keepSign(this.ctx, s)) return;
    this.g++;
    const y = seatY(city, clear, s), { x, z, face } = s;
    if (s.kind === 'camera') { this.put('camera', x, y, z, face); return; }
    const w = Math.max(0.6, ...s.plates.map((p) => p.w));
    const r = postRadius(twin, w), gap = r + 0.06;
    for (const o of twin ? [-w * 0.3, w * 0.3] : [0]) {
      const px = x + wx(face, o, 0), pz = z + wz(face, o, 0);
      this.put(`post:${q(H - (s.plates.length ? 0.15 : 0), 0.1)}:${r}`, px, y, pz, face);
    }
    let top = y + s.base + total;
    for (const p of s.plates) {
      const cy = top - p.h / 2, fx = x + wx(face, 0, -gap), fz = z + wz(face, 0, -gap);
      this.put(`back:${p.shape}:${p.w.toFixed(2)}:${p.h.toFixed(2)}:${twin ? 2 : 1}:${gap.toFixed(2)}`, fx, cy, fz, face);
      this.face(p, fx, cy, fz, face, hero);
      top -= p.h + gapY;
    }
    if (fit.blade) {
      const b = fit.blade, by = y + (s.plates.length ? s.base - 0.35 : s.base + b.plate.h / 2);
      this.blade(b.plate, x, by, z, b.dir === 1 ? b.face : b.face + Math.PI, r, hero);
    }
    if (twin && fit.city) this.clearing.push(sightline((a, d) => [x + wx(face, a, d), z + wz(face, a, d)], -w / 2, w / 2, 0, -16, 2, y - 2, y + H + 2, w / 2));
    // Keep trunks off hand-placed posts.
    else if (!fit.city) this.clearing.push({ corridor: [[x - 0.3, z], [x + 0.3, z]], halfWidth: twin ? w / 2 + 0.5 : 1.0, affects: 'trees', yMin: y - 2, yMax: y + H });
  }
}
