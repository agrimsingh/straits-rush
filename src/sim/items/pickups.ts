import { absent, coinCap } from './kart-link';
import { DT, emit, type Ctx, type RS } from './ctx';
import { fillSlot, freeSlot } from './inventory';
import { sweep } from './motion';
import { rollColumn, type RollQuery, type Roller } from './odds';
import type { PickupState } from './types';

const CAMP_BINS = 10;

export class Pickups {
  readonly list: PickupState[];
  private rows = new Map<number, number>();
  private first = -1;
  private hiding: PickupState[] = [];
  private q: RollQuery = { place: 1, field: 1, gap: 0, time: 0, held: null, opening: false, camping: false, coinsFull: false, weakStreak: 0 };
  readonly rowCount: number;
  /** Per row: bounds and member indices. */
  private boxes: { x0: number; x1: number; z0: number; z1: number; ids: number[] }[] = [];

  constructor(private c: Ctx, on: boolean) {
    const spots = on ? c.course.pickups : [];
    this.list = spots.map((q) => ({ id: q.id, row: q.row, pos: { ...q.pos }, double: q.double, visible: true, respawn: 0 }));
    let best = Infinity;
    for (const q of spots) {
      if (!this.rows.has(q.row)) { this.rows.set(q.row, this.rows.size); this.boxes.push({ x0: q.pos.x, x1: q.pos.x, z0: q.pos.z, z1: q.pos.z, ids: [] }); }
      const b = this.boxes[this.rows.get(q.row)!];
      b.x0 = Math.min(b.x0, q.pos.x); b.x1 = Math.max(b.x1, q.pos.x); b.z0 = Math.min(b.z0, q.pos.z); b.z1 = Math.max(b.z1, q.pos.z);
      b.ids.push(q.id);
      let d = q.p - c.course.startP;
      if (d < 0 && c.course.closed) d += c.course.length;
      if (d >= 0 && d < best) { best = d; this.first = this.rows.get(q.row)!; }
    }
    this.rowCount = this.rows.size;
  }

  query(s: RS, row = -1): RollQuery {
    const c = this.c, O = c.T.odds, r = s.r, q = this.q;
    q.place = r.place; q.field = c.st.length; q.gap = r.gap; q.time = c.now;
    q.held = s.pub.slots[0].id ?? s.pub.slots[1].id;
    q.opening = s.picked === 0 && c.now < O.openingUntil && (row === this.first || row < 0) && this.first >= 0;
    q.camping = s.campSum > O.campSeconds;
    q.coinsFull = r.kart.coins >= coinCap(c.kt);
    q.weakStreak = s.weakStreak;
    const o = c.race.order;
    q.lead = o.length > 1 ? c.race.racers[o[1]].gap : 0;
    return q;
  }
  column(s: RS) { return rollColumn(this.c.T, this.c.rules.gapGain, this.query(s)); }

  respawn(): void {
    for (let i = this.hiding.length - 1; i >= 0; i--) {
      const p = this.hiding[i];
      if ((p.respawn -= DT) <= 0) {
        p.respawn = 0; p.visible = true;
        this.hiding[i] = this.hiding[this.hiding.length - 1];
        this.hiding.pop();
      }
    }
  }

  /** Track loitering before pickups, for human drivers only. */
  watch(s: RS): void {
    const O = this.c.T.odds, k = s.r.kart, e = s.r.entrant;
    if ((e.controller !== 'human' && !e.proxyHuman) || !this.rowCount || this.c.now < 6) return;
    if (this.c.now - s.campAt >= O.campWindow / CAMP_BINS) {
      s.campAt = this.c.now;
      s.campBin = (s.campBin + 1) % CAMP_BINS;
      s.campSum -= s.camp[s.campBin];
      s.camp[s.campBin] = 0;
    }
    if (k.speed < O.campSpeedFrac * this.c.V && s.stun <= 0 && s.protect <= 0 && !absent(k) && k.ghostTime <= 0) {
      s.camp[s.campBin] += DT; s.campSum += DT;
    }
  }

  collect(s: RS, roller: Roller, weak: readonly string[]): void {
    const k = s.r.kart, reach = this.c.T.pickup.radius + 1.5;
    for (let j = 0; j < this.boxes.length; j++) {
      const b = this.boxes[j];
      if (k.pos.x < b.x0 - reach || k.pos.x > b.x1 + reach || k.pos.z < b.z0 - reach || k.pos.z > b.z1 + reach) continue;
      if (!(s.pub.slots[1].id && s.pub.slots[0].id)) this.collectNear(s, j, roller, weak);
    }
  }

  private collectNear(s: RS, row: number, roller: Roller, weak: readonly string[]): void {
    const c = this.c, P = c.T.pickup, k = s.r.kart, spots = c.course.pickups;
    for (const i of this.boxes[row].ids) {
      const p = this.list[i];
      if (Math.abs(p.pos.y - 1 - k.pos.y) > P.height) continue;
      if (sweep(p.pos.x - s.ox, p.pos.z - s.oz, s.ox - k.pos.x, s.oz - k.pos.z, P.radius) < 0) continue;
      if (absent(k)) return;
      if (row === s.lastRow && c.now - s.lastRowAt < P.lockout) return;
      // One lap-sized bucket around the row, so idling on the spot cannot reset it.
      const L = c.course.length;
      const lap = c.course.closed ? Math.round((s.r.dist + c.course.delta(s.r.loc.p, spots[i].p) - spots[i].p) / L) : 0;
      if (s.rowLap[row] !== lap) { s.rowLap[row] = lap; s.rowCount[row] = 0; }
      s.lastRow = row; s.lastRowAt = c.now;
      const n = Math.min(p.double ? 2 : 1, P.perRowPerLap - s.rowCount[row]);
      let got = 0;
      const mark = c.events.length;
      for (let j = 0; j < n; j++) {
        const slot = freeSlot(s);
        if (slot < 0) break;
        const id = roller.roll(this.query(s, row), c.rng);
        if (!id) break;
        const base = Math.max(0, c.rules.rollTime);
        const t = base > 0 && got > 0 ? base + P.reserveExtra : base;
        fillSlot(s.pub.slots[slot], id, t);
        if (slot === 0) s.moveWait = 0;
        s.picked++; s.rowCount[row]++; got++;
        s.weakStreak = weak.includes(id) ? s.weakStreak + 1 : 0;
        emit(c, t > 0 ? 'rollStart' : 'granted', s.id, id, k.pos, slot, -1, p.id);
      }
      if (got) {
        emit(c, 'pickup', s.id, null, p.pos, got, -1, p.id);
        c.events.splice(mark, 0, c.events.pop()!);
        if (p.visible) { p.visible = false; this.hiding.push(p); }
        p.respawn = P.hide;
      }
      return;
    }
  }
}
