import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { DATA_H, DATA_W, GRID_N, GRID_ROW, MOVING_BASE, STATIC_BASE, STRIDE } from '../../render/lighting/city/layout';
import { compileTrack } from '../../sim/track';
import { BIN_CAP } from './bake';
import { buildTrackside } from './build';
import { patchRoad } from '../lookdev/stretches/raffles/road';
import { chaseRoad, chaseRoadAfter, chaseRoadHead } from './chase';
import { patchDecks } from './decks/shader';
import { canMask, chaseSkips, gateNoise, leanProps, leanWords, maskBins, maskLoop, pruneRoad, skipsDecals } from './lean';
import { DIRECT_MAX, FilteredGrid, directMoving, filteredOthers, leanable, setMoving } from './leanlight';
import { roadGlsl, SHADE_AT } from './roadtex/glsl';
import { resolveLook } from './roadtex/index';
import { hostOf, patchRoadTex } from './roadtex/patches';
import { SCAN_PROP, SCAN_ROAD, SCAN_ROAD_AFTER, SCAN_ROAD_HEAD, SCAN_WEAR_F } from './scan';
import { patchStreet } from './street/shader';

const balance = (s: string) => { const c = s.replace(/\/\/.*$/gm, ''); return (c.match(/{/g)?.length ?? 0) - (c.match(/}/g)?.length ?? 0); };
const plain = SCAN_ROAD_HEAD + SCAN_ROAD, chase = chaseRoadHead(SCAN_ROAD_HEAD) + chaseRoad(SCAN_ROAD);

describe('lean road shader', () => {
  it('finds every anchor and keeps braces balanced', () => {
    const p = gateNoise(plain), c = gateNoise(chase);
    for (const a of ['tsAA = aa2; vec4 sm', 'float along = abs(d - at), ka', 'float c1 = t', 'abs(edgeD - 0.4) < 0.5', 'edgeD < 3.4', 'edgeD < 0.2 + aa2.x']) expect(p).toContain(a);
    for (const a of ['tsAA = aa2; vec4 L', 'float k = 0.0;', 'abs(edgeD - 0.45) < 0.3', 'edgeD < 3.4', 'edgeD < 3.2', 'edgeD < 0.3 + aa2.x', 'edgeD < 4.1']) expect(c).toContain(a);
    for (const s of [plain, chase, patchStreet(plain), patchStreet(chase), SCAN_ROAD_HEAD + SCAN_WEAR_F]) {
      const g = maskLoop(leanWords(gateNoise(s)), BIN_CAP);
      expect(g).toContain('buv.x * 24.0');
      expect(balance(g)).toBe(balance(s));
      for (const id of [0, 2, 3, 4, 5, 6, 8, 12, 13, 14]) expect(balance(pruneRoad(g, new Set([id])))).toBe(balance(s));
    }
  });

  it('drops only unused surfaces', () => {
    const s = pruneRoad(plain, new Set([0, 5]));
    expect(s).toContain('A coarser second scale');
    expect(s).toContain('// Unit paving');
    for (const gone of ['vec3 earth = base * 0.92;', 'float pw = 0.24', 'rgh = 0.95; bmp', 'float jd = abs(t']) expect(s).not.toContain(gone);
    expect(pruneRoad(plain, new Set([6]))).toContain('rgh = 0.95; bmp');
    expect(pruneRoad(plain, new Set([6]))).toContain('if (fam == 0) {\n  // A coarser second scale');
    expect(pruneRoad(plain, new Set())).toBe(plain);
  });

  it('keeps the anchors outside patches look for', () => {
    const s = pruneRoad(gateNoise(chase), new Set([0]));
    for (const a of ['if (fam == 0) {\n  // A coarser second scale', '\nif (fam == 0 || fam == 2) {', '#ifdef TS_HIGH\nif (onRoad > 0.5) for', 'if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {']) expect(s).toContain(a);
    expect(pruneRoad(gateNoise(plain), new Set([5]))).toContain('return vec4(along, across, ka, kc);\n}');
  });

  it('rewrites legends and leaves unknown source alone', () => {
    const words = '  const float BUS[7] = float[7](123983.0, 5201.0, 5201.0, 58447.0, 66641.0, 66641.0, 62351.0);\n  const float SLOW[7] = float[7](4513886.0, 4526145.0, 4526145.0, 5574734.0, 5574736.0, 7147600.0, 4515791.0);\n  float bits = word < 1.5 ? BUS[row] : SLOW[row];';
    expect(leanWords(words)).not.toContain('BUS[');
    expect(leanProps(SCAN_PROP)).not.toBe(SCAN_PROP);
    const other = 'void main() {}';
    expect(maskLoop(leanWords(leanProps(pruneRoad(gateNoise(other), new Set([0])))), BIN_CAP)).toBe(other);
  });

  it('masks the strips that hold decals', () => {
    const W = BIN_CAP * 8, half = 12, S = W + 12;
    const all = new Float32Array(S * 2);
    all.set([-6, 3, 1, 2, 1, 0, 7, 1, 6, 3, 0.5, 2, 0, 1, 1, 1], 0);
    all[W] = 9;
    const some = all.slice();
    maskBins(all, 2, BIN_CAP, half, undefined, S); maskBins(some, 2, BIN_CAP, half, chaseSkips, S);
    const bit = (m: Float32Array, x: number) => (m[W - 4]! >> Math.floor(x + half)) & 1;
    expect(bit(all, -6)).toBe(1); expect(all[0]).toBe(-6);
    // Turned a quarter, the second decal spans x from 4 to 8.
    expect(bit(some, 4.2)).toBe(1); expect(bit(some, 7.8)).toBe(1);
    expect(bit(some, -6)).toBe(0); expect(bit(some, 0)).toBe(0);
    expect(some[0]).toBe(6); expect(some[10]).toBe(0);
    expect(some[W]).toBe(9); expect(all[S + W - 4]).toBe(0);
    const again = some.slice(); maskBins(again, 2, BIN_CAP, half, chaseSkips, S);
    expect(again).toEqual(some);
  });

  it('leaves a decal loop that others changed alone', () => {
    expect(canMask(plain) && canMask(chase) && skipsDecals(chase) && !skipsDecals(plain)).toBe(true);
    expect(canMask(plain + 'texelFetch(uBins, ivec2(0), 0);')).toBe(false);
    expect(canMask(plain.replace('abs(l.x) >= 1.0', 'abs(l.x) >= 2.0'))).toBe(false);
  });

  it('works inside the deck edits', () => {
    for (const src of [plain, chase]) {
      const d = patchDecks(patchStreet(src), true);
      expect(d).toContain('dkOver()');
      const g = maskLoop(leanWords(gateNoise(d)), BIN_CAP);
      expect(balance(g)).toBe(balance(d));
      expect(g).not.toContain('SLOW['); expect(g).toContain('buv.x * 24.0');
      for (const id of [0, 2, 5]) expect(balance(pruneRoad(g, new Set([id])))).toBe(balance(d));
    }
    expect(gateNoise(patchDecks(patchStreet(chase), true))).toContain('edgeD < 0.3 + aa2.x');
  });

  it('keeps every anchor of the raffles stretch', () => {
    const look = { karts: 4, casts: 2, rich: false };
    for (const src of [chase + chaseRoadAfter(SCAN_ROAD_AFTER), patchDecks(patchStreet(chase), true) + chaseRoadAfter(SCAN_ROAD_AFTER)]) {
      const full = src + CITY_DIRECT, want = patchRoad(full, look);
      const got = patchRoad(maskLoop(leanWords(pruneRoad(gateNoise(src), new Set([0, 1, 2]))), BIN_CAP) + filteredOthers(CITY_DIRECT), look);
      expect(got.missed).toEqual(want.missed);
      expect(got.src.split('tmK').length).toBe(want.src.split('tmK').length);
    }
  });
});

describe('lean shaders under the baked road texture', () => {
  const lib = (early: boolean, placed: boolean) => roadGlsl(resolveLook({}), early, placed, false);
  const lean = (s: string) => maskLoop(leanWords(pruneRoad(gateNoise(s), new Set([0, 2]))), BIN_CAP);
  it('keeps every substitution', () => {
    const host = hostOf('trackside-scan-road')!, look = { karts: 4, casts: 2, rich: false };
    for (const base of [plain + SCAN_ROAD_AFTER + SHADE_AT, chase + chaseRoadAfter(SCAN_ROAD_AFTER) + SHADE_AT]) {
      const decks = patchDecks(patchStreet(base), true);
      for (const [src, outer] of [[base, (s: string) => s], [patchStreet(base), (s: string) => s], [decks, (s: string) => s], [decks, (s: string) => patchRoad(s, look).src]] as [string, (s: string) => string][]) {
        const a = patchRoadTex(outer(src), host, lib), b = patchRoadTex(outer(lean(src)), host, lib);
        expect(a.hits).toBeGreaterThan(7);
        expect(b.hits).toBe(a.hits);
        expect(balance(b.src)).toBe(balance(a.src));
      }
    }
    const w = SCAN_ROAD_HEAD + SCAN_WEAR_F, wh = hostOf('trackside-scan-wear')!;
    expect(patchRoadTex(maskLoop(gateNoise(w), BIN_CAP), wh, lib).hits).toBe(patchRoadTex(w, wh, lib).hits);
  });
});

describe('lean road lighting', () => {
  const data = () => new THREE.DataTexture(new Float32Array(DATA_W * DATA_H * 4), DATA_W, DATA_H, THREE.RGBAFormat, THREE.FloatType);

  it('rewrites the light loop', () => {
    expect(leanable).toBe(true);
    const a = directMoving(CITY_DIRECT), b = filteredOthers(CITY_DIRECT);
    expect(a).toContain('uTsMove'); expect(b).not.toContain('srCityFetch(base');
    expect(balance(a)).toBe(balance(CITY_DIRECT)); expect(balance(b)).toBe(balance(CITY_DIRECT));
  });

  it('bounds moving lights and falls back past the limit', () => {
    const D = data().image.data as Float32Array, n = { value: 0 }, box = new THREE.Vector4();
    D.set([10, 1, 20, -1 / 100], MOVING_BASE * STRIDE * 4);
    setMoving(D, 1, n, box);
    expect(n.value).toBe(1);
    expect(box.x).toBeLessThan(0); expect(box.w).toBeGreaterThan(30);
    setMoving(D, 0, n, box);
    expect(box.x).toBeGreaterThan(box.z);
    setMoving(D, DIRECT_MAX + 1, n, box);
    expect(n.value).toBe(-1); expect(box.x).toBeLessThan(-1e8);
  });

  it('filters baked lights out of the grid', () => {
    const t = data(), D = t.image.data as Float32Array, g = new FilteredGrid(), o = GRID_ROW * DATA_W * 4 + 8 * 130;
    D.set([1 / 64, 5, -3 / 64, 1], STATIC_BASE * STRIDE * 4);
    D.set([2, 5, 3, 1], (STATIC_BASE + 1) * STRIDE * 4);
    D[o] = STATIC_BASE + (STATIC_BASE + 1) * 4096; D[o + 1] = 3;
    g.sync(t);
    expect(g.data[130 * 4]).toBe(STATIC_BASE + 1 + 3 * 4096);
    D[o + 1] = 0; t.needsUpdate = true; g.sync(t);
    expect(g.data[130 * 4]).toBe(STATIC_BASE + 1);
    D[STATIC_BASE * STRIDE * 4] = 0; t.needsUpdate = true; g.sync(t);
    expect(g.data[130 * 4]).toBe(D[o]);
    // Between rebuilds the cells around a moving light follow it.
    const st = { x0: 0, z0: 0, inv: 0.25, active: 2, moving: 1, stamp: 1 };
    D.set([10, 1, 6, 1 / 16], MOVING_BASE * STRIDE * 4);
    D[o + 1] = 1; t.needsUpdate = true; g.sync(t, st);
    expect(g.data[130 * 4 + 1]).toBe(1);
    D[o + 1] = 0; st.moving = 0; t.needsUpdate = true; g.sync(t, st);
    expect(g.data[130 * 4 + 1]).toBe(0);
    expect(g.data.length).toBe(GRID_N * GRID_N * 8);
  });
});

describe('lean option', () => {
  it('applies below high only', async () => {
    const track = compileTrack({ id: 'h', name: 'h', closed: false, start: 60, defaults: { width: 18 }, main: [[0, 0], [0, -500]] });
    const set = { metres: 2, rough: 0.8 };
    const host = { loadJson: async <T>() => ({ mean: 0.2, sets: { tarmac: set, concrete: set, kerb: set, metal: set }, props: [] }) as T, loadTexture: async () => new THREE.DataTexture(new Uint8Array(4), 1, 1) };
    const key = async (quality: 'medium' | 'high', lean?: boolean) => {
      const kit = buildTrackside(track, { theme: 'night-circuit', drawCrowd: false, scanned: true, streamNow: true, host, quality, lean });
      await kit.ready;
      const m = kit.layers.road!.map((o) => (o as THREE.Mesh).material as THREE.Material).find((x) => x.name === 'trackside-scan-road')!;
      const k = m.customProgramCacheKey(); kit.dispose(); return k;
    };
    expect(await key('medium')).toContain('trackside-lean:');
    expect(await key('medium', false)).not.toContain('trackside-lean:');
    expect(await key('high')).not.toContain('trackside-lean:');
  });
});
