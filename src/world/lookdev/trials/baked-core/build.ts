// Builds one run of the Straits View method from its description.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { bindSharedUniforms, env, extendMaterial, fogGlsl, sharedSlotData, slotIndex, type RenderSystem } from '../../../../render/lighting/shared';
import type { SunSystem } from '../../../../render/lighting/sun';
import { sunPosition } from '../../../../render/sky/astro';
import { rampHeight, type Track } from '../../../../sim/track';
import { loadHeroTextures, noiseTexture } from '../../../buildings/hero/textures';
import type { CrowdsService } from '../../../crowds/api';
import type { Roads } from '../../../roads/sim/api';
import { citySite } from '../../../trackside/host';
import type { SpectatorArea, Trackside, TracksideCut } from '../../../trackside/types';
import { addClearance, inPolygon } from '../../../vegetation/core/api';
import { G, mergeBufs, type Rect, type V } from '../../stretch/dress/geo';
import { dressMaterial, grainTexture, type Kit } from '../../stretch/dress/material';
import { LightField as DressField, Route, Site } from '../../stretch/dress/site';
import { placeSpectators } from '../../stretch/realism';
import { LightField, buildFoliage } from './foliage';
import type { Area, BakedRun, Barrier, Bay, Marking, Run, RunContext, Side, Sign, Span, Spot, WallRide, XZ } from './index';
import { roadGeometry, roadMaterial, type Hole, type RoadPlan } from './road';
import { Street, sides, type Ramp } from './street';

const ASSETS = 'lookdev/straitsview.pack.bin/';

const W = 1024, H = 1280;

/** Event boards and banners. All names are invented. */
function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!, rects: Record<string, Rect[]> = {};
  const fill = (col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (t: string, x: number, y: number, px: number, col: string, max: number, style = 'italic 800') => {
    c.fillStyle = col; c.font = `${style} ${px}px Arial, Helvetica, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, x, y, max);
  };
  const cell = (name: string, x: number, y: number, w: number, h: number, fn: (w: number, h: number) => void) => {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore();
    (rects[name] ??= []).push([(x + 3) / W, 1 - (y + h - 3) / H, (x + w - 3) / W, 1 - (y + 3) / H]);
  };
  const boards: [string, string, string][] = [['KESTRIL', '#b8322a', '#f2f0ea'], ['ORVANE', '#1f3f78', '#f2f0ea'], ['HALCYRA', '#e6e4de', '#1c2a3a'], ['MERIDEX', '#1e5a48', '#f2f0ea'], ['STRAITS CUP', '#23262b', '#e8b030']];
  boards.forEach(([t, bg, fg], i) => cell('board', (i % 2) * 512, Math.floor(i / 2) * 112, 512, 112, (w, h) => {
    fill(bg, 0, 0, w, h); fill(fg, 0, h - 14, w, 5); text(t, w / 2, h / 2 - 4, 62, fg, w - 90);
  }));
  for (const [name, x, y, flip] of [['chev-r', 512, 224, false], ['chev-l', 0, 480, true]] as const) cell(name, x, y, 512, 112, (w, h) => {
    if (flip) { c.translate(w, 0); c.scale(-1, 1); }
    fill('#d9a514', 0, 0, w, h); c.fillStyle = '#161616';
    for (let i = 0; i < 4; i++) { const x = 40 + i * 120; c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 40, 14); c.lineTo(x + 80, h / 2); c.lineTo(x + 40, h - 14); c.lineTo(x, h - 14); c.lineTo(x + 40, h / 2); c.fill(); }
  });
  ['150', '100', '50'].forEach((t, i) => cell('dist', i * 160, 336, 160, 120, (w, h) => { fill('#e8e8e4', 0, 0, w, h); text(t, w / 2, h / 2 + 2, 78, '#151515', w - 24, '800'); }));
  [['#a82c26', 'STRAITS CUP'], ['#1f3f78', 'SKYLINE LEAP']].forEach(([bg, t], i) => cell('flag', 768 + i * 128, 336, 128, 384, (w, h) => {
    fill(bg!, 0, 0, w, h); fill('#e8e4da', 0, h - 50, w, 10);
    c.save(); c.translate(w / 2, h / 2 - 20); c.rotate(-Math.PI / 2); text(t!, 0, 0, 50, '#f2f0ea', h - 110); c.restore();
  }));
  // Larger boards for the riding wall.
  ([['KESTRIL', 'RACING TYRES', '#a8322a', '#f0ece4'], ['ORVANE', 'MARINE POWER', '#e2dfd6', '#1f3a6c'], ['STRAITS CUP', 'ROUND 7', '#262a30', '#e2ac30']] as const).forEach(([t, sub, bg, fg], i) => cell('hoard', (i % 2) * 512, 768 + Math.floor(i / 2) * 224, 512, 224, (w, h) => {
    fill(bg, 0, 0, w, h);
    c.fillStyle = fg; c.globalAlpha = 0.9;
    for (let k = 0; k < 3; k++) { const x = w - 70 + k * 26 - (i === 1 ? 470 : 0); c.beginPath(); c.moveTo(x + 40, 0); c.lineTo(x + 54, 0); c.lineTo(x + 14, h); c.lineTo(x, h); c.fill(); }
    c.globalAlpha = 1;
    const cx = i === 1 ? w / 2 + 30 : w / 2 - 30;
    text(t, cx, h * 0.42, 84, fg, w - 150); text(sub, cx, h * 0.72, 30, fg, w - 180, '700');
    fill(fg, 0, h - 16, w, 6);
  }));
  // Chevrons point along the ride, which runs right to left across this face.
  for (const [name, x, y, cw, flip] of [['guide', 512, 992, 512, false], ['guide-l', 512, 480, 256, true]] as const) cell(name, x, y, cw, 224, (_w, h) => {
    const w = 512; c.scale(cw / 512, 1); if (flip) { c.translate(w, 0); c.scale(-1, 1); }
    fill('#3a4558', 0, 0, w, h); fill('#d8d2e8', 0, 10, w, 6); fill('#d8d2e8', 0, h - 16, w, 6);
    for (let i = 0; i < 3; i++) { const x = 200 + i * 130; c.beginPath(); c.moveTo(x, 40); c.lineTo(x - 50, 40); c.lineTo(x - 120, h / 2); c.lineTo(x - 50, h - 40); c.lineTo(x, h - 40); c.lineTo(x - 70, h / 2); c.fill(); }
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { t, rects };
}

async function loadStreetKit(renderer: THREE.WebGLRenderer, level: number): Promise<Kit> {
  const tex = await loadHeroTextures(renderer, level);
  const { t: atlas, rects } = drawAtlas(), noise = noiseTexture(), grain = grainTexture(64);
  return {
    tex, atlas, rects, noise, grain,
    env: { value: new THREE.Vector4(0, 0.5, 0, 0.05) }, tune: { value: new THREE.Vector4(1, 1, 1, 0) },
    bytes: W * H * 5.33 + 400000,
    dispose() { tex.dispose(); atlas.dispose(); noise.dispose(); grain.dispose(); },
  };
}

// Weathering on the riding wall, whose faces carry a negative parameter holding the ledge above them.
const WEATHER = /* glsl */ `
if (par < -0.5) {
  float wy = vDW.y - wFloor, below = max(-par - 1.0 - wy, 0.0);
  vec2 wd = normalize(vec2(N.z, -N.x) + 1e-5), wm = vec2(dot(vDW.xz, wd), wy), wx = vec2(dot(px.xz, wd), px.y), wq2 = vec2(dot(py.xz, wd), py.y);
  vec4 broad = textureGrad(dNoise, wm / 9.0, wx / 9.0, wq2 / 9.0);
  vec2 rs = vec2(1.0 / 7.0, 1.0 / 14.0);
  float run = textureGrad(dNoise, wm * rs, wx * rs, wq2 * rs).g, run2 = textureGrad(dNoise, wm * rs * 2.3 + 0.4, wx * rs * 2.3, wq2 * rs * 2.3).g;
  float fine = textureGrad(dNoise, wm / 1.7, wx / 1.7, wq2 / 1.7).a;
  float k = id == 43 ? 0.45 : 1.0;
  // Rain runs down from each ledge; road dirt splashes up from the foot.
  float drip = smoothstep(0.52, 0.78, run * 0.6 + run2 * 0.4) * (1.0 - smoothstep(0.1, 0.8 + 3.0 * broad.b, below + (fine - 0.5) * 0.8));
  float foot = 1.0 - smoothstep(0.1, 0.9 + 1.3 * broad.r, wy + (fine - 0.5) * 0.5);
  float blot = smoothstep(0.55, 0.8, broad.b * 0.75 + fine * 0.25);
  // Rubber scuffs where karts ride.
  vec2 ss2 = vec2(1.0 / 7.0, 1.0 / 3.0);
  float scuff = smoothstep(0.66, 0.85, textureGrad(dNoise, (wm * ss2).yx, (wx * ss2).yx, (wq2 * ss2).yx).g) * smoothstep(0.3, 1.0, wy) * (1.0 - smoothstep(2.5, 4.5, wy)) * smoothstep(0.35, 0.6, broad.r);
  float g = clamp(drip * 0.5 + foot * 0.6 + blot * 0.35, 0.0, 0.8) * k;
  alb *= 1.0 + ((broad.r - 0.5) * 0.4 + (fine - 0.5) * 0.16) * k;
  alb = mix(alb, alb * vec3(0.5, 0.46, 0.4), g);
  alb = mix(alb, vec3(0.035), scuff * 0.4 * k);
  rough = clamp(rough + g * 0.3 - scuff * 0.2, 0.1, 1.0);
  dAO *= mix(0.55, 1.0, smoothstep(0.0, 0.35, below));
}
`;

function weatherWall(m: THREE.Material, floor: number) {
  return extendMaterial(m, {
    id: 'baked-weather', order: 20, uniforms: { wFloor: { value: floor } },
    apply(s) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float wFloor;').replace('if (em > 0.0) {', WEATHER + 'if (em > 0.0) {');
    },
  });
}


let shared: { p: Promise<Kit>; n: number } | null = null;
async function shareKit(r: THREE.WebGLRenderer, level: number) {
  const e = (shared ??= { p: loadStreetKit(r, level), n: 0 });
  e.n++;
  e.p.catch(() => { if (shared === e) shared = null; });
  const kit = await e.p;
  return { kit, release() { if (--e.n === 0) { if (shared === e) shared = null; kit.dispose(); } } };
}

/** Maps track s onto one continuous range [s0, s1], which may run past the lap length. */
export class Unroll {
  readonly s0: number; readonly s1: number;
  constructor(s0: number, s1: number, readonly L: number, readonly loop: boolean) {
    this.s0 = s0; this.s1 = loop && s1 <= s0 ? s1 + L : s1;
  }
  u(s: number) {
    if (!this.loop) return s;
    const mid = (this.s0 + this.s1) / 2;
    return s + Math.round((mid - s) / this.L) * this.L;
  }
  span<T extends Span>(q: T): T {
    if (!this.loop) return { ...q };
    const len = q.s1 < q.s0 ? q.s1 + this.L - q.s0 : q.s1 - q.s0, a = this.u(q.s0 + len / 2) - len / 2;
    return { ...q, s0: a, s1: a + len };
  }
}

/** [a, b] without the given spans. */
export function minus(a: number, b: number, cut: Span[]): Span[] {
  let out: Span[] = b > a ? [{ s0: a, s1: b }] : [];
  for (const c of cut) out = out.flatMap((q) => (c.s1 <= q.s0 || c.s0 >= q.s1 ? [q] : [{ s0: q.s0, s1: c.s0 }, { s0: c.s1, s1: q.s1 }].filter((p) => p.s1 - p.s0 > 0.5)));
  return out;
}

/** Copy of the description with every s unrolled. */
function unroll(run: Run, U: Unroll): Run {
  const sp = <T extends Span>(l?: T[]) => l?.map((q) => U.span(q));
  const at = <T extends { s: number }>(l?: T[]) => l?.map((q) => ({ ...q, s: U.u(q.s) }));
  const opt = <T extends { s0?: number; s1?: number }>(q: T): T => (q.s0 !== undefined && q.s1 !== undefined ? U.span(q as T & Span) : { ...q, s0: q.s0 === undefined ? undefined : U.u(q.s0), s1: q.s1 === undefined ? undefined : U.u(q.s1) });
  const D = run.dressing, C = run.crowds, Rd = run.road;
  return {
    ...run, s0: U.s0, s1: U.s1,
    rows: sp(run.rows), kerbs: sp(run.kerbs), keep: sp(run.keep), masks: sp(run.masks), cuts: sp(run.cuts),
    trees: run.trees?.map((t) => (t.s === undefined ? t : { ...t, s: U.u(t.s) })),
    beds: run.beds?.map(opt),
    clear: run.clear && { trees: sp(run.clear.trees), understory: sp(run.clear.understory) },
    road: Rd && { ...opt(Rd), lanes: Rd.lanes?.map((l) => ({ ...U.span(l), approach: l.approach === undefined ? undefined : U.u(l.approach) })), markings: Rd.markings?.map((m): Marking => ('s' in m ? { ...m, s: U.u(m.s) } : U.span(m))) },
    dressing: D && { ...D, span: D.span ? U.span(D.span) : D.span, barriers: sp(D.barriers), rumble: sp(D.rumble), signs: at(D.signs), flags: at(D.flags), lamps: at(D.lamps) },
    crowds: C && { ...C, bays: sp(C.bays), own: sp(C.own) },
  };
}

interface Loc { s: number; d: number; out: number; y: number; hw: number; edge: number }

/** Fast lookup of points near the run, in unrolled s. */
class Locator {
  private c: number[][] = [];
  private grid = new Map<number, number[]>();
  constructor(t: Track, a: number, b: number) {
    for (let s = a - 30; s <= b + 30; s += 2) {
      const q = t.sampleAt(0, s), p = t.pointAt(0, s, 0), l = t.pointAt(0, s, 1), f = t.pointAt(0, s + 1, 0);
      const lx = l.x - p.x, lz = l.z - p.z, ll = Math.hypot(lx, lz) || 1, fl = Math.hypot(f.x - p.x, f.z - p.z) || 1;
      const i = this.c.push([p.x, p.y, p.z, lx / ll, lz / ll, l.y - p.y, (f.x - p.x) / fl, (f.z - p.z) / fl, q.halfWidth, q.shoulderL, q.shoulderR, s]) - 1;
      if (i % 4 === 0 || s + 2 > b + 30) for (let x = Math.floor((p.x - 70) / 32); x <= Math.floor((p.x + 70) / 32); x++) for (let z = Math.floor((p.z - 70) / 32); z <= Math.floor((p.z + 70) / 32); z++) {
        const k = (x + 4096) * 8192 + z + 4096, g = this.grid.get(k); if (g) g.push(i); else this.grid.set(k, [i]);
      }
    }
  }
  find(x: number, z: number, y?: number): Loc | null {
    const g = this.grid.get((Math.floor(x / 32) + 4096) * 8192 + Math.floor(z / 32) + 4096);
    if (!g) return null;
    const cost = (i: number) => { const c = this.c[i]!; return (c[0]! - x) ** 2 + (c[2]! - z) ** 2 + (y === undefined ? 0 : Math.max(0, Math.abs(c[1]! - y) - 8) ** 2 * 4); };
    let best = g[0]!, bc = cost(best);
    for (const i of g) { const v = cost(i); if (v < bc) { bc = v; best = i; } }
    for (let i = Math.max(0, best - 4), e = Math.min(this.c.length - 1, best + 4); i <= e; i++) { const v = cost(i); if (v < bc) { bc = v; best = i; } }
    const c = this.c[best]!, dx = x - c[0]!, dz = z - c[2]!, d = dx * c[3]! + dz * c[4]!, hw = c[8]!;
    return { s: c[11]! + dx * c[6]! + dz * c[7]!, d, out: Math.max(0, Math.abs(d) - hw), y: c[1]! + c[5]! * Math.max(-hw, Math.min(hw, d)), hw, edge: hw + (d > 0 ? c[9]! : c[10]!) };
  }
}

function bakeSun(hour: number): V {
  const d = env.sunDir;
  if (d.y > 0.2) { const v = d.clone().normalize(); return [v.x, v.y, v.z]; }
  const s = sunPosition(hour, env.dayOfYear);
  return [s.x, s.y, s.z];
}
const ss = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a, b);

export async function build(ctx: WorldContext, race: RaceSession, t: Track, given: Run): Promise<BakedRun | null> {
  const t0 = performance.now();
  const ts = ctx.services.get<Trackside>('trackside');
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts?.cut || !pipe || !(await assetIO.has(ASSETS + 'kit.json').catch(() => false))) return null;
  const tier = budgetTier(ctx.quality), hi = tier !== 'medium', top = tier === 'ultra' || tier === 'cinematic', shadows = !!ctx.quality.shadows;
  const [{ kit, release }, city] = await Promise.all([shareKit(ctx.renderer, ctx.quality.level), ts.site ?? citySite(ctx, t)]);
  const undo: (() => void)[] = [release], ticks: ((c: THREE.Camera) => void)[] = [];
  const ID = `baked:${given.id}`;
  const root = new THREE.Group(); root.name = ID; root.userData.perfLayer = 'lookdev';
  const dispose = () => { root.removeFromParent(); for (const f of undo.splice(0).reverse()) f(); };
  try {
    const D = t.data, main = D.paths[0]!, U = new Unroll(given.s0, given.s1, D.length, main.closed), S0 = U.s0, S1 = U.s1;
    const roads = ctx.world.services.get('roads') as Roads | undefined;
    const R = new Route(t, S0, S1), site = new Site(R, kit.rects, hi), y0 = R.p((S0 + S1) / 2, 0)[1];
    const L = new Locator(t, S0, S1);
    const box = new THREE.Box3();
    let lo = 1e9, hiY = -1e9;
    for (let s = S0; s <= S1 + 4.9; s += 5) { const p = R.p(Math.min(s, S1), 0); lo = Math.min(lo, p[1]); hiY = Math.max(hiY, p[1]); box.expandByPoint(new THREE.Vector3(...p)); }
    box.expandByScalar(30);
    const inBox = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
    const band = { minY: lo - 3, maxY: hiY + 14 };

    // ---- Surroundings.
    const ground = (x: number, z: number, near = y0) => { const h = roads?.surfaceAt(x, z, near); return h && Math.abs(h.y - near) < 2 ? h.y : ctx.world.groundHeight(x, z); };
    const solid = (x: number, z: number, r = 0) => !!city?.inBuilding?.(x, z, r);
    const cache = new Map<number, number>();
    const free = (s: number, side: number) => {
      const q = Math.round(s / 2) * 2, k = q * 2 + (side > 0 ? 1 : 0); let v = cache.get(k);
      if (v === undefined) {
        v = 14;
        for (let e = 0.5; e < 14; e += 0.5) { const p = R.out(q, side, e); if (solid(p[0], p[2])) { v = e; break; } }
        cache.set(k, v);
      }
      return v;
    };
    const over = (a: number, b: number, pad = 0) => b > S0 - pad && a < S1 + pad;
    const branches = D.paths.filter((p) => { if (!p.branch) return false; const q = U.span({ s0: p.branch.mainSplitS, s1: p.branch.mainMergeS }); return over(q.s0, q.s1, 60); }).map((p) => p.index);
    const onBranch = (x: number, z: number, r: number, y = y0) => branches.some((i) => { const l = t.locateOn(i, x, y, z); return l.outside < r && Math.abs(l.y - y) < 6; });
    const busy = (x: number, z: number, r: number) => {
      const y = L.find(x, z)?.y ?? y0;
      return solid(x, z, r) || onBranch(x, z, r, y) || !!roads?.isOnRoad(x, z, y, r * 0.5) || !!roads?.isWater(x, z);
    };
    const walls = D.walls.filter((w) => w.path === 0 && !w.invisible).map((w) => U.span({ s0: w.s0, s1: w.s1, side: w.side })).filter((w) => over(w.s0, w.s1, 20));
    const walled = (s: number, side: number) => walls.some((w) => (w.side === side || w.side === 0) && s >= w.s0 && s <= w.s1);
    const rides: WallRide[] = D.wallRides.filter((w) => w.path === 0).map((w) => U.span({ id: w.id, s0: w.s0, s1: w.s1, side: w.side, h: w.height })).filter((w) => over(w.s0, w.s1));

    // ---- The track's own start, stands and gameplay features stay.
    const auto: Span[] = [];
    for (const s of main.closed ? [D.startS] : [D.startS, D.finishS]) {
      const back = s === D.startS ? Math.max(10, ...D.grid.map((g) => { const l = t.locateOn(0, g.x, g.y, g.z); return ((s - l.s) % D.length + D.length) % D.length; }).filter((v) => v < 150)) + 6 : 6;
      const q = U.span({ s0: s - back, s1: s + 8 });
      if (over(q.s0, q.s1)) auto.push(q);
    }
    for (const g of [...D.gaps, ...D.water]) if (g.path === 0) { const q = U.span(g); if (over(q.s0, q.s1)) auto.push({ s0: q.s0 - 4, s1: q.s1 + 4 }); }
    const holes: Hole[] = [];
    for (const p of D.pads) if (p.path === 0) { const s = U.u(p.s), w = Math.min(p.width / 2, R.hw(s)); if (over(s, s, 20)) holes.push({ s0: s - p.length / 2 - 0.3, s1: s + p.length / 2 + 0.3, d0: p.offset - w, d1: p.offset + w }); }
    for (const b of D.boostStrips) if (b.path === 0 && (b.full || b.s1 - b.s0 <= 40)) { const q = U.span(b); if (over(q.s0, q.s1)) holes.push({ s0: q.s0, s1: q.s1, d0: b.full ? -99 : b.offset - b.width / 2, d1: b.full ? 99 : b.offset + b.width / 2 }); }
    const inHole = (l: Loc, pad: number) => holes.some((h) => l.s > h.s0 - pad && l.s < h.s1 + pad && l.d > h.d0 - pad && l.d < h.d1 + pad);
    const areas = ts.spectators.filter((a) => a.path === main.id).map((a) => ({ a, ...U.span({ s0: a.s0, s1: a.s1 }) })).filter((q) => over(q.s0, q.s1));

    let keep: Span[] = auto;
    const kept = (s: number, pad = 0) => keep.some((k) => s > k.s0 - pad && s < k.s1 + pad);
    let street!: Street;
    const cuts: TracksideCut[] = [];
    const C: RunContext = {
      ctx, race, track: t, trackside: ts, id: given.id, s0: S0, s1: S1, hi, route: R, site, u: (s) => U.u(s),
      pen: (s, l, f) => street.pen(s, l, f), free, ground, busy, walled, kept, walls: rides,
      inBay: (s, side, pad) => street.inBay(s, side, pad),
      tree: (q) => street.tree(q.s === undefined ? q : { ...q, s: U.u(q.s) }),
      bed: (q) => street.bed(q.s0 !== undefined && q.s1 !== undefined ? U.span({ ...q, s0: q.s0, s1: q.s1 }) : q),
      get fans() { return street.fans; },
      cut: (c) => { cuts.push(c); }, onDispose: (f) => { undo.push(f); }, onUpdate: (f) => { ticks.push(f); },
    };
    const draft: Run = { ...given };
    given.plan?.(C, draft);
    const run = unroll(draft, U);
    keep = [...auto, ...(run.keep ?? [])];
    const Dr = (run.dressing ??= {}), Cr = (run.crowds ??= {});
    const dress: Span | null = Dr.span === false ? null : Dr.span ?? { s0: S0, s1: S1 };
    const dressed = (s: number) => !!dress && s >= dress.s0 && s <= dress.s1;

    // ---- Defaults drawn from the track.
    const stands = areas.filter((q) => q.a.kind !== 'line');
    const onStand = (s: number, side: number, pad = 0) => stands.some((q) => q.a.side === side && s > q.s0 - pad && s < q.s1 + pad);
    const count = (a: SpectatorArea) => a.rows.reduce((n, r) => n + r.count, 0);
    if (!Cr.bays && Cr.auto !== false && dress) {
      Cr.bays = [];
      for (const q of areas) {
        if (q.a.kind !== 'line') continue;
        const a = Math.max(q.s0, dress.s0), b = Math.min(q.s1, dress.s1);
        if (b - a < 4) continue;
        const n = Math.max(1, Math.round((b - a) / 24));
        for (let i = 0; i < n; i++) {
          const m = a + ((b - a) * (i + 0.5)) / n, h = Math.min(8, Math.max(4, (b - a) / n / 2));
          if (!kept(m, h) && !onStand(m, q.a.side, h) && walled(m, q.a.side)) Cr.bays.push({ s0: m - h, s1: m + h, side: q.a.side, rows: count(q.a) / n > 30 ? 4 : 3 });
        }
      }
    }
    const bays: Bay[] = Cr.bays ?? [];
    if (dress && Dr.auto !== false) {
      const corners = D.corners.filter((c) => c.path === 0 && c.turnDeg > 35).map((c) => ({ ...U.span(c), apex: U.u(c.apex) })).filter((c) => over(c.s0, c.s1));
      const planted = (s: number, side: Side) => (run.beds ?? []).some((b) => b.s0 !== undefined && b.s1 !== undefined && s >= b.s0 - 1 && s <= b.s1 + 1 && sides(b.side).includes(side) && (b.offset ?? 0.3) < 3);
      if (!Dr.barriers) {
        Dr.barriers = [];
        for (const side of [1, -1] as Side[]) {
          let a = -1, style: Barrier['style'];
          for (let s = dress.s0; s <= dress.s1 + 2; s += 2) {
            const corner = corners.some((c) => c.dir === -side && s > c.s0 && s < c.s1);
            const on = s <= dress.s1 && !planted(s, side) && !bays.some((b) => b.side === side && s > b.s0 - 1 && s < b.s1 + 1) && walled(s, side);
            const st = corner ? 'heavy' : 'fence';
            if (a >= 0 && (!on || st !== style)) { if (s - a >= 6) Dr.barriers.push({ s0: a, s1: Math.min(s, dress.s1), side, style }); a = -1; }
            if (on && a < 0) { a = s; style = st; }
          }
        }
      }
      if (!Dr.signs) {
        const signs: Sign[] = (Dr.signs = []);
        for (const c of corners) {
          const side = -c.dir as Side;
          for (let s = c.s0 + 6; s < c.s1; s += 12) if (dressed(s)) signs.push({ s, side, kind: c.dir > 0 ? 'chev-l' : 'chev-r', back: 26 });
          if (c.turnDeg > 60) (['150', '100', '50'] as const).forEach((k) => { const s = c.s0 - +k; if (dressed(s)) signs.push({ s, side, kind: k, offset: 1 }); });
        }
      }
      if (!Dr.lamps) { const l: Spot[] = (Dr.lamps = []); for (let s = dress.s0 + 8, i = 0; s < dress.s1 - 4; s += 32, i++) { const side: Side = i % 2 ? -1 : 1; if (!onStand(s, side, 2) && free(s, side) > 2 && !rides.some((w) => w.side === side && s > w.s0 - 3 && s < w.s1 + 3)) l.push({ s, side }); } }
    }
    const own = Dr.wallRides === false ? [] : rides.filter((w) => w.s0 >= S0 && w.s1 <= S1 && !kept(w.s0) && !kept(w.s1));
    const ramps: (Ramp & { ride: WallRide })[] = [];
    for (const w of own) {
      const m = D.ramps.find((r) => r.path === 0 && Math.abs(U.u(r.s) - w.s0) < 2);
      if (m) { const s = U.u(m.s); ramps.push({ ride: w, s0: s - m.length, s1: s, d: m.offset, hw: m.width / 2, bl: m.bevelL ?? 0, br: m.bevelR ?? 0, at: (u, x) => rampHeight(m, u, x) }); }
    }
    // Rides left to the track still block planting.
    street = new Street(site, { free, ground, busy, walled: (s, side) => walled(s, side) && !onStand(s, side) && !rides.some((w) => w.side === side && s > w.s0 && s < w.s1), kept, along: (x, z) => L.find(x, z)?.s ?? U.u(t.locateOn(0, x, y0, z).s), walls: own, ramps }, run);
    street.build();
    run.extra?.(C);

    // ---- Light through the crowns and past the towers.
    const K = bakeSun(D.timeOfDay);
    const roofs = new Map<number, number>();
    const roof = (x: number, z: number) => {
      const i = Math.floor(x / 4), j = Math.floor(z / 4), k = (i + 4096) * 8192 + j + 4096; let v = roofs.get(k);
      if (v === undefined) roofs.set(k, (v = city?.roofAt?.(i * 4 + 2, j * 4 + 2) ?? 0));
      return v;
    };
    const opens = new Map<number, [number, number]>();
    const open = (x: number, y: number, z: number): [number, number] => {
      const i = Math.floor(x / 3), j = Math.floor(y / 3), k = Math.floor(z / 3), id = ((i + 2048) * 4096 + k + 2048) * 128 + ((j + 32) & 127);
      let v = opens.get(id);
      if (!v) {
        const px = i * 3 + 1.5, py = j * 3 + 1.5 - y0, pz = k * 3 + 1.5;
        let sun = 1, sky = 0;
        if (!shadows) for (let d = 4; d < 260; d += 4) if (roof(px + K[0] * d, pz + K[2] * d) > py + K[1] * d) { sun = 0; break; }
        for (let a = 0; a < 8; a++) {
          let tp = 0;
          for (const d of [8, 20, 45]) tp = Math.max(tp, (roof(px + Math.cos(a * 0.785) * d, pz + Math.sin(a * 0.785) * d) - py) / d);
          sky += 1 / (1 + tp * tp * 0.5) / 8;
        }
        opens.set(id, (v = [sun, 0.55 + 0.45 * sky]));
      }
      return v;
    };
    const field = new LightField(street.trees, K, open, shadows);
    const fog = fogGlsl();
    const foliage = await buildFoliage(ASSETS, {
      tier: top ? 'ultra' : hi ? 'high' : 'medium', trees: street.trees, beds: street.beds, sunDir: K, shadows,
      glsl: fog + `\nvec3 bakedOut(vec3 c, vec3 p) { return srApplyFog(${fog.includes('srFogSurface') ? 'srFogSurface(c, p)' : 'c'}, p); }\n`, uniforms: bindSharedUniforms({}),
    }, field);
    if (!shadows) for (const c of [...foliage.root.children]) if (c.castShadow) c.removeFromParent();
    root.add(foliage.root); undo.push(() => foliage.dispose());

    // ---- Road pieces.
    const Rd = run.road === false ? null : run.road ?? {};
    const pieces: RoadPlan[] = [];
    if (Rd) {
      const a = Rd.s0 ?? S0, b = Rd.s1 ?? S1, fd: [number, number] = typeof Rd.fade === 'number' ? [Rd.fade, Rd.fade] : Rd.fade ?? [14, 14];
      const lanes = Rd.lanes ?? [{ s0: a, s1: b, lanes: Math.max(2, Math.round((2 * R.hw((a + b) / 2)) / 4.5)) }];
      for (const q of minus(a, b, keep)) if (q.s1 - q.s0 > 8) pieces.push({
        ...q, look: Rd,
        fade: [Math.min((q.s1 - q.s0) / 3, q.s0 === a ? fd[0] : 8), Math.min((q.s1 - q.s0) / 3, q.s1 === b ? fd[1] : 8)],
        lanes: lanes.filter((l) => l.s1 > q.s0 && l.s0 < q.s1),
        markings: (Rd.markings ?? []).filter((m) => ('s' in m ? m.s > q.s0 - 5 && m.s < q.s1 + 5 : m.s1 > q.s0 && m.s0 < q.s1)),
        holes: Rd.pads === false ? [] : holes.filter((h) => h.s1 > q.s0 && h.s0 < q.s1),
      });
    }

    // ---- Retire what this replaces.
    const ring = (A: Area): XZ[] => {
      const reach = A.reach ?? 0, P: XZ[] = [], Q: XZ[] = [];
      for (let s = A.s0; ; s = Math.min(A.s1, s + 5)) {
        const p = A.side ? R.out(s, A.side, reach) : R.out(s, 1, reach), q = A.side ? R.out(s, A.side, A.from ?? 0) : R.out(s, -1, reach);
        P.push([p[0], p[2]]); Q.push([q[0], q[2]]); if (s >= A.s1) break;
      }
      return [...P, ...Q.reverse()];
    };
    const split = <T extends Area>(A: T): T[] => minus(A.s0, A.s1, keep).map((q) => ({ ...A, ...q }));
    const inArea = (A: Area, l: Loc, reach = A.reach ?? 8) => l.s >= A.s0 && l.s <= A.s1 && l.out < reach && (!A.side || (l.d * A.side > 0 && Math.abs(l.d) - l.edge >= (A.from ?? -l.edge)));
    const standRings = stands.map((q) => q.a.footprint).filter((f) => f.length > 2);
    const byStand = (x: number, z: number) => standRings.some((f) => inPolygon(x, z, f) || f.some((p) => Math.abs(p[0] - x) < 2.5 && Math.abs(p[1] - z) < 2.5));
    if (dress) {
      const reach = Dr.reach ?? 8;
      cuts.push({ layers: Dr.layers ?? ['solid', 'detail', 'sign', 'fence', 'fx', 'shade'], box, hit: (x, y, z) => {
        const l = inBox(x, z) ? L.find(x, z, y) : null;
        return !!l && inArea(dress, l, reach) && y > l.y - 2 && y < l.y + 16 && !kept(l.s) && !inHole(l, 2) && !(l.out > 1.5 && onBranch(x, z, 4, l.y)) && !byStand(x, z);
      } });
    }
    if (pieces.length) cuts.push({ layers: ['road', 'overlay', 'decal'], box, hit: (x, y, z) => {
      const l = inBox(x, z) ? L.find(x, z, y) : null;
      return !!l && Math.abs(l.d) < l.hw - 0.1 && Math.abs(y - l.y) < 1 && pieces.some((p) => l.s > p.s0 + p.fade[0] + 4 && l.s < p.s1 - p.fade[1] - 3);
    } });
    for (const w of own) {
      const m = ramps.find((r) => r.ride === w);
      cuts.push({ layers: ['feature'], box, hit: (x, y, z) => { const l = inBox(x, z) ? L.find(x, z, y) : null; return !!l && inArea({ s0: (m?.s0 ?? w.s0) - 1, s1: w.s1 + 1, side: w.side }, l); } });
    }
    for (const c of run.cuts ?? []) cuts.push({ layers: c.layers, box, hit: (x, y, z) => { const l = inBox(x, z) ? L.find(x, z, y) : null; return !!l && inArea(c, l); } });
    for (const c of cuts) undo.push(ts.cut(c));

    undo.push(() => ctx.exclusions.removeOwner(ID));
    for (const p of pieces) ctx.exclusions.addMask(ID, { ring: ring({ s0: p.s0 + 1, s1: p.s1 - 1, reach: 0.2 }), appliesTo: ['cover', 'paint'], ...band });
    const perSide = (q: Span & { side?: Side | 'both' }, reach: number): Area[] => sides(q.side).map((side) => ({ s0: q.s0, s1: q.s1, side, reach }));
    const masks: (Area & { what?: string[] })[] = run.masks ?? (run.kerbs ?? []).flatMap((k) => perSide(k, (k.offset ?? 0) + (k.depth ?? 5)));
    for (const m of masks.flatMap(split)) ctx.exclusions.addMask(ID, { ring: ring(m), appliesTo: m.what ?? ['paint', 'furniture', 'signs', 'lamps'], ...band });

    const far = (o: number | [number, number] | undefined) => (o === undefined ? 2.4 : typeof o === 'number' ? o : Math.max(...o));
    const clearT = run.clear?.trees ?? (run.rows ?? []).flatMap((r) => perSide({ ...r, s0: r.s0 - 4, s1: r.s1 + 4 }, Math.max(far(r.offset), r.bayOffset ?? 5.2) + 8));
    const clearU = run.clear?.understory ?? [
      ...(run.beds ?? []).flatMap((b) => (b.inner ? [] : perSide({ s0: b.s0 ?? S0, s1: b.s1 ?? S1, side: b.side }, (b.offset ?? 0.3) + (b.depth ?? 2.2) + 3))),
      ...(run.kerbs ?? []).flatMap((k) => perSide(k, (k.offset ?? 0) + (k.depth ?? 5))),
    ];
    const vert = { yMin: lo - 4, yMax: hiY + 8 };
    for (const A of clearT.flatMap(split)) { const c = addClearance({ polygon: ring(A), affects: 'trees', ...vert }); undo.push(() => c.remove()); }
    for (const A of clearU.flatMap(split)) { const c = addClearance({ polygon: ring(A), affects: 'understory', clearGrass: true, ...vert }); undo.push(() => c.remove()); }

    // ---- Assemble.
    const df = new DressField(site.lamps, [0.05, 0.05, 0.055]);
    const floor = own[0] ? R.p(own[0].s0, 0)[1] : y0;
    const mat = weatherWall(dressMaterial(kit, !hi, false), floor); undo.push(() => mat.dispose());
    const parts: THREE.Mesh[] = [];
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean) => {
      const me = new THREE.Mesh(g, m); me.name = name; me.matrixAutoUpdate = false; me.receiveShadow = true; me.castShadow = cast && shadows;
      me.userData.shadowCascades = 2; me.userData.noReflection = true;
      root.add(me); parts.push(me); undo.push(() => g.dispose()); return me;
    };
    let chunks = [...site.chunks.values()].filter((c) => c.g.b.tris), tris = 0;
    const casts = (l: string) => l !== 'ground' && l !== 'glass';
    if (!hi) {
      const all = (k: boolean) => new G(mergeBufs(chunks.filter((c) => casts(c.layer) === k).map((c) => c.g.b)));
      chunks = [{ layer: 'barrier', g: all(true) }, { layer: 'ground', g: all(false) }];
    }
    for (const { layer, g } of chunks) {
      if (!g.b.tris) continue;
      df.bake(g.b); tris += g.b.tris;
      mesh(g.b.geometry(), mat, `baked-${layer}`, casts(layer));
    }
    const sky = (p: V) => Math.min(1, 0.4 + 0.6 * field.at([p[0], p[1] + 0.5, p[2]])[2]!);
    for (const p of pieces) {
      const road = roadMaterial(kit.noise, p);
      mesh(roadGeometry(R, p, sky), road.material, 'baked-road', false);
      undo.push(road.dispose);
    }

    const crowds = ctx.services.get<CrowdsService>('crowds');
    let replaced = 0;
    if (crowds) {
      const zones: Area[] = Cr.own ? Cr.own.map((q) => ({ ...q, reach: 10 })) : bays.map((b) => ({ s0: b.s0 - 6, s1: b.s1 + 6, side: b.side, reach: 8 }));
      const gone = areas.filter((q) => q.a.kind === 'line' && zones.some((z) => (!z.side || z.side === q.a.side) && q.s0 >= z.s0 - 2 && q.s1 <= z.s1 + 2));
      replaced = gone.reduce((n, q) => n + count(q.a), 0);
      if (gone.length) { const set = new Set(gone.map((q) => q.a)); ts.dropSpectators?.((a) => set.has(a)); }
      for (const z of zones.flatMap(split)) { if (stands.some((q) => (!z.side || z.side === q.a.side) && q.s1 > z.s0 && q.s0 < z.s1)) continue; undo.push(crowds.suppress(`${ID}:${z.s0}:${z.side ?? 0}`, { ring: ring(z), ...band })); }
      if (street.fans.length) undo.push(placeSpectators(crowds, ID + ':fans', street.fans));
    }
    await run.built?.(C, root);
    race.root.add(root);

    // ---- Light, read after every other system has set it.
    const sun = pipe.systems.find((s): s is SunSystem => s.name === 'sun');
    const o = slotIndex('lighting', 0) * 4, data = sharedSlotData(), u = foliage.u;
    const gs = run.look?.leafSun ?? 1.6, gk = run.look?.leafSky ?? 2.6;
    const sys: RenderSystem = {
      name: ID, init() {}, update() {},
      preRender(c) {
        if (!sun || !root.visible) return;
        const l = sun.light;
        u.fSunDir.value.copy(l.position).normalize();
        u.fSun.value.set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity * gs);
        const f = Math.PI * data[o]! * c.scene.environmentIntensity * gk, k = env.skyColor, m = (k.r + k.g + k.b) / 3;
        u.fSky.value.set(k.r + m, k.g + m, k.b + m).multiplyScalar(f / 2);
      },
    };
    pipe.systems.push(sys);
    undo.push(() => { const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1); (sun?.shadow as { invalidate?(): void } | undefined)?.invalidate?.(); });

    const stats: Record<string, unknown> = { tier, tris, meshes: parts.length, trees: street.trees.length, beds: street.beds.length, fans: street.fans.length, replaced, kept: keep, foliage: foliage.stats, buildMs: Math.round(performance.now() - t0) };
    const update = (cam: THREE.Camera) => {
      root.visible = box.distanceToPoint(cam.position) < 450;
      if (!root.visible) return;
      kit.env.value.set(ss(env.night, 0.05, 0.5), 1 / Math.max(0.2, env.baseExposure), env.time, 0.03);
      foliage.update(cam);
      for (const f of ticks) f(cam);
    };
    update(ctx.camera);
    return { id: given.id, root, stats, update, dispose };
  } catch (e) { dispose(); throw e; }
}
