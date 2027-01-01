import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import type * as AtlasMod from '../kit/atlas';
import type { Shared } from '../kit/material';
import { realismPars } from '../kit/realism';
import { LAYER_COUNT } from '../kit/scans';
import type * as Surfaces from '../kit/surfaces';
import { BUILDERS } from '../stations';
import { ENTRANCE_BUILDERS } from '../stations/entrances';
import { SITES } from '../stations/sites';
import { authoredPatterns, hints } from './dress';
import { TransitHost } from './host';

const sets = vi.hoisted(() => [] as { size: number; put: number; gone: boolean }[]);

vi.mock('../kit/surfaces', async (orig) => {
  const T = await import('three');
  return {
    ...(await orig<typeof Surfaces>()),
    makeSurfaces: (_r: unknown, size: number) => {
      const s = { size, put: 0, gone: false }; sets.push(s);
      return {
        albedo: new T.Texture(), normal: new T.Texture(), fieldSize: 64,
        putFields: (f: Uint8Array[]) => { const at = s.put; s.put += f.length; return at; },
        freeFields: () => {}, dispose: () => { s.gone = true; },
      };
    },
  };
});
vi.mock('../kit/atlas', async (orig) => ({
  ...(await orig<typeof AtlasMod>()),
  Atlas: class { canvas = { width: 1, height: 1 }; add() { return [0, 0, 1, 1]; } slot() { return { uv: [0, 0, 1, 1], paint() {} }; } },
}));

describe('transit host', () => {
  it('stores floor fields in the live surface set after an entrance loaded first', async () => {
    const part = SITES[0].parts[0], camera = new THREE.PerspectiveCamera(), cityRoot = new THREE.Group();
    camera.position.set(part.x, 2, part.z);
    let tex = 0;
    const budget = { join: () => ({ report: (_a: number, t: number) => { tex = t; }, leave() {} }) };
    const ctx = {
      camera, cityRoot, inCity: true, surfaceVisible: true, race: null, renderer: {},
      world: { groundHeight: () => 4 }, env: { timeOfDay: 12, timeScale: 0, indoor: 0 },
      quality: { level: 1, distanceScale: 0.3, reflections: false },
      params: { mode: 'freeroam', manual: true, raw: new URLSearchParams() },
      services: { get: (k: string) => (k === 'streamBudget' ? budget : undefined) },
      events: { emit() {} }, track: <T>(p: T) => p, setSurfaceVisible() {},
    } as unknown as WorldContext;
    // Station extras paint canvases, which Node lacks.
    for (const b of [...Object.values(BUILDERS), ...Object.values(ENTRANCE_BUILDERS)] as { dress?: { attach?: unknown }; dressExterior?: { attach?: unknown } }[]) {
      if (b.dress) b.dress = { ...b.dress, attach: undefined };
      if (b.dressExterior) b.dressExterior = { ...b.dressExterior, attach: undefined };
    }
    const host = new TransitHost(ctx);
    host.update({ time: 0, dt: 0, frame: 0, focus: camera.position } as unknown as FrameInfo);
    expect(cityRoot.children.some((o) => o.name === 'transit-exits')).toBe(true);
    expect(sets.map((s) => s.size)).toEqual([256]);
    expect(tex).toBeGreaterThan(256 * 256 * LAYER_COUNT * 8 * 1.33);

    const st = await host.debug.load(part.key);
    expect(sets.map((s) => [s.size, s.gone])).toEqual([[256, true], [512, false]]);
    expect(sets[0].put).toBe(0);
    expect(sets[1].put).toBeGreaterThan(0);
    let sh: Shared | undefined;
    st.root.traverse((o) => { sh ??= ((o as THREE.Mesh).material as THREE.Material | undefined)?.userData.fields; });
    expect((sh!.uField!.value as THREE.Vector4).z).toBeGreaterThan(0);
    host.dispose();
  }, 60000);

  it('leaves artwork and moving surfaces as authored', () => {
    expect(authoredPatterns(BUILDERS['dhoby-ghaut'].dress!)).toEqual(expect.arrayContaining([70, 71, 74, 75]));
    expect(authoredPatterns(BUILDERS['raffles-place'].dress!)).toEqual(expect.arrayContaining([75, 91]));
    expect(authoredPatterns(ENTRANCE_BUILDERS['marina-bay-2'].dressExterior!)).toEqual(expect.arrayContaining([64]));
  });

  it('keeps wear on hinted finishes low unless the hint sets it', () => {
    const src = hints({ id: 't', finishes: { 64: { kind: 'granite' }, 65: { kind: 'steel', wear: 0.9 }, 66: { kind: 'paint', wear: 9 } } });
    expect(src).toContain('if (pat == 64) { share = 0.400;');
    expect(src).toContain('if (pat == 65) { share = 0.900;');
    expect(src).toContain('if (pat == 66) { share = 1.500;');
  });

  it('declares every shared helper that station shaders call', () => {
    const pars = realismPars(1);
    for (const b of Object.values(BUILDERS)) {
      for (const fn of new Set((b.dress?.head ?? '').concat(b.dress?.patterns ?? '').match(/\btr[A-Z]\w*(?=\()/g) ?? [])) expect(pars, fn).toMatch(new RegExp(`\\b${fn}\\(`));
    }
  });
});
