import * as THREE from 'three';
import { expect, it } from 'vitest';
import { MANUAL_PACE, ManualPace } from './manualPace';

function fake() {
  const props = new Map<THREE.Material, any>(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), geo = new THREE.BufferGeometry();
  const st: Record<string, any> = { read: 'R', draw: 'D', rb: 'B', pack: 'P', scissor: true, mask: [true, false, true, false] };
  const log: string[] = [];
  let id = 0;
  const gl: any = {
    READ_FRAMEBUFFER_BINDING: 'read', DRAW_FRAMEBUFFER_BINDING: 'draw', RENDERBUFFER_BINDING: 'rb', PIXEL_PACK_BUFFER_BINDING: 'pack', COLOR_WRITEMASK: 'mask',
    READ_FRAMEBUFFER: 'read', DRAW_FRAMEBUFFER: 'draw', FRAMEBUFFER: 'both',
    isContextLost: () => false, getParameter: (k: string) => st[k], isEnabled: () => st.scissor,
    enable: () => { st.scissor = true; }, disable: () => { st.scissor = false; }, colorMask: (...m: boolean[]) => { st.mask = m; },
    createFramebuffer: () => 'own', createRenderbuffer: () => 'ownRb', deleteFramebuffer() {}, deleteRenderbuffer() {},
    bindRenderbuffer: (_: unknown, b: string) => { st.rb = b; }, renderbufferStorage() {}, framebufferRenderbuffer() {},
    bindFramebuffer: (k: string, f: string) => { if (k === 'both') st.read = st.draw = f; else st[k] = f; },
    bindBuffer: (_: unknown, b: string | null) => { st.pack = b; },
    clearBufferfv: () => { log.push(`clear:${st.draw}`); },
    readPixels: () => { log.push(`read:${st.read}:${st.pack}`); },
  };
  const draw = (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { log.push('draw'); r.properties.get(m).currentProgram ??= { id: id++ }; };
  const r: any = { isWebGLRenderer: true, getContext: () => gl, target: null, getRenderTarget: () => r.target, properties: { get: (m: THREE.Material) => props.get(m) ?? (props.set(m, {}), props.get(m)) }, renderBufferDirect: draw };
  const frame = (mats: THREE.Material[]) => { for (const m of mats) r.renderBufferDirect(cam, scene, geo, m, new THREE.Mesh(geo, m), null); };
  return { r, st, log, frame, draw };
}
const lit = (n: number) => Array.from({ length: n }, () => new THREE.MeshStandardMaterial());
const fixed = { ...MANUAL_PACE, group: 3, minGroup: 3, maxGroup: 3 };

it('draws everything in order and waits after every few new lit programs', () => {
  const f = fake(), p = new ManualPace(f.r, fixed), mats = lit(7);
  f.frame(mats);
  expect(f.log.join(' ')).toBe('draw draw draw clear:own read:own:null draw draw draw clear:own read:own:null draw');
  f.log.length = 0;
  f.frame(mats);
  expect(f.log).toEqual(Array(7).fill('draw'));
  expect(p.stats).toMatchObject({ programs: 7, waits: 2 });
});

it('ignores unlit and shadow materials', () => {
  const f = fake(), p = new ManualPace(f.r, fixed);
  f.frame(Array.from({ length: 6 }, (_, i) => (i % 2 ? new THREE.MeshBasicMaterial() : new THREE.MeshDepthMaterial())));
  expect(p.stats.programs).toBe(0);
});

it('restores the GL state it touches and unhooks on dispose', () => {
  const f = fake(), before = structuredClone(f.st), p = new ManualPace(f.r, fixed);
  f.frame(lit(6));
  expect(p.stats.waits).toBe(2);
  expect(f.st).toEqual(before);
  p.dispose();
  expect(f.r.renderBufferDirect).toBe(f.draw);
});

it('paces known programs again the first time they draw into a multisampled target', () => {
  const f = fake(), p = new ManualPace(f.r, fixed), mats = lit(6);
  f.frame(mats);
  expect(p.stats).toMatchObject({ programs: 6, waits: 2 });
  f.r.target = { samples: 4 };
  f.frame(mats);
  expect(p.stats).toMatchObject({ programs: 12, waits: 4 });
  f.frame(mats);
  f.r.target = { samples: 0 };
  f.frame(mats);
  expect(p.stats).toMatchObject({ programs: 12, waits: 4 });
});
