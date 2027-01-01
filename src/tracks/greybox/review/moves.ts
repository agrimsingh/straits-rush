// Review scenarios for boost pads, slipstream and the traversal moves.
import { createBot, createMoveBot, headingOf, tuning, withMoves, type KartInput, type MoveBotOptions } from '../../../sim/kart';
import type { TrackFeature } from '../layout/types';
import { after, clean, cleanish, ev, is, solo, straights, top, type Check, type Scenario } from './common';
import { clamp, follow, input, steerTo, type Course, type Driver } from './course';

const spent = (name: string, mode: string, secs: number): Check => ({ name, find: (o) => ((o.modeTime[mode] ?? 0) >= secs ? 0 : null) });

function mover(c: Course, o: MoveBotOptions = {}): Driver {
  const b = createMoveBot(o);
  return (k) => b.drive(k, c.world);
}

/** Plain line follower that can still glide. */
function follower(c: Course, off: (s: number) => number): Driver {
  const b = withMoves(
    {
      opts: {},
      drive: (k) => {
        const p = c.probe(k.pos);
        const look = 6 + Math.max(0, k.speed) * 0.45;
        return input({ steer: follow(c, k, off(p.s + look), look) });
      },
    },
    { tricks: false },
  );
  return (k) => b.drive(k, c.world);
}

const within = (c: Course, f: TrackFeature, s: number, pad = 15) => {
  const d = c.delta(f.s0, s);
  return d > -pad && d < c.span(f) + pad;
};

const pad1 = ev('pad boost', is('boostStart', 'pad'));
const wake = ev('enter wake', is('draftStart'));
const glide = ev('glide', is('glideStart'));
const rail = ev('rail', is('railStart'));
const ride = ev('wall ride', is('wallRideStart'));
const splash = ev('splash', is('splash'));
const jump = ev('charge jump', (e) => e.type === 'hop' && e.source === 'none' && e.level >= 1);
const charge2 = ev('charge tier 2', (e) => e.type === 'chargeLevel' && e.level === 2);

/** Entry end and axis of each rail, in the driving direction. */
function railEntries(c: Course) {
  const w = c.world;
  if (!w.railAt) return [];
  return c.track.layout.rails.flatMap((r) => {
    const a = w.railAt!(r.id, 0);
    const b = a && w.railAt!(r.id, a.length);
    if (!a || !b) return [];
    const pa = c.probe(a.pos), pb = c.probe(b.pos);
    const fwd = c.delta(pa.s, pb.s) > 0;
    const st = fwd ? a : b, p = fwd ? pa : pb, sg = fwd ? 1 : -1;
    const o = c.track.layout.rails.find((x) => x.id !== r.id);
    const near = o && w.railAt!(o.id, 0);
    const side = near ? Math.sign(c.probe(near.pos).offset - p.offset) : 0;
    return [{ id: r.id, s: p.s, off: p.offset, x: st.pos.x, z: st.pos.z, h: headingOf(st.dir.x * sg, st.dir.z * sg), len: a.length, side }];
  });
}

export const MOVE_SCENARIOS: Scenario[] = [
  {
    id: 'boost-pad',
    about: 'Line up and run over a boost pad',
    *plans(c) {
      const pads = c.track.layout.pads
        .filter((p) => p.kind === 'boostPad')
        .map((p) => ({ id: p.id, ...pick(c.probe(p)) }))
        .filter((p) => Math.abs(p.off) < c.sample(p.s).halfWidth);
      const feats = c.features('boostPad');
      const named = (p: (typeof pads)[number]) => feats.find((f) => within(c, f, p.s));
      pads.sort((a, b) => +!!named(b) - +!!named(a));
      for (const p of pads.slice(0, 3)) {
        const next = pads.find((q) => q !== p && c.delta(p.s, q.s) > 0 && c.delta(p.s, q.s) < 140);
        const off = (s: number) => (next && c.delta(p.s, s) > 8 ? next.off : p.off);
        for (const [lead, side] of [[60, 4], [45, -4], [70, 0]] as const) yield solo(named(p)?.id ?? p.id, 6, c.pose(p.s - lead, p.off * 0.5 + side), top(), follower(c, off));
      }
    },
    checks: [pad1, ...cleanish],
    still: [0, 0.3],
  },
  {
    id: 'slipstream',
    about: 'Tuck into a wake, charge the slipstream and pass',
    *plans(c) {
      for (const st of straights(c, 200))
        for (const [gap, pace, lane] of [[11, 0.95, 0], [9, 0.97, -2], [12, 0.92, 2], [8, 0.95, 2]] as const) {
          let out = -1;
          const side = lane > 0 ? -1 : 1;
          const me: Driver = (k, t, ks) => {
            const lead = ks[1];
            const lo = c.probe(lead.pos).offset;
            if (out < 0 && k.boosts?.some((b) => b.source === 'draft')) out = t;
            else if (out < 0 && k.boostSource === 'draft' && k.boostTime > 0) out = t;
            if (out >= 0) return input({ steer: follow(c, k, lo + side * 3.5) });
            // Swing in from the side first so the entry into the wake is visible.
            const d = c.delta(c.probe(k.pos).s, c.probe(lead.pos).s);
            const want = t < 1 ? lo + side * 3.2 : lo;
            return input({ throttle: clamp(pace + (d - 7) * 0.05, 0.8, 1), steer: follow(c, k, want) });
          };
          yield {
            where: st.id,
            duration: 8,
            karts: [
              { pose: c.pose(st.s, lane + side * 3.2), speed: top() * pace, drive: me },
              { pose: c.pose(st.s + gap, lane), speed: top() * pace, drive: (k) => input({ throttle: pace, steer: follow(c, k, lane) }) },
            ],
          };
        }
    },
    checks: [wake, after('slipstream boost', wake, is('boostStart', 'draft')), ...cleanish, { name: 'no bump', find: (o) => (o.events.some(is('bump')) ? null : 0) }],
    still: [1, -0.5],
  },
  {
    id: 'glide',
    about: 'Launch off a glide pad, weave and land',
    *plans(c) {
      const spots = c.features('glide').map((f) => ({ id: f.id, s: f.s0 }));
      if (!spots.length) for (const p of c.track.layout.pads) if (p.kind === 'glidePad') spots.push({ id: p.id, s: c.probe(p).s });
      for (const sp of spots)
        for (const [lead, weave, secs] of [[60, 0.7, 8], [35, 0.4, 9], [50, 0, 10], [25, 0.5, 10]] as const) {
          const base = follower(c, () => 0);
          let t0 = -1;
          yield solo(sp.id, secs, c.pose(sp.s - lead), top(), (k, t, ks) => {
            const i: KartInput = { ...base(k, t, ks) };
            if (k.mode === 'glide') {
              if (t0 < 0) t0 = t;
              const u = t - t0;
              if (u > 0.05 && u < 0.1 && k.trickWindow > 0) i.drift = true;
              if (weave && u > 0.6 && u < 3.0) {
                i.steer = clamp(i.steer + weave * Math.sin(((u - 0.6) / 2.4) * Math.PI * 2));
                i.pitch = 0.4 * Math.sin(((u - 0.6) / 2.4) * Math.PI);
              }
            }
            return i;
          });
        }
    },
    checks: [glide, spent('sustained glide', 'glide', 1.5), after('land', glide, (e) => e.type === 'glideEnd' && e.level === 0), ...clean],
    still: [0, 1.6],
  },
  {
    id: 'rail',
    about: 'Ride a rail, hop to its neighbour and boost off',
    *plans(c) {
      const feats = c.features('rail');
      for (const variant of ['hop', 'ride'])
        for (const r of railEntries(c)) {
          if (variant === 'hop' && !r.side) continue;
          const id = feats.find((f) => within(c, f, r.s, 30))?.id ?? `rail-${r.id}`;
          for (const lead of [40, 55, 30]) {
            let on = -1, hopped = -1;
            const fx = -Math.sin(r.h), fz = -Math.cos(r.h);
            const secs = Math.min(10, Math.max(7, Math.ceil(lead / top() + r.len / top() + 1.5)));
            yield solo(id, secs, c.pose(r.s - lead, r.off), top(), (k, t) => {
              if (k.mode === 'rail') {
                if (on < 0) on = t;
                // One side hop, onto the neighbour, once the first tier is charged.
                if (variant === 'hop' && hopped < 0 && t - on > 1.3 && !k.prevDrift) hopped = t;
                if (hopped >= 0 && t - hopped < 0.15) return input({ steer: r.side, drift: true });
                return input({ steer: Math.abs(k.yawRate) > 0.1 ? Math.sign(k.yawRate) * 0.6 : 0 });
              }
              if (on >= 0) return k.mode === 'air' ? input({}) : input({ steer: follow(c, k) });
              const d = (r.x - k.pos.x) * fx + (r.z - k.pos.z) * fz;
              if (d < -8) return input({ steer: follow(c, k) });
              const back = d - clamp(k.speed * 0.45, 8, 16);
              return input({ steer: steerTo(k, r.x - fx * back, r.z - fz * back) });
            });
          }
        }
    },
    checks: [rail, spent('sustained ride', 'rail', 1.5), after('rail boost', rail, is('boostStart', 'rail')), ...clean],
    prefer: [ev('switch rails', is('railStart'), 1)],
    still: [0, 1.0],
  },
  {
    id: 'wall-ride',
    about: 'Take off onto a rideable wall and jump clear with a boost',
    *plans(c) {
      const feats = c.features('wallRide');
      const spots = feats.length
        ? feats.map((f) => ({ id: f.id, s: f.s0, off: c.probe(f.approach).offset }))
        : c.track.layout.walls.filter((w) => w.rideable && w.points.length).map((w) => ({ id: w.id, s: c.probe(w.points[0]).s, off: 0 }));
      for (const sp of spots)
        for (const [back, lane] of [[90, 1], [110, 0.5], [80, 0], [130, 0], [70, 1], [100, 0]] as const) {
          const q = c.sample(sp.s - back);
          const off = clamp(sp.off * lane, 2 - q.halfWidth, q.halfWidth - 2);
          yield solo(sp.id, Math.min(10, Math.ceil(back / top() + 5)), c.pose(sp.s - back, off), top(), mover(c, { walls: true, drift: false }));
        }
    },
    checks: [ride, spent('sustained ride', 'wall', 0.5), after('wall boost', ride, is('boostStart', 'wall')), ...clean],
    prefer: [ev('chain to a second wall', is('wallRideStart'), 1)],
    still: [0, 0.6],
  },
  {
    id: 'water',
    about: 'Splash into the water and slide through turns',
    *plans(c) {
      const spots = c.features('water').map((f) => ({ id: f.id, s: f.s0, len: c.span(f) }));
      if (!spots.length) for (const [s, len] of c.runs((q) => q.surface === 'water', 40).slice(0, 2)) spots.push({ id: `s=${Math.round(s)}`, s, len });
      for (const sp of spots)
        for (const [amp, drift] of [[0.5, true], [0.3, true], [0.7, true], [0.5, false], [0.3, false]] as const) {
          const b = createBot({ drift, lane: 0 });
          let began = -1;
          yield solo(sp.id, 9, c.pose(sp.s - 35), top(), (k, t) => {
            if (c.delta(sp.s, c.probe(k.pos).s) > sp.len - 20) return b.drive(k, c.world);
            if (began < 0 && k.onWater) began = t;
            const amp0 = amp * c.probe(k.pos).halfWidth;
            if (began < 0) return input({ steer: follow(c, k, -amp0 * 0.6) });
            const u = t - began;
            const steer = follow(c, k, -amp0 * Math.cos(u * 1.3), 6 + k.speed * 0.35);
            // A held drift through the first turn.
            const drifting = drift && u > 0.3 && u < 1.7;
            return input({ drift: drifting, steer: drifting ? (u < 0.7 ? 0.9 : clamp((steer - 0.1) * 2.5)) : steer });
          });
        }
    },
    checks: [splash, spent('sustained water', 'water', 3), ...cleanish],
    still: [0, 2.6],
  },
  {
    id: 'charge-jump',
    about: 'Charge a jump on the straight, leap sideways and land into a boost',
    *plans(c) {
      const th = tuning.traversal.jump.chargeThresholds as number[];
      for (const st of straights(c, 200))
        for (const [lane, level] of [[-2, 2], [2, 2], [-3, 3], [-1, 2]] as const) {
          let released = -1;
          const dir = lane < 0 ? 1 : -1;
          yield solo(st.id, Math.min(10, Math.ceil(th[level - 1] + 5)), c.pose(st.s, lane), top(), (k, t) => {
            const s = clamp(follow(c, k, lane), -0.2, 0.2);
            if (t < 0.8) return input({ steer: s });
            if (released < 0 && ((k.ext.moveLevel ?? 0) >= level && t > 0.8 + (th[level - 1] ?? 2) + 0.25)) released = t;
            if (released < 0) return input({ drift: true, steer: t < 1.6 ? 0 : s });
            if (t - released < 0.3) return input({ steer: dir * 0.8 });
            return input({ steer: follow(c, k, lane + dir * 3) });
          });
        }
    },
    checks: [jump, charge2, after('landing boost', jump, (e) => e.type === 'boostStart' && e.source === 'trick' && e.level >= 1), ...cleanish],
    still: [0, 0.45],
  },
];

const pick = (p: { s: number; offset: number }) => ({ s: p.s, off: p.offset });
