/**
 * Near-field grass: one instanced draw of world-anchored clumps around the camera.
 * Clumps thin out and sink smoothly with distance; blades never cast shadows.
 */
import {
  BufferAttribute, DoubleSide, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix4, Mesh, MeshStandardMaterial, ShaderChunk, Sphere, Vector3, Vector4, type PerspectiveCamera,
} from 'three';
import { host, syncVegUniforms, VEG_GLSL, vegEnv, vegUniforms, type VegQuality } from '../core/env';
import type { CreateGrassField, GrassField } from '../core/grass';
import { CELL, GROUND, Sampler, scatterWith, type Cell } from './scatter';
import { COLS, ROWS, TILE_H, TILE_W, TURF_M, makeGrassTexture, makeTurfTexture } from './texture';

interface Tier { radius: number; per: number; scale: number; caps: number }
/** per = candidates per 3 m cell side; scale widens clumps when there are fewer. */
export const TIERS: Record<VegQuality, Tier> = {
  low: { radius: 20, per: 14, scale: 1.3, caps: 6000 },
  medium: { radius: 44, per: 18, scale: 1.0, caps: 18000 },
  high: { radius: 52, per: 21, scale: 0.95, caps: 30000 },
  ultra: { radius: 58, per: 23, scale: 0.9, caps: 40000 },
};
const TRIS = 4;
/** Every clump lives out to NEAR of the radius; beyond it the surviving share falls as (NEAR/d)^FALL. */
const NEAR = 0.17, FALL = 2.1;
/** Share of clumps alive at distance fraction e. */
const alive = (e: number) => (e <= NEAR ? 1 : e >= 1 ? 0 : Math.pow(NEAR / e, FALL));
/** Cells past this distance are first built with only their longest-lived clumps. */
const SPARSE = 0.2;

function clumpGeometry(cap: number) {
  const g = new InstancedBufferGeometry();
  const pos: number[] = [], idx: number[] = [];
  // Two staggered cards in view space (x right, z away), turned slightly apart so neither is seen edge-on.
  const uvs: number[] = [];
  for (let k = 0; k < 2; k++) {
    const a = k ? 0.55 : -0.55, cx = Math.cos(a), cz = Math.sin(a), ox = k ? 0.22 : -0.22, oz = k ? 0.2 : -0.2;
    const b = pos.length / 3;
    for (const [s, t] of [[-0.45, 0], [0.45, 0], [0.5, 1], [-0.5, 1]]) { pos.push(ox + cx * s * 0.8, t, oz + cz * s * 0.8); uvs.push(s + 0.5, t); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(Array(8).fill([0, 1, 0]).flat()), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(idx);
  const attrs = ['gI0', 'gI1', 'gI2'].map((n) => {
    const at = new InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute(n, at); return at;
  });
  g.instanceCount = 0;
  g.boundingSphere = new Sphere(new Vector3(), 1e6);
  return { g, attrs, planes: attrs.map((a) => a.array as Float32Array) };
}

const VERT = /* glsl */ `
${VEG_GLSL}
attribute vec4 gI0; attribute vec4 gI1; attribute vec4 gI2;
uniform vec4 gView; // camera xyz, radius
varying vec3 vGCol;
varying vec2 vGUv;
varying vec4 vGFade; // y weight, fade, mown, distance
varying vec2 vGXZ;
`;
const BODY = /* glsl */ `
{
  vec3 root = gI0.xyz;
  float dist = distance(root, gView.xyz);
  float e = dist / gView.w;
  float end = gView.w * min(1.0, ${NEAR} * pow(max(gI0.w, 1e-3), ${( -1 / FALL).toFixed(4)}));
  float tile = mod(gI1.w, 8.0);
  float low = (tile < 1.5 || abs(tile - 4.0) < 0.5) ? 1.0 : 0.0;
  float f = 1.0 - smoothstep(end * 0.65, end, dist);
  // Survivors widen to hold coverage as the field thins, less so near paving.
  float thin = max(e / ${NEAR}, 1.0);
  float room = gI1.w < 7.5 ? mix(1.8, 4.5, low) : gI1.w < 15.5 ? mix(1.0, 1.2, low) : mix(1.6, 2.6, low);
  float grow = min(pow(thin, ${(FALL / 2).toFixed(2)}), room);
  float mid = saturate((grow - 1.5) / 2.0) * low;
  vec2 away = normalize(root.xz - gView.xz + vec2(1e-4, 0.0));
  float ja = low < 0.5 ? gI1.y * 0.5 : gI1.y * 0.35;
  float cj = cos(ja), sj = sin(ja);
  away = vec2(away.x * cj - away.y * sj, away.x * sj + away.y * cj);
  vec2 rt = vec2(-away.y, away.x);
  float wdt = gI1.x * grow;
  float hgt = gI1.z * f * (1.0 + min(grow - 1.0, 2.0) * 0.35);
  vec3 o;
  // Seen from above, mown cards lean back so the turf stays closed.
  float steep = saturate((gView.y - root.y) / max(dist, 0.1));
  float lean = mix(0.15, 0.25 + 0.5 * steep + 0.35 * mid, low);
  o.xz = (rt * position.x + away * (position.z + (position.y - 0.4 * mid) * lean)) * wdt;
  o.y = position.y * hgt - 0.012 + 0.03 * mid;
  float pk = gI2.w; vec2 sl = vec2(floor(pk / 1024.0), mod(pk, 1024.0)) / 500.0 - 1.0;
  o.y += dot(o.xz, sl);
  // Travelling gusts plus a little per-clump flutter.
  float sp = vegWindSpeed;
  vec2 wd = sp > 1e-3 ? vegWind / sp : vec2(1.0, 0.0);
  float k = min(sp / 5.0, 1.8);
  float along = dot(root.xz, wd);
  float wave = 0.5 + 0.5 * sin(along * 0.45 - vegTime * 2.2 + sin(root.x * 0.21 + root.z * 0.17) * 2.0);
  float ph = gI0.w * 61.0 + root.x * 1.3;
  float amp = position.y * position.y * hgt * (0.35 * k * (0.4 + wave) * vegGust + 0.04);
  o.xz += wd * amp + vec2(sin(vegTime * 3.1 + ph), cos(vegTime * 2.6 + ph * 1.7)) * hgt * position.y * 0.06 * (0.3 + k);
  transformed = f <= 0.0 ? vec3(root.x, root.y - 50.0, root.z) : root + o;
  vec2 tc = vec2(mod(tile, ${COLS}.0), floor(tile / ${COLS}.0));
  vec2 inset = vec2(${(5 / TILE_W).toFixed(4)}, ${(7 / TILE_H).toFixed(4)});
  vGUv = (tc + inset + vec2(gI1.y < 0.0 ? 1.0 - uv.x : uv.x, uv.y) * (1.0 - 2.0 * inset)) / vec2(${COLS}.0, ${ROWS}.0);
  // Blend into the ground colour toward the rim.
  float rim = smoothstep(0.6, 1.0, e);
  float far = max(rim, (1.0 - f) * 0.6);
  // The ground brightens toward grazing angles; follow it so the far edge of the turf disappears.
  float graze = mix(1.0, 1.22 - 0.75 * min(steep, 0.45), low);
  vGCol = mix(gI2.rgb * (1.0 + wave * k * 0.06 * position.y * (1.0 - low * 0.7)), vec3(${GROUND.map((v) => v.toFixed(3)).join(', ')}) * mix(1.0, 1.15, low), far * 0.85) * graze;
  vGFade = vec4(position.y, far, low, smoothstep(6.0, 20.0, dist) * (1.0 - 0.6 * smoothstep(0.75, 1.0, e)));
  vGXZ = transformed.xz / ${TURF_M}.0;
  float tilt = 0.3 * (1.0 - far) * (1.0 - low);
  vNormal = mat3(viewMatrix) * normalize(vec3(o.x * tilt - sl.x, 1.0, o.z * tilt - sl.y));
}
`;
const LIGHT = /* glsl */ `
float gOcc = 1.0; float gTip = 0.0; float gSheen = 0.0;
void gDirect(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 V, const in vec3 CN, const in PhysicalMaterial m, inout ReflectedLight R) {
  float d = saturate(dot(N, L.direction));
  float vl = saturate(dot(-V, L.direction));
  float thru = vl * vl * vl * gTip * 0.6;
  R.directDiffuse += L.color * m.diffuseContribution * ((d * gOcc + thru) * RECIPROCAL_PI);
  // A share of the ground's own sheen keeps mown turf level with it at grazing angles.
  if (gSheen > 0.0) R.directSpecular += L.color * (d * gSheen) * BRDF_GGX(L.direction, V, N, m);
}
#undef RE_Direct
#define RE_Direct gDirect
`;

function grassMaterial(tex: ReturnType<typeof makeGrassTexture>, turf: ReturnType<typeof makeTurfTexture>, view: Vector4) {
  const m = new MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  m.name = 'veg-grass';
  const chunks = ShaderChunk as unknown as Record<string, string>;
  return host.extend(m, {
    id: 'veg-grass-3',
    uniforms: { ...vegUniforms, gTex: { value: tex }, gTurf: { value: turf }, gView: { value: view } },
    apply: (s) => {
      s.vertexShader = VERT + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${BODY}`);
      // Grass relies on diffuse light; reflections are approximated so it stays cheap.
      const maps = chunks.lights_fragment_maps.replace(/vec3 iblRadiance = getIBLRadiance\([^;]*;/, 'vec3 iblRadiance = irradiance * ((0.2 + 0.6 * gSheen) * RECIPROCAL_PI);');
      s.fragmentShader = '#define SR_NO_SURFACE\n' + s.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${VEG_GLSL}uniform sampler2D gTex;\nuniform sampler2D gTurf;\nvarying vec3 vGCol;\nvarying vec2 vGUv;\nvarying vec4 vGFade;\nvarying vec2 vGXZ;\n`)
        .replace('#include <map_fragment>', `
vec4 gt = texture2D(gTex, vGUv);
vec4 gmott = texture2D(gTurf, vGXZ) - 0.5;
#ifdef ALPHA_TO_COVERAGE
diffuseColor.a = saturate((gt.a - 0.5) / clamp(fwidth(gt.a) * 0.7, 0.02, 0.6) + 0.5);
if (diffuseColor.a < 0.05) discard;
#else
if (gt.a < 0.5) discard;
diffuseColor.a = 1.0;
#endif
// The same mottling at a coarser, rotated scale carries texture out to chase-camera distances.
vec4 gwide = texture2D(gTurf, mat2(0.8, 0.6, -0.6, 0.8) * vGXZ * 0.23) - 0.5;
vec3 gm = mix(gt.rgb * 2.0, vec3(1.0), vGFade.y * mix(1.0, 0.7, vGFade.z));
gmott *= vGFade.z * (1.0 - vGFade.y * 0.5);
gwide *= mix(0.6, 1.0, vGFade.z) * vGFade.w;
float ghue = gmott.a * 0.2 + gwide.a * 0.25;
gm *= (1.0 + gmott.r * 1.1 + gmott.g * 0.45 + gmott.b * 0.35 + gwide.r * 0.7 + gwide.g * 0.6 + gwide.b * 0.35) * vec3(1.0 + ghue, 1.0, 1.0 - ghue);
diffuseColor.rgb *= vGCol * gm * (1.0 - 0.15 * saturate(vegWet));`)
        .replace('#include <alphatest_fragment>', '')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n#ifdef RE_Direct\n${LIGHT}\n#endif`)
        .replace('#include <lights_fragment_begin>', `gTip = vGFade.x * (1.0 - vGFade.y) * (1.0 - 0.6 * vGFade.z); gOcc = mix(mix(mix(0.9, 0.97, vGFade.z), mix(1.04, 1.02, vGFade.z), vGFade.x), 1.0, vGFade.y);
gSheen = vGFade.z * (0.25 + 0.75 * vGFade.y);
#ifdef SR_LIT
srPuddleMask = 0.0; srWetMask = 0.0;
material.roughness = mix(material.roughness, 0.62, saturate(vegWet));
#endif
#include <lights_fragment_begin>`)
        .replace('#include <lights_fragment_maps>', maps)
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gOcc;');
    },
  });
}

/** Milliseconds of scattering allowed per frame in play. */
const BUDGET_MS = 0.3;
/** Metres the camera may move between rebuilds. */
const STEP = 1.8;
/** Frames between refills while far cells are still arriving. */
const REFILL = 4;
/** Cell offsets within `r` cells, nearest first. */
function makeSpiral(r: number) {
  const o: [number, number][] = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) <= r) o.push([i, j]);
  o.sort((a, b) => a[0] ** 2 + a[1] ** 2 - (b[0] ** 2 + b[1] ** 2));
  return Int8Array.from(o.flat());
}
/** Highest surviving rank per quarter metre of distance. */
const makeTable = (radius: number) => Float32Array.from({ length: Math.ceil(radius * 4) + 2 }, (_, i) => alive((i / 4) / radius));

export const createGrassField: CreateGrassField = (source): GrassField => {
  const tex = makeGrassTexture(), turf = makeTurfTexture();
  const view = new Vector4();
  let tier = TIERS[vegEnv.quality] ?? TIERS.high;
  let q: VegQuality = TIERS[vegEnv.quality] ? vegEnv.quality : 'high';
  let geo = clumpGeometry(tier.caps);
  const mat = grassMaterial(tex, turf, view);
  const mesh = new Mesh(geo.g, mat);
  mesh.name = 'veg-grass';
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false; mesh.renderOrder = 1;
  const d = vegUniforms.vegU.value as Float32Array;
  if (d[11] === 0 && d[9] === 0 && d[16] === 0) syncVegUniforms({ x: 0, y: 0, z: 0 });

  const cache = new Map<number, Cell>(), sampler = new Sampler(source);
  let version = -1, count = 0, dirty = true, stale = false, since = 0;
  const last = new Vector3(1e9, 0, 0), lastDir = new Vector3(), cam = new Vector3(), dir = new Vector3();
  const fr = new Frustum(), pm = new Matrix4(), sph = new Sphere();
  let table = makeTable(tier.radius), spiral = makeSpiral(Math.ceil((tier.radius + STEP) / CELL));
  let slack = STEP;
  const need = (d: number) => table[d <= slack ? 0 : Math.min(table.length - 1, ((d - slack) * 4) | 0)];
  // Cells in view at the last scan, nearest first, and those still to be scattered.
  const seen: Cell[] = [], seenD: number[] = [], todo: number[] = [];
  let next = 0;
  const keyOf = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

  const build = (cx: number, cz: number, want: number) => {
    const c = scatterWith(sampler, cx, cz, tier.per, tier.scale, want < SPARSE * 0.7 ? SPARSE : 1);
    cache.set(keyOf(cx, cz), c);
    return c;
  };

  const scan = (full: boolean, still: boolean) => {
    camera.updateMatrixWorld();
    fr.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    seen.length = 0; seenD.length = 0; todo.length = 0; next = 0;
    slack = vegEnv.capture || still ? 0.5 : STEP;
    const R = tier.radius + slack, rc = Math.ceil(R / CELL);
    const ci = Math.floor(cam.x / CELL), cj = Math.floor(cam.z / CELL);
    const hl = Math.hypot(dir.x, dir.z), fx = hl > 1e-3 ? dir.x / hl : 0, fz = hl > 1e-3 ? dir.z / hl : 0, cull = hl > 0.7 && camera.fov * camera.aspect < 120;
    for (let k = 0; k < spiral.length; k += 2) {
      const cx = ci + spiral[k], cz = cj + spiral[k + 1], ox = (cx + 0.5) * CELL - cam.x, oz = (cz + 0.5) * CELL - cam.z;
      if (cull && ox * fx + oz * fz < -8) continue;
      const dx = Math.max(0, Math.abs(ox) - CELL / 2), dz = Math.max(0, Math.abs(oz) - CELL / 2);
      const d2 = dx * dx + dz * dz;
      if (d2 > R * R) continue;
      let c = cache.get(keyOf(cx, cz));
      if (c && !c.n && c.limit === 1) continue;
      const mx = cam.x + ox, mz = cam.z + oz, want = need(Math.sqrt(d2));
      if (!c || (c.limit < 1 && c.limit < want)) {
        // Only scatter what can be seen soon; cells behind the camera wait until it turns.
        const y = sampler.level(cx, cz);
        if (y === y) {
          const dy = Math.max(0, Math.abs(cam.y - y) - 3);
          if (d2 + dy * dy > R * R) continue;
          sph.center.set(mx, y, mz); sph.radius = CELL * 0.9 + 5 + Math.sqrt(d2) * 0.1;
          if (!fr.intersectsSphere(sph)) continue;
        }
        if (!full) { todo.push(cx, cz, want); continue; }
        c = build(cx, cz, want);
      }
      if (!c.n) continue;
      const dy = Math.max(0, c.minY - cam.y, cam.y - c.maxY);
      const dist = Math.sqrt(d2 + dy * dy);
      if (dist > R) continue;
      sph.center.set(mx, (c.minY + c.maxY) / 2, mz); sph.radius = CELL * 0.9 + 1 + slack + (slack < 1 ? 0 : dist * 0.1);
      if (!fr.intersectsSphere(sph)) continue;
      seen.push(c); seenD.push(dist);
    }
    if (cache.size > 4000) for (const k of cache.keys()) {
      if (Math.abs(Math.floor(k / 65536) - 32768 - ci) > rc + 4 || Math.abs((k % 65536) - 32768 - cj) > rc + 4) cache.delete(k);
    }
    last.copy(cam); lastDir.copy(dir); dirty = false; stale = true;
  };

  /** Scatter queued cells under the time budget. */
  const work = () => {
    if (next >= todo.length) return;
    const t0 = performance.now();
    do {
      const cx = todo[next], cz = todo[next + 1], c = build(cx, cz, todo[next + 2]);
      next += 3;
      if (!c.n) continue;
      const dx = Math.max(0, Math.abs((cx + 0.5) * CELL - cam.x) - CELL / 2), dz = Math.max(0, Math.abs((cz + 0.5) * CELL - cam.z) - CELL / 2);
      const dy = Math.max(0, c.minY - cam.y, cam.y - c.maxY);
      seen.push(c); seenD.push(Math.sqrt(dx * dx + dy * dy + dz * dz)); stale = true;
    } while (next < todo.length && performance.now() - t0 < BUDGET_MS);
  };

  const fill = () => {
    const [A, B, C] = geo.planes;
    count = 0;
    for (let l = 0; l < seen.length && count < tier.caps; l++) {
      const c = seen[l], maxRank = need(seenD[l]), s = c.data;
      let n = Math.min(c.n, tier.caps - count);
      if (maxRank < 1 && n && s[(n - 1) * 4 + 3] > maxRank) {
        let a = 0, b = n;
        while (a < b) { const m = (a + b) >> 1; if (s[m * 4 + 3] > maxRank) b = m; else a = m + 1; }
        n = a;
      }
      const pl = c.n * 4, pl2 = pl * 2, end = n * 4, w = count * 4;
      if (end > 256) { A.set(s.subarray(0, end), w); B.set(s.subarray(pl, pl + end), w); C.set(s.subarray(pl2, pl2 + end), w); }
      else for (let i = 0; i < end; i++) { A[w + i] = s[i]; B[w + i] = s[pl + i]; C[w + i] = s[pl2 + i]; }
      count += n;
    }
    geo.g.instanceCount = count;
    mesh.visible = count > 0;
    for (const a of geo.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, count * 4); if (count > 0) a.needsUpdate = true; }
    stale = false; since = 0;
  };
  let camera: PerspectiveCamera;

  return {
    object: mesh,
    update(c, dt) {
      camera = c;
      c.getWorldPosition(cam); c.getWorldDirection(dir);
      view.set(cam.x, cam.y, cam.z, tier.radius);
      const v = source.version();
      if (v !== version) { version = v; cache.clear(); sampler.clear(); dirty = true; }
      const full = vegEnv.capture || dt <= 0 || last.distanceToSquared(cam) > 400;
      const moved = dirty || (full && next < todo.length) || cam.distanceToSquared(last) > STEP * STEP || dir.dot(lastDir) < 0.995;
      if (moved) scan(full, dt <= 0);
      work();
      if (stale && (moved || next >= todo.length || ++since >= REFILL)) fill();
    },
    setQuality(nq) {
      if (!TIERS[nq] || nq === q) return;
      q = nq; tier = TIERS[nq];
      geo.g.dispose(); geo = clumpGeometry(tier.caps); mesh.geometry = geo.g;
      table = makeTable(tier.radius); spiral = makeSpiral(Math.ceil((tier.radius + STEP) / CELL));
      cache.clear(); count = 0; dirty = true;
    },
    stats: () => ({ triangles: count * TRIS, drawCalls: count ? 1 : 0 }),
    dispose() { mesh.removeFromParent(); geo.g.dispose(); mat.dispose(); tex.dispose(); turf.dispose(); cache.clear(); count = 0; },
  };
};
