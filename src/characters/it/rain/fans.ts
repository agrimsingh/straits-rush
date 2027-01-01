/** Which race spectators this layer dresses for the rain, and what they wear. */
import type { WorldContext } from '../../../core/world-types';
import { BODY, isLocomotion, type CrowdBuffer } from '../../../world/crowds/shared/contract';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import { seated, supported } from '../../trial/r2/cast';
import { floodZone, HOST_FAN_UID, isSpectator } from '../../trial/r2/select';

// Kind bits of sim/spectators.ts.
const ODD = 1 | 2 | 8 | 16 | 32 | 64;

/** A stretch whose crowd belongs to another layer. */
const RESERVED: Record<string, [number, number]> = { 'chinatown-sprint': [1200, 1500] };

interface Range { a: number; b: number; kind: Uint8Array; skip: boolean }
interface Trackside { spectators?: { kind: string; footprint?: [number, number][] }[] }

export class Roster {
  private ranges: Range[] = [];
  private sets = -1;
  private stands: [number, number][][] | null = null;
  private race: unknown = null;
  flood = 0;

  constructor(private ctx: WorldContext) {}

  begin(b: CrowdBuffer, sim: CrowdSim | undefined) {
    this.flood = floodZone(b);
    if (this.ctx.race !== this.race) { this.race = this.ctx.race; this.stands = null; this.sets = -1; }
    if (!this.stands) {
      const ts = this.ctx.services?.get<Trackside>('trackside');
      if (ts?.spectators) this.stands = ts.spectators.filter((a) => a.kind === 'stand' && (a.footprint?.length ?? 0) > 2).map((a) => a.footprint!);
    }
    const S = sim?.fans.sets;
    if (S && S.size !== this.sets) {
      this.sets = S.size; this.ranges = [];
      for (const s of S.values()) if (s.n) this.ranges.push({ a: s.uid[0]!, b: s.uid[s.n - 1]!, kind: s.kind, skip: s.covered || s.id.startsWith('it-stunts') });
      this.ranges.sort((p, q) => p.a - q.a);
    }
  }

  /** Whether slot `i` is a spectator standing in the open. */
  takes(b: CrowdBuffer, i: number) {
    if (b.fade[i]! <= 0.01 || b.body[i] === BODY.child || isLocomotion(b.clip[i]!) || b.speed[i]! > 0.05 || !isSpectator(b, i, this.flood) || seated(b, i) || !supported(b, i)) return false;
    const uid = b.uid[i]!;
    if (uid >= HOST_FAN_UID) {
      for (const r of this.ranges) if (uid >= r.a && uid <= r.b) { if (r.skip || r.kind[uid - r.a]! & ODD) return false; break; }
    }
    const x = b.x[i]!, z = b.z[i]!, track = this.ctx.race?.track, span = track && RESERVED[track.def.id];
    if (span) { const s = track!.project({ x, y: b.y[i]!, z }).s; if (s >= span[0] && s <= span[1]) return false; }
    return !this.inStand(x, z);
  }

  private inStand(x: number, z: number) {
    if (!this.stands) return false;
    for (const F of this.stands) {
      let inside = false;
      for (let i = 0, j = F.length - 1; i < F.length; j = i++) {
        const [xi, zi] = F[i]!, [xj, zj] = F[j]!;
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }
}

/** 0..1 how strongly a passing kart stirs someone. */
export function stir(dx: number, dz: number, vx: number, vz: number) {
  const sp = Math.hypot(vx, vz);
  if (sp < 3) return Math.max(0, Math.min(1, (45 - Math.hypot(dx, dz)) / 30)) * 0.6;
  const fx = vx / sp, fz = vz / sp, eta = (dx * fx + dz * fz) / Math.min(sp, 26);
  if (eta < -2 || eta > 5) return 0;
  const across = Math.abs(dx * fz - dz * fx) - Math.max(0, eta) * 4;
  return Math.max(0, Math.min(1, (eta + 2) / 1.5, (5 - eta) / 1.5, (50 - across) / 25));
}
