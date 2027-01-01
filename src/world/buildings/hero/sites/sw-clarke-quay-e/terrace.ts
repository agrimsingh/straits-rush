// Riverside terrace: round tensile canopies hung from steel hoops, with a humped parapet.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame, HeroSurface } from '../../api';
import { menuStand, terraceSet } from './ground';
import { GROUND } from './kit';
import type { Kit } from './kit';
import { ALU, STEEL, TENANTS, hash } from './look';
import { ROW } from './plan';

const R = 2.95, RIM = 3.0, N = 13, STEP = 5.3, U0 = 2.6, V0 = 7.4, EDGE = 10.9;
const PARAPET: HeroSurface = { mat: 'paint', tint: '#b47a62', rough: 0.55, wear: 0.25, glow: 0.2, glowColor: '#ff9040', wash: [GROUND + 1.4, 1.8] };
/** Canopy profile [radius, height]: a deep skirt, a low dome and a small crown. */
const PROF: [number, number][] = [[R, RIM], [R * 0.94, RIM + 0.6], [R * 0.7, RIM + 0.95], [R * 0.42, RIM + 1.2], [R * 0.16, RIM + 1.45], [0.06, RIM + 1.75]];
/** The hoop leans across the walkway, its foot toward the shops. */
const HX = 0.7, HZ = 0.71;

function canopy(k: Kit, glow: Hex) {
  const seg = k.near ? 16 : k.far ? 6 : 10, prof = k.near ? PROF : k.far ? [PROF[0], PROF[2], PROF[5]] : [PROF[0], PROF[1], PROF[3], PROF[5]];
  const at = (a: number, r: number, h: number): Vec3 => [Math.cos(a) * r, h, -Math.sin(a) * r];
  const scallop = (i: number) => (k.near && Math.round(i * seg) % 2 ? 1 : 0);
  k.use({ mat: 'fabric', atlas: 'cloth', glow: 0.2, glowColor: glow });
  k.grid(seg, prof.length - 1, (i, j) => {
    const n = Math.round(j * (prof.length - 1)), [r, h] = prof[n], e = scallop(i) * (n === 0 ? 1 : 0.4);
    return at(i * 6.2832, r - 0.06 * e, h + (n === 0 ? 0.06 * e : -0.03 * e));
  });
  k.use({ mat: 'fabric', atlas: 'under', glow: 1.1, glowColor: glow });
  k.grid(seg, 2, (i, j) => at(i * 6.2832, (R - 0.07 * scallop(i)) * (1 - j) + 0.05, RIM + 0.1 + j * 0.35), 1, 1, true);
  if (k.far) return;
  k.use(ALU);
  const H = (x: number, h: number): Vec3 => [x * HX, h, x * HZ];
  const n = k.near ? 10 : 5, pts: Vec3[] = [H(-3.2, -0.2)];
  for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); pts.push(H(-1.1 + Math.cos(a) * 1.1, 5.6 + Math.sin(a) * 2.6)); }
  pts.push(H(0, RIM + 1.65));
  k.tube(pts, k.near ? 0.1 : 0.12, k.near ? 6 : 3);
  if (!k.near) return;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; k.tube([PROF[0], PROF[1], PROF[2], PROF[4]].map(([r, h]) => at(a, r + 0.02, h + 0.03)), 0.028, 3); }
  k.tube(Array.from({ length: 17 }, (_, i) => at((i / 16) * 6.2832, R * 0.71, RIM + 0.98)), 0.028, 3);
  k.cyl(0, 0, 0.45, RIM + 1.45, RIM + 1.6, 8, 0.3, false);
  for (const a of [0.6, 4.6]) k.rod(H(-0.2, 6.9), at(a, R * 0.7, RIM + 0.98), 0.015, 3);
}

function parapet(k: Kit, f: HeroFrame, s0: number, s1: number, d: number) {
  const n = Math.round((s1 - s0) / 2.25), m = k.near ? 8 : 3;
  // rounded humps over flat troughs
  const top = (t: number) => { const u = Math.abs(((t * n) % 1) - 0.5) * 2, e = Math.max(0, (u - 0.35) / 0.65); return 0.55 + 0.75 * e * e * (3 - 2 * e); };
  k.use(PARAPET);
  if (k.far) { k.rect(f, s0, 0, s1, 0.8, d); return; }
  const S = (t: number) => s0 + (s1 - s0) * t;
  k.grid(n * m, 1, (i, j) => k.p(f, S(i), j ? top(i) : -0.1, d + 0.14), s1 - s0, 1);
  k.grid(n * m, 1, (i, j) => k.p(f, S(i), j ? top(i) : -0.1, d - 0.14), s1 - s0, 1, true);
  k.grid(n * m, 1, (i, j) => k.p(f, S(i), top(i) + 0.02, d + 0.14 - 0.28 * j), s1 - s0, 0.3);
  k.side(f, s0, -0.1, 1.3, d - 0.14, d + 0.14, -1); k.side(f, s1, -0.1, 1.3, d - 0.14, d + 0.14, 1);
  if (!k.near) return;
  k.use(STEEL);
  for (const h of [0.8, 0.95, 1.1]) k.box(f, s0, h, d - 0.02, s1, h + 0.03, d + 0.02, 19);
}

export function terrace(k: Kit) {
  const f = ROW.f, r = hash(120);
  const warm = k.mod('canopy', (q) => canopy(q, '#ffa850'));
  const cool = k.mod('canopy2', (q) => canopy(q, '#c0a8ff'));
  for (let i = 0; i < N; i++) {
    const s = U0 + i * STEP, d = V0 + (i % 2) * 0.15, violet = i === 6;
    k.put(violet ? cool : warm, f, s, (i % 2) * 0.12, d);
    k.light(k.p(f, s, RIM - 0.5, d), violet ? '#c8b0ff' : '#ffa860', 1.1, 4.5);
    if (!k.near) continue;
    const lay = i % 4;
    terraceSet(k, f, s - 1.2, d + 1.2, lay === 3 ? 2 : i % 2, r.range(-0.2, 0.2));
    terraceSet(k, f, s + 1.3, d + (lay === 1 ? 0.3 : 1.1), lay === 3 ? 2 : (i + 1) % 2, r.range(-0.2, 0.2) + (lay === 2 ? 1.57 : 0));
    if (lay !== 1 && i !== 5) terraceSet(k, f, s + 0.9, d - 1.3, i % 2, 0.3);
  }
  parapet(k, f, 2.5, 26.5, EDGE);
  parapet(k, f, 42, 68, EDGE);
  if (k.near) {
    menuStand(k, f, U0 + 0.6 * STEP, V0 - 2.6, TENANTS[1].menu, 0.6);
    menuStand(k, f, U0 + 6.6 * STEP, V0 - 2.6, TENANTS[2].menu, 1.0);
    menuStand(k, f, U0 + 7.6 * STEP, V0 - 2.6, 'lbox', 1.1);
  }
}
