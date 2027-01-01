import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GlBackend, type GlProgram } from './glBackend';
import { sourceHold, sourceIds } from './sources';
import { collectVariants } from './variants';

/** three's own renderer on a context that accepts every call. */
function renderer() {
  const ids = new Map<string, number>();
  const id = (k: string) => { if (!ids.has(k)) ids.set(k, 0x1000 + ids.size); return ids.get(k)!; };
  const canvas: any = { width: 4, height: 4, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} };
  const known: Record<string, unknown> = {
    canvas, drawingBufferWidth: 4, drawingBufferHeight: 4,
    getExtension: () => null, getSupportedExtensions: () => [], isContextLost: () => false,
    getContextAttributes: () => ({ alpha: true, antialias: false, stencil: false, depth: true }),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getParameter: (k: number) => k === id('VERSION') ? 'WebGL 2.0' : k === id('SHADING_LANGUAGE_VERSION') ? 'WebGL GLSL ES 3.00'
      : k === id('SCISSOR_BOX') || k === id('VIEWPORT') ? new Int32Array([0, 0, 4, 4]) : k === id('MAX_VIEWPORT_DIMS') ? new Int32Array([4096, 4096]) : 16,
    getProgramParameter: (_: unknown, k: number) => k === id('LINK_STATUS') || 0, getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '',
  };
  const context = new Proxy(known, { get: (t, k) => k in t ? t[k as string] : typeof k !== 'string' ? undefined : /^[A-Z0-9_]+$/.test(k) ? id(k) : () => ({}) });
  canvas.getContext = () => context;
  return new THREE.WebGLRenderer({ canvas, context: context as unknown as WebGL2RenderingContext });
}

const geo = new THREE.BoxGeometry();
const custom = (tag: string, raw = false) => new (raw ? THREE.RawShaderMaterial : THREE.ShaderMaterial)({
  vertexShader: `// ${tag}\nvoid main() { gl_Position = vec4(0.0); }`, fragmentShader: `// ${tag}\nvoid main() { gl_FragColor = vec4(1.0); }`,
});

function setup(max = 400) {
  const r = renderer(), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  const gl = new GlBackend(r, scene, () => cam, max);
  gl.warmDraw = false;
  gl.output = { offscreen: true, toneMapping: THREE.NoToneMapping };
  const warm = async (m: THREE.Material, b = gl) => {
    await b.issue(collectVariants(new THREE.Mesh(geo, m), { hidden: true, shadows: [] }));
    return (r.properties.get(m) as { currentProgram: GlProgram }).currentProgram;
  };
  return { r, scene, cam, gl, warm };
}

describe('held custom programs', () => {
  it('reads source ids from custom keys only', () => {
    expect(sourceIds({ cacheKey: '12,7,highp' } as GlProgram)).toBe('12,7');
    expect(sourceIds({ cacheKey: 'physical,STANDARD,1,2,' } as GlProgram)).toBe('');
    expect(sourceIds({} as GlProgram)).toBe('');
  });

  it('finds the same program again after its materials are disposed', async () => {
    const { r, gl, warm } = setup();
    for (const raw of [false, true]) {
      const a = custom(`a${raw}`, raw), p = await warm(a);
      expect(gl.pinned.has(p)).toBe(true);
      a.dispose();
      for (let i = 0; i < 3; i++) {
        const b = custom(`a${raw}`, raw);
        expect(await warm(b)).toBe(p);
        b.dispose();
      }
      // Other variants of the same sources are found again too.
      const c = custom(`a${raw}`, raw); c.defines = { X: 1 };
      const q = await warm(c); c.dispose();
      const d = custom(`a${raw}`, raw); d.defines = { X: 1 };
      expect(await warm(d)).toBe(q); d.dispose();
    }
    expect(r.info.programs).toHaveLength(4);
    expect(gl.created).toBe(4);
    expect(sourceHold(r).size).toBe(2);
  });

  it('shares held sources between backends of one renderer', async () => {
    const { r, scene, cam, gl, warm } = setup();
    const other = new GlBackend(r, scene, () => cam); other.warmDraw = false; other.output = gl.output;
    const a = custom('b'), p = await warm(a, other); a.dispose();
    const b = custom('b');
    expect(await warm(b)).toBe(p);
    expect(gl.pinned.has(p)).toBe(true);
    expect(sourceHold(r).size).toBe(1);
  });

  it('holds nothing past the limit', async () => {
    const { r, gl, warm } = setup(1);
    await warm(custom('c'));
    const m = custom('d'), p = await warm(m);
    expect(gl.pinned.has(p)).toBe(false);
    expect(sourceHold(r).size).toBe(1);
    m.dispose();
    expect(r.info.programs).toHaveLength(1);
  });

  it('leaves custom programs unheld when their sources cannot be held', async () => {
    const { r, gl, warm } = setup();
    const compile = r.compile;
    r.compile = ((o: THREE.Object3D, c: THREE.Camera, t?: THREE.Scene) => ((o as THREE.Mesh).isMesh ? new Set() : compile.call(r, o, c, t))) as typeof compile;
    const a = custom('e'), p = await warm(a);
    expect(gl.pinned.has(p)).toBe(false);
    a.dispose();
    const b = custom('e'); await warm(b); b.dispose();
    expect(r.info.programs).toHaveLength(0);
    expect(gl.pinned.has(await warm(new THREE.MeshBasicMaterial()))).toBe(true);
  });

  it('stops waiting for a program freed while compiling', async () => {
    const { gl } = setup();
    (gl as any).parallel = true;
    const p = { id: 0, name: '', cacheKey: '', usedTimes: 1, isReady: () => false };
    const done = (gl as any).ready([p]);
    p.usedTimes = 0;
    await done;
  });
});
