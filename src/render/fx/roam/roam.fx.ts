import type { TimedSimEvent } from '../../../sim/events';
import type { Vec3 } from '../../../core/math';
import type { FxPlugin } from '../core/types';
import { Emitter, Shape, fxColor, releaseFx, useFx } from '../lib';
import { roamTargets } from '../../../vehicles/extras/roam/session';

const AMBER = fxColor('#FFB21E'), TEAL = fxColor('#0FA3A0'), PAPER = fxColor('#e8e0d0'), KRAFT = fxColor('#b08a5c'), GOLD = fxColor('#F0B840'), CORAL = fxColor('#FF6A4D'), HOT = fxColor('#ffb08a');

/** Short bursts when free-roam markers are found, taken or passed. */
const plugin: FxPlugin = {
  id: 'roam', order: 5,
  create(w) {
    const fx = useFx(w), queue: TimedSimEvent[] = [], em = new Emitter();
    w.on((e) => { const t = e.type as string; if (t.startsWith('errand:') || t === 'roam:collected') queue.push(e); });
    const ripple = (p: Vec3, c: typeof AMBER, size: number) => fx.spawn({ shape: Shape.Ripple, lit: false, x: p.x, y: p.y + 0.1, z: p.z, ny: 1, color: c, intensity: 2, intensity1: 0.5, size: size * 0.3, size1: size, life: 0.6, param: 0.08, cover: 0.4, core: 0.3, fadeIn: 0, fadeOut: 0.3 });
    const sparks = (p: Vec3, c: typeof AMBER, n: number, h = 1.3) => fx.burst({ x: p.x, y: p.y + h, z: p.z }, { shape: Shape.Ember, count: n, speed: 6, spread: 2, color: c, intensity: 6, size: 0.06, life: 0.5, gravity: 6, floor: p.y, cover: 0.5 });
    const scraps = (p: Vec3, c: typeof AMBER, n: number, h = 1.3) => fx.burst({ x: p.x, y: p.y + h, z: p.z }, { shape: Shape.Flake, count: n, speed: 5, spread: 2, radius: 0.4, color: c, size: 0.12, life: 1.1, gravity: 5, drag: 2.5, floor: p.y });
    const confetti = (p: Vec3, n: number) => { for (const c of [AMBER, TEAL, PAPER]) fx.burst({ x: p.x, y: p.y + 3, z: p.z }, { shape: Shape.Flake, count: n, speed: 7, dir: { x: 0, y: 1, z: 0 }, spread: 1, radius: 2, color: c, size: 0.12, life: 2, gravity: 4, drag: 2, turb: 3, floor: p.y }); };
    // A chased kart breaking away: coral plumes and a trail of embers.
    const burst = (p: Vec3, h: number, v: Vec3, dt: number) => {
      const bx = Math.sin(h), bz = Math.cos(h), rx = bz, rz = -bx;
      for (const s of [-0.22, 0.22]) {
        const l = 2.4 + fx.jit(0.25);
        fx.draw({ shape: Shape.Plume, x: p.x + bx + rx * s, y: p.y + 0.4, z: p.z + bz + rz * s, ax: bx * l, ay: 0.05, az: bz * l, size: 0.9, color: HOT, glow: CORAL, glowI: 5, intensity: 5, param: 5, seed: s + 0.5, cover: 0.5, core: 0.5 });
      }
      fx.draw({ shape: Shape.Glow, x: p.x + bx * 1.3, y: p.y + 0.5, z: p.z + bz * 1.3, color: CORAL, intensity: 1.5, size: 2.2, alpha: 0.6, cover: 0.3, core: 0.3 });
      fx.draw({ shape: Shape.Glow, x: p.x + bx * 1.6, y: p.y + 0.08, z: p.z + bz * 1.6, ny: 1, color: CORAL, intensity: 0.5, size: 4, cover: 0.1, core: 0 });
      for (let n = em.take(60 * fx.density, dt); n > 0; n--) fx.spawn({ shape: Shape.Ember, x: p.x + bx * 1.2 + fx.jit(0.4), y: p.y + 0.4, z: p.z + bz * 1.2 + fx.jit(0.4), vx: bx * 6 + fx.jit(2), vy: fx.range(0, 2.5), vz: bz * 6 + fx.jit(2), cx: v.x * 0.8, cz: v.z * 0.8, carryStretch: 0.05, color: CORAL, intensity: 8, size: 0.08, life: 0.5, gravity: 5, floor: p.y, cover: 0.6 });
    };
    return {
      update(dt) {
        if (dt <= 0) return;
        const r = w.race, roam = r?.sim.services.freeroam, me = r?.sim.karts[roam?.kart ?? w.focus]?.pos;
        for (const e of queue as any[]) {
          switch (e.type) {
            case 'errand:progress': {
              const kind = roam?.errand?.(e.id)?.objective.type;
              if (kind === 'collect') { scraps(e.pos, KRAFT, 14); scraps(e.pos, AMBER, 6); ripple(e.pos, AMBER, 5); }
              else if (kind === 'gates') { ripple(e.pos, AMBER, 12); scraps(e.pos, AMBER, 12, 3); }
              else if (kind === 'chase') { sparks(e.pos, AMBER, 30, 0.8); ripple(e.pos, AMBER, 8); }
              else if (kind === 'claim') { ripple(e.pos, TEAL, 22); confetti(e.pos, 10); }
              break;
            }
            case 'errand:lost': ripple(e.pos, CORAL, 24); fx.burst({ x: e.pos.x, y: e.pos.y + 3, z: e.pos.z }, { shape: Shape.Ember, count: 50, speed: 12, spread: 2, color: CORAL, intensity: 8, size: 0.18, life: 0.9, gravity: 8, floor: e.pos.y, cover: 0.6 }); break;
            case 'roam:collected': scraps(e.pos, PAPER, 16, 1.5); sparks(e.pos, GOLD, 20, 1.5); ripple(e.pos, GOLD, 6); break;
            case 'errand:end': if (e.status === 'passed' && me) { confetti(me, e.grade === 'gold' ? 30 : 16); ripple(me, e.grade === 'gold' ? GOLD : TEAL, 14); } break;
            case 'errand:offer': if (e.id && me) ripple(me, AMBER, 8); break;
          }
        }
        queue.length = 0;
        for (const e of roamTargets) if (e.alive && e.active && e.data.burst && r) burst(r.entityPos(e), e.heading, e.vel, dt);
      },
      dispose() { releaseFx(fx); },
    };
  },
};
export default plugin;
