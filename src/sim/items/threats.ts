import { gapAhead } from './behaviors/seeker';
import { emit, headingTo, solid, wrap, type Ctx, type Ent, type RS } from './ctx';
import type { EntityKind, ItemFamily, Threat } from './types';

const known = (s: RS, key: number) => s.threatKeys.indexOf(key) >= 0;

function raise(c: Ctx, s: RS, key: number, item: ItemFamily, kind: EntityKind | 'kart', from: number, eta: number, horizon: number, x: number, z: number, dist: number): void {
  const seen = known(s, key);
  if (eta > horizon * (seen ? c.T.threats.keep : 1)) return;
  const list = s.pub.threats;
  const i = list.length;
  const t: Threat = s.threatPool[i] ?? (s.threatPool[i] = { entity: -1, item, kind, from, eta: 0, distance: 0, bearing: 0 });
  const k = s.r.kart;
  t.entity = kind === 'kart' ? -1 : key;
  t.item = item; t.kind = kind; t.from = from; t.eta = Math.max(0, eta); t.distance = dist;
  t.bearing = wrap(headingTo(x - k.pos.x, z - k.pos.z) - k.heading);
  list.push(t);
  s.nextKeys.push(key);
  if (!seen) emit(c, 'threat', s.id, item, k.pos, t.eta, from, t.entity);
}

const byEta = (a: Threat, b: Threat) => a.eta - b.eta || a.entity - b.entity;

function scan(c: Ctx, s: RS, e: Ent): void {
  const H = c.T.threats, k = s.r.kart;
  const dx = e.pos.x - k.pos.x, dz = e.pos.z - k.pos.z;
  const add = (eta: number, h: number, d = Math.hypot(dx, dz)) => raise(c, s, e.id, e.item, e.kind, e.owner, eta, h, e.pos.x, e.pos.z, d);
  switch (e.kind) {
    case 'seeker':
      if (e.target === s.id) {
        const d = e.phase === 'track' ? Math.max(0, gapAhead(c, e, s.r.loc.p)) : Math.hypot(dx, dz);
        // Warn from launch, however slowly the kite is closing.
        add(d / Math.max(0.4 * c.V, e.x.speed - Math.max(0, k.speed)), H.seeker, d);
      }
      return;
    case 'hunter':
      if (e.target === s.id && (e.phase === 'track' || e.phase === 'windup')) {
        if (e.phase === 'windup') add(e.x.len - e.x.t, Infinity);
        else {
          const d = Math.max(0, gapAhead(c, e, s.r.loc.p, 80));
          add(Math.max(0, d - c.T.hunter.lockRange * c.race.speedClass.scale) / Math.max(4, e.x.speed - k.speed) + c.T.hunter.windup, H.hunter, d);
        }
      }
      return;
    case 'tether':
      if (e.target === s.id && e.phase === 'fly') add(Math.hypot(dx, dz) / Math.max(4, e.x.speed - k.speed), H.tether);
      return;
    case 'burst':
      return;
    case 'shot':
    case 'trap':
    case 'blast': {
      if (Math.abs(dx) > 120 || Math.abs(dz) > 120) return;
      if (e.owner === s.id && e.age < e.x.grace) return;
      if (e.phase === 'lob') {
        if (!e.landing) return;
        const lx = e.landing.x - k.pos.x, lz = e.landing.z - k.pos.z;
        const vx = -k.vel.x, vz = -k.vel.z, v2 = vx * vx + vz * vz;
        const t = v2 > 1 ? Math.max(0, -(lx * vx + lz * vz) / v2) : 0;
        const wide = e.kind === 'blast';
        if (Math.hypot(lx + vx * t, lz + vz * t) < (wide ? c.T.blast.outer : e.radius + c.T.body.kartRadius + H.trapPad)) add(Math.max(t, e.x.len - e.x.t), wide ? H.blast : H.trap);
        return;
      }
      if (Math.abs(e.pos.y - e.x.lift - k.pos.y) > 5) return;
      const blast = e.kind === 'blast';
      const rvx = e.vel.x - k.vel.x, rvz = e.vel.z - k.vel.z, v2 = rvx * rvx + rvz * rvz;
      const t = v2 > 1 ? -(dx * rvx + dz * rvz) / v2 : -1;
      const r = blast ? c.T.blast.outer : e.radius + c.T.body.kartRadius + (e.kind === 'shot' ? H.shotPad : H.trapPad);
      if (blast) {
        const left = e.x.len - e.x.t, u = Math.min(left, Math.max(0, t));
        if (Math.hypot(dx + rvx * u, dz + rvz * u) < r) add(t >= 0 ? Math.min(t, left) : left, H.blast);
      } else if (t >= 0 && Math.hypot(dx + rvx * t, dz + rvz * t) < r) add(t, e.kind === 'shot' ? H.shot : H.trap);
      return;
    }
    default: {
      const never: never = e.kind;
      return never;
    }
  }
}

export function stepThreats(c: Ctx): void {
  const H = c.T.threats;
  for (const s of c.st) {
    // Each racer rescans in turn; HUD warnings and AI do not need every tick.
    if ((c.race.tick + s.id) % H.everyTicks !== 0) continue;
    const list = s.pub.threats;
    if (!c.ents.length && !c.rushing.length && !s.threatKeys.length && !list.length) continue;
    list.length = 0;
    s.nextKeys.length = 0;
    if (solid(s) && !s.fx.invincible) {
      for (let i = 0; i < c.ents.length; i++) if (!c.ents[i].x.dead) scan(c, s, c.ents[i]);
      for (const o of c.rushing) {
        if (o === s) continue;
        const a = o.r.kart, k = s.r.kart, d = Math.hypot(a.pos.x - k.pos.x, a.pos.z - k.pos.z);
        if (d > H.kartRange * c.race.speedClass.scale || Math.abs(a.pos.y - k.pos.y) > 4) continue;
        const close = ((a.vel.x - k.vel.x) * (k.pos.x - a.pos.x) + (a.vel.z - k.vel.z) * (k.pos.z - a.pos.z)) / (d || 1);
        if (close > 0.5 || known(s, -1 - o.id)) raise(c, s, -1 - o.id, 'showtime', 'kart', o.id, d / Math.max(3, close), H.kart, a.pos.x, a.pos.z, d);
      }
      if (list.length > 1) list.sort(byEta);
      // Keep pooled objects paired with their slots after sorting.
      for (let i = 0; i < list.length; i++) s.threatPool[i] = list[i];
      if (list.length > H.max) list.length = H.max;
    }
    const tmp = s.threatKeys; s.threatKeys = s.nextKeys; s.nextKeys = tmp;
  }
}
