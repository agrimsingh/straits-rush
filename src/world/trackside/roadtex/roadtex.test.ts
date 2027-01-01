import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ASPHALT, HEAD } from '../../lookdev/stretches/raffles/glsl';
import { patchRoad } from '../../lookdev/stretches/raffles/road';
import { chaseRoad, chaseRoadAfter, chaseRoadHead } from '../chase';
import { patchDecks } from '../decks/shader';
import { injectDetail } from '../street/detail/shader';
import { SCAN_ROAD, SCAN_ROAD_AFTER, SCAN_ROAD_HEAD } from '../scan';
import { patchStreet } from '../street/shader';
import { inkTerms, roadGlsl, SHADE_AT } from './glsl';
import { packLayers, resolveLook } from './index';
import { roadtexOn } from './roadtex.system';
import { HOSTS, hostOf, patchRoadTex as patch, type Host } from './patches';

const look = resolveLook({});
const patchRoadTex = (src: string, host: Host) => patch(src, host, (early, placed) => roadGlsl(look, early, placed, false));

const SOURCES = [
  'world/trackside/scan.ts', 'world/trackside/materials.ts', 'world/trackside/chase/surface.ts', 'world/trackside/street/shader.ts', 'world/trackside/decks/shader.ts', 'world/trackside/street/detail/shader.ts',
  'world/lookdev/stretches/raffles/glsl.ts', 'world/lookdev/stretches/hokien/road.ts', 'world/lookdev/stretches/esplanade/road.ts', 'world/lookdev/stretches/causeway/road.ts',
  'world/lookdev/stretches/merchant/road.ts', 'world/lookdev/stretches/robinson/road.ts', 'world/lookdev/stretches/meadows/surface.ts',
  'world/lookdev/stretch/dress/material.ts', 'world/lookdev/stretch/realism.ts', 'world/lookdev/stretches/southbridge/road.ts',
].map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n');

describe('road texture patches', () => {
  it('still finds every anchor in the host shaders', () => {
    for (const h of HOSTS) {
      expect(SOURCES).toContain(h.head);
      for (const [a] of h.subs) if (typeof a === 'string') expect(SOURCES.includes(a), a).toBe(true);
    }
  });

  it('frees the kit scan samplers in each variant of the road shader', () => {
    const kit = hostOf('trackside-scan-road')!;
    for (const body of [SCAN_ROAD, chaseRoad(SCAN_ROAD), patchStreet(chaseRoad(SCAN_ROAD)), ASPHALT + chaseRoad(SCAN_ROAD)]) {
      const r = patchRoadTex(SCAN_ROAD_HEAD + HEAD(2, 1) + body, kit);
      expect(r.hits).toBeGreaterThan(7);
      expect(r.src).not.toContain('scan = rtScan');
      expect(r.src).not.toMatch(/texture(Grad|Lod)\(uScan/);
      expect(r.src.indexOf('uniform highp sampler2DArray rtTex')).toBeLessThan(r.src.indexOf('vec4 rtScan('));
      expect(r.src).toContain('rtRead(rtQ);');
      expect(r.src).not.toContain('tsN(vW.xz / 34.0)');
      expect(patchRoadTex(r.src, kit).hits).toBe(0);
    }
  });

  it('weathers street paint after extra markings join it', () => {
    const joined = patchStreet(SCAN_ROAD_HEAD + SCAN_ROAD).replace(/float\s+\w+\s*=\s*clamp\(\s*max\(pw,\s*max\(py,\s*pr\)\)/, (m) => `{ pw = max(pw, 0.5); }\n${m}`);
    const { src } = patchRoadTex(joined, hostOf('trackside-scan-road')!);
    const at = src.indexOf('{ pw = max(pw, 0.5); }');
    expect(at).toBeGreaterThan(0);
    expect(src.indexOf('pa *= rtCover(')).toBeGreaterThan(at);
  });

  it('reads the lane layer once, after finding the street lane', () => {
    const { src } = patchRoadTex(patchStreet(SCAN_ROAD_HEAD + SCAN_ROAD) + SHADE_AT, hostOf('trackside-scan-road')!);
    expect(src.indexOf('stRow = vec4(0.0)')).toBeLessThan(src.indexOf('rtRead(rtQ);'));
    expect(src.split('stRow = vec4(0.0)')).toHaveLength(2);
    expect(src).toContain('if (rtPainted > 0.0');
  });

  it('carries the finish onto deck paint and keeps stretch anchors', () => {
    const kit = hostOf('trackside-scan-road')!, look = { karts: 4, casts: 2, rich: false };
    for (const lean of [true, false]) {
      const src = injectDetail(patchDecks(patchStreet(chaseRoadHead(SCAN_ROAD_HEAD) + chaseRoad(SCAN_ROAD)), lean)) + chaseRoadAfter(SCAN_ROAD_AFTER);
      const out = patchRoadTex(src, kit).src;
      expect(out).toContain('rtCover(lanes > 0.5 ? rtLane : 0.0)');
      expect(out).toContain('rtRunoff(col)');
      expect(out).not.toContain('dkSat((g + 0.75)');
      expect(out.indexOf('stRow = vec4(0.0)')).toBeLessThan(out.indexOf('rtRead(rtQ);'));
      expect(out.indexOf('sdPaint(int(S4.y)')).toBeLessThan(out.indexOf('pa *= rtCover('));
      // Anchors survive even if a stretch were applied afterwards.
      expect(patchRoad(out, look).missed).toEqual(patchRoad(src, look).missed);
      const both = patchRoadTex(patchRoad(src, look).src, kit).src;
      expect(both).toContain('rtLanesAt(TM_L - d');
      expect(both).toContain('rtCover(lanes > 0.5 ? rtLane : 0.0)');
    }
  });

  it('puts manhole covers on streets and plain tarmac', () => {
    const kit = hostOf('trackside-scan-road')!, k = resolveLook(kit);
    const { src } = patch(patchStreet(SCAN_ROAD_HEAD + SCAN_ROAD), kit, (early, placed) => roadGlsl(k, early, placed, false));
    expect(src).toContain('vec2 rtLidAt(');
    expect(src.split('rtLidAt(rtQ, rtQw)')).toHaveLength(3);
    expect(src).not.toContain('if (hs < 0.16');
  });

  it('calibrates white paint against the asphalt', () => {
    const { slope, off } = inkTerms([0.5, 0.5, 0.5], look, 0);
    expect(slope[1] * 0.1 + off[1]).toBeGreaterThan(0.25);
    expect(slope[1] * 0.1 + off[1]).toBeLessThan(0.4);
  });

  it('packs the third tile into alpha', () => {
    const out = packLayers(Uint8Array.from([1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255]), 1);
    expect([...out]).toEqual([1, 2, 3, 7, 4, 5, 6, 8]);
  });

  it('leaves unknown shaders alone', () => {
    expect(patchRoadTex('void main() {}', HOSTS[0]!).hits).toBe(0);
  });
});

describe('per-track switch', () => {
  it('turns listed tracks off unless the URL forces it on', () => {
    expect(roadtexOn('supertree-loop', null)).toBe(false);
    expect(roadtexOn('river-run', null)).toBe(true);
    expect(roadtexOn('supertree-loop', '1')).toBe(true);
    expect(roadtexOn('river-run', '0')).toBe(false);
  });
});
