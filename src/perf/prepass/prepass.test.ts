import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { kitMaterial } from '../../world/landmarks/_kit/material';
import { auditDepth, liveSource } from './audit';
import { DepthPrepass, depthLayer } from './prepass';

const resolve = (s: string): string => s.replace(/#include <(\w+)>/g, (_, k) => resolve((THREE.ShaderChunk as Record<string, string>)[k]));
const V = resolve(THREE.ShaderLib.standard.vertexShader), F = '#define gl_FragDepthEXT gl_FragDepth\n' + resolve(THREE.ShaderLib.standard.fragmentShader).replace(/NUM_CLIPPING_PLANES/g, '0');

it('accepts only the checked material families', () => {
  expect(depthLayer('landmark-uber-1:share-a:baked:t1')).toBe('landmarks');
  expect(depthLayer('sr:landmark-uber-1:fullerton-r2|pbr-landmarks')).toBe('landmarks');
  expect(depthLayer('sr:trackside:scan-road{"TS_LOCAL":""}:pbr|srm-hooks')).toBe('tracks');
  expect(depthLayer('sr:trackside:scan-solid-local:pbr|srm-hooks')).toBe('tracks');
  expect(depthLayer('sr:trackside:road:circuit|pbr-ts-road')).toBe('tracks');
  expect(depthLayer('sr:chinatown-kit-4-1p|srm-hooks')).toBe('tracks');
  for (const k of ['landmark-uber-1:x:baked-debug', 'landmark-flow-1', 'sr:trackside:sign|srm-hooks', 'sr:trackside:crowd', 'sr:|hero-shared-1|srm-hooks', 'other']) expect(depthLayer(k)).toBeNull();
});

it('drops only branches known to be off', () => {
  expect(liveSource('#define A\n#ifdef A\nx\n#else\ny\n#endif\nz')).toBe('#define A\nx\nz');
  expect(liveSource('#if defined(A)\nx\n#elif !defined(B)\ny\n#else\nw\n#endif')).toBe('y');
  expect(liveSource('#if UNKNOWN > 1\nx\n#elif 0\ny\n#else\nz\n#endif')).toBe('x\nz');
});

it('passes stock and landmark kit programs', () => {
  expect(auditDepth(V, F)).toBe('plain');
  const m = kitMaterial('opaque'), s = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} };
  m.onBeforeCompile(s as never, null as never);
  expect(depthLayer(m.customProgramCacheKey())).toBe('landmarks');
  expect(auditDepth(resolve(s.vertexShader), resolve(s.fragmentShader).replace(/NUM_CLIPPING_PLANES/g, '0'))).toBe('plain');
});

it('refuses displacement, discard and depth writes', () => {
  expect(auditDepth(V + '\nvoid x(){ transformed.y += 1.0; }', F)).toBeNull();
  expect(auditDepth(V + '\nvoid x(){ gl_Position.z -= 0.1; }', F)).toBeNull();
  expect(auditDepth(V, F + '\nvoid x(){ discard; }')).toBeNull();
  expect(auditDepth(V, F + '\nvoid x(){ gl_FragDepth = 0.5; }')).toBeNull();
  expect(auditDepth(V, '#define USE_ALPHATEST\n' + F)).toBeNull();
  expect(auditDepth('#define USE_INSTANCING\n' + V, F)).toBeNull();
  expect(auditDepth(V, '#define NUM_CLIPPING_PLANES 1\n' + F)).toBeNull();
  expect(auditDepth('void main(){ gl_Position = vec4(position, 1.0); }', F)).toBeNull();
  expect(auditDepth(V + '\nvoid x(){ vec3 toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - transformed; float dist = length(toEye); transformed += toEye / max(dist, 1e-3) * min(dist * 0.002, 2.5); }', F)).toBe('plain');
});

it('keeps shrubs out of the depth of trackside props', () => {
  const v = V + '\nvoid x(){ vMat = aMat; }';
  const f = F + '\nvoid x(){\nfloat code = floor(vMat.z + 0.5);\nint pid = int(mod(code, 32.0));\nif (pid == 1) {\n} else if (pid == 16) {\n  if (dist < 120.0 && ndv0 + (clump - 0.5) * 1.1 < 0.42) discard;\n}\n}';
  expect(auditDepth(v, f)).toBe('shrub');
  expect(auditDepth(v, f.replace('if (pid == 1) {', 'pid = 16;\nif (pid == 1) {'))).toBeNull();
  expect(auditDepth(v, f.replace('if (pid == 1) {', 'if (pid == 19) pid = 13;\nemode = 0; pid = 2;\nif (pid == 1) {'))).toBe('shrub');
  expect(auditDepth(v, f.replace('if (pid == 1) {', 'pid = pid + 1;\nif (pid == 1) {'))).toBeNull();
  expect(auditDepth(v, f.replace('pid == 16', 'pid == 15'))).toBeNull();
  expect(auditDepth(v, f + '\nvoid y(){ discard; }')).toBeNull();
});

it('accepts edits that cannot lead into the shrub branch', () => {
  const v = V + '\nvoid x(){ vMat = aMat; }';
  const f = (pre: string, post = '', head = '') => F + `\n${head}\nvoid x(){\nfloat code = floor(vMat.z + 0.5);\nint pid = int(mod(code, 32.0));\n${pre}\nif (pid == 1) {\n} else if (pid == 16) {\n  if (dist < 120.0 && ndv0 + (clump - 0.5) * 1.1 < 0.42) discard;\n}\n${post}\n}`;
  for (const ok of ['if (code > 447.5) { code -= 192.0; pid = 31; }', 'code = mod(code, 256.0);', 'pid = a ? 3 : pid;', 'pid = a ? (b ? 3 : 4) : 5;', 'pid=int(7);', 'for (int i = 0; i < 3; i++) { x += 1.0; }'])
    expect(auditDepth(v, f(ok)), ok).toBe('shrub');
  expect(auditDepth(v, f('', 'pid = int(code);'))).toBe('shrub');
  expect(auditDepth(v, f('').replace('float code = floor(vMat.z + 0.5);\n', 'float code=floor(vMat.z+0.5); ').replace('pid == 16', 'pid==16'))).toBe('shrub');
  for (const bad of ['pid = a ? 16 : 3;', 'pid = int(code);', 'pid++;', '--pid;', 'pid |= 16;', 'pid <<= 4;', 'pid = 016;', 'pid = 8 + 8;', 'pid = (pid = 16) > 0 ? 3 : 4;'])
    expect(auditDepth(v, f(bad)), bad).toBeNull();
  expect(auditDepth(v, f('set(a, pid);', '', 'void set(float a, inout int b) { b = 16; }'))).toBeNull();
  expect(auditDepth(v, f('for (int i = 0; i < 2; i++) {', 'pid = int(code); }'))).toBeNull();
  expect(auditDepth(v, f('', '', '#define P pid'))).toBeNull();
  expect(auditDepth(v, f('').replace('0.5);\n', '0.5); code -= 1.0;\n'))).toBeNull();
});

it('lays no depth for a program that failed to link', () => {
  const run = (linked: boolean) => draw(new DepthPrepass(), 'landmark-uber-1:x', F, 1, linked);
  expect(run(true)).toBe(1);
  expect(run(false)).toBe(0);
});

it('warns once when trackside props are refused', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const pp = new DepthPrepass(), cut = F + '\nvoid x(){ if (a < 0.5) discard; }';
    draw(pp, 'landmark-uber-1:x', cut, 1); draw(pp, 'sr:trackside:scan-road:pbr', cut, 2); draw(pp, 'sr:trackside:scan-solid:pbr', cut, 3, false);
    draw(pp, 'sr:trackside:scan-solid:pbr', F, 4);
    expect(warn).not.toHaveBeenCalled();
    draw(pp, 'sr:trackside:scan-solid:pbr|it-x', cut, 5); draw(pp, 'sr:trackside:solid|it-y', cut, 6);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('`if (a < 0.5) discard;` in trackside:scan-solid:pbr|it-x');
  } finally { warn.mockRestore(); }
});

it('takes a small mesh of any audited material that asks to join', () => {
  const run = (asked: boolean, frag = F, pp = new DepthPrepass()) => draw(pp, 'sr:|skyline-pave|srm-hooks', frag, 1, true, (o) => {
    o.userData.depthFirst = asked; o.geometry.setDrawRange(0, 300);
  });
  expect(run(false)).toBe(0);
  expect(run(true)).toBe(1);
  expect(run(true, F + '\nvoid x(){ discard; }')).toBe(0);
  expect(run(true, F, new DepthPrepass({ tracks: false, landmarks: true }))).toBe(0);
});

it('admits a vouched mesh with a forward offset but still refuses discard', () => {
  const moved = V + '\nvoid x(){ transformed.y += 1.0; }';
  const run = (vouch: boolean, frag = F, factor = -1) => draw(new DepthPrepass(), 'landmark-uber-1:x', frag, 1, true, (o, m) => {
    o.userData.depthVouched = vouch; m.polygonOffset = true; m.polygonOffsetFactor = factor; m.polygonOffsetUnits = factor;
  }, moved);
  expect(run(false)).toBe(0);
  expect(run(true)).toBe(1);
  expect(run(true, F, 1)).toBe(0);
  expect(run(true, F + '\nvoid x(){ discard; }')).toBe(0);
});

function draw(pp: DepthPrepass, key: string, frag: string, id: number, linked = true, edit?: (o: THREE.Mesh, m: THREE.Material) => void, vert = V) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  const m = new THREE.MeshStandardMaterial(); m.customProgramCacheKey = () => key;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 3 * 5000), 3));
  const o = new THREE.Mesh(g, m); let n = 0;
  edit?.(o, m);
  const gl = { LINK_STATUS: 1, getShaderSource: (s: string) => s, getProgramParameter: () => linked };
  const r = { getContext: () => gl, getRenderTarget: () => ({ texture: { name: 'post.scene' } }), clippingPlanes: [],
    properties: { get: () => ({ currentProgram: { id, program: {}, vertexShader: vert, fragmentShader: frag, cacheKey: key }, __version: m.version }) },
    renderLists: { get: () => ({ opaque: [{ object: o, geometry: g, material: m, group: null }] }) }, renderBufferDirect: () => { n++; } };
  (pp.carrier.onBeforeRender as (...a: unknown[]) => void)(r, scene, cam);
  return n;
}
