import * as THREE from 'three';
import type { ChannelMaterial, HostInfo, Quality, RoadEnv, SurfaceMaterials } from '../kit/layer';
import { SURFACE_NAMES, SURFACES, type SurfaceDef } from '../kit/surfaces';
import { loadPbr, pbrSettled, pbrUniforms, setPbrQuality, streamPbrHigh } from '../../../render/materials/pbr/store';
import { setWearQuality, wearUniforms } from '../../../render/materials/wear/state';
import { chain, hostWets, inject } from './hooks';
import { LOOKS, Wear, type Look } from './looks';
import { FAMILIES, FAMILY, SCAN_LOOKS, scanMetres, scanVertexPars } from './scans';
import { RICH_MATERIAL, richAO } from './rich';
import { FRAG_AO, fragMain, SPEC_AO, fragPars, vertexMain, vertexPars } from './shader';
import { buildMacro, flatMacro, TIERS } from './textures';

export interface AdoptOpts {
  wettable?: number;
  porosity?: number;
  /** Treat the alpha of a 4-component vertex colour (MeshData layout) as occlusion. */
  vertexAO?: boolean;
  /** Fade the material's emission in with night. */
  nightEmissive?: boolean;
}

export interface MaterialStats {
  state: 'pending' | 'baked' | 'procedural';
  quality: Quality;
  textureBytes: number;
  downloadBytes: number;
  samplers: number;
  layers: number;
}

export interface RoadMaterials extends SurfaceMaterials {
  ready: Promise<void>;
  stats: MaterialStats;
  adopt(m: THREE.MeshStandardMaterial, opts?: AdoptOpts): THREE.Material;
  dispose(): void;
}

/** Linear average albedo used for a surface before tint. */
export function lookAlbedo(def: SurfaceDef, look: Look): THREE.Color {
  const c = look.color ?? def.color;
  return Array.isArray(c) ? new THREE.Color().setRGB(c[0], c[1], c[2]) : new THREE.Color(c);
}

/** Surfaces appended to the catalogue without an explicit look borrow the nearest baked layer. */
export function lookFor(name: (typeof SURFACE_NAMES)[number]): Look {
  const known = LOOKS[name];
  if (known) return known;
  const def: SurfaceDef = SURFACES[name], n = String(name).toLowerCase();
  const layer = FAMILIES.find((l) => l !== 'generic' && l !== 'grate' && n.startsWith(l.toLowerCase()));
  return layer ? { layer, wear: Wear.hard, porosity: 0.6, puddle: 0.8, amount: 0.7 } : { layer: 'generic', wear: Wear.object, amount: 0.4, porosity: def.metal > 0.5 ? 0 : 0.1, puddle: 0.3 };
}

export function buildTable(): Float32Array {
  const t = new Float32Array(SURFACE_NAMES.length * 16);
  SURFACE_NAMES.forEach((name, i) => {
    const def: SurfaceDef = SURFACES[name], L = lookFor(name), F = FAMILY[L.layer], S = SCAN_LOOKS[name] ?? {};
    const c = lookAlbedo(def, L), metres = scanMetres(name, L.layer, L.metres), metal = L.metal ?? def.metal;
    const glow = name === 'glow' ? 1 : name === 'nightGlow' ? 2 : 0;
    const code = FAMILIES.indexOf(L.layer) | (L.wear << 5) | ((L.pattern ?? 0) << 8) | (L.world ? 2048 : 0) | (glow << 13) | ((L.kind ?? 0) << 15);
    t.set([c.r, c.g, c.b, 1 / metres, S.rough ?? L.rough ?? def.rough, metal, S.normal ?? (L.normal ?? 1) * F.normal, L.amount ?? 1,
      code, def.wet ?? L.wet ?? 1, L.porosity ?? 0.5, L.puddle ?? 0.7, L.algae ?? 0, S.contrast ?? (L.contrast ?? 1) * F.gain, 0, 0], i * 16);
  });
  return t;
}

const FALLBACK_NIGHT = 'if (rdAdopted.w > 0.5) totalEmissiveRadiance *= smoothstep(0.3, 0.7, rdAdoptNight);';
const FALLBACK_WET = /* glsl */ `{
  ${FALLBACK_NIGHT}
  float rdF = rdAdoptWet * rdAdopted.x;
  if (rdF > 0.001) {
    float up = inverseTransformDirection(nonPerturbedNormal, viewMatrix).y;
    rdF *= mix(0.45, 1.0, smoothstep(0.55, 0.9, up)) * smoothstep(-0.6, -0.1, up);
    float por = clamp(rdAdopted.y * mix(0.35, 1.35, smoothstep(0.3, 0.85, roughnessFactor)), 0.0, 1.0) * (1.0 - metalnessFactor);
    diffuseColor.rgb *= mix(1.0, mix(1.0, 0.32, por), rdF);
    roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(0.42, 0.2, smoothstep(0.55, 0.9, up))), rdF * 0.9);
  }
}`;

/**
 * Shared uber material for the roads MeshData layout (position, normal, uv, color4 = tint + AO, surf2 = id + glow).
 * Samples render's shared scans and owns only its generated wear masks. The shader is specialised per tier.
 */
export function createMaterials(host?: Partial<HostInfo> & { assets?: boolean }): RoadMaterials {
  const quality: Quality = host?.quality && host.quality in TIERS ? host.quality : 'high';
  const tier = TIERS[quality], rich = tier.level >= 2;
  const env = { rdTime: { value: 0 }, rdNight: { value: 0 }, rdWet: { value: 0 } };
  const u = {
    ...env, ...pbrUniforms, ...(rich ? wearUniforms : {}), rdMacro: { value: flatMacro(rich) },
    rdWaterY: { value: 1 }, rdLawnGain: { value: new THREE.Vector3(1, 1, 1) },
  };
  const stats: MaterialStats = { state: 'pending', quality, textureBytes: 16, downloadBytes: 0, samplers: 3, layers: FAMILIES.length };
  const update = (e: RoadEnv) => { env.rdTime.value = e.time; env.rdNight.value = e.night; env.rdWet.value = e.wet; };
  const extend = (m: THREE.Material, o?: Record<string, unknown>): THREE.Material => {
    const svc = host?.materials;
    if (!svc?.extend) return m;
    try { m.userData.srAdopted = true; return svc.extend(m, o ?? {}) ?? m; } catch (err) { console.warn('[roads] material extend failed', err); return m; }
  };

  const count = SURFACE_NAMES.length, lut = buildTable(), pars = vertexPars(lut, scanVertexPars(SURFACE_NAMES, SURFACE_NAMES.map((n) => lookFor(n).layer), lut));
  const make = (ground: boolean): ChannelMaterial => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, name: ground ? 'roads-ground' : 'roads-uber' });
    if (ground) m.defines = { ...m.defines, RD_GROUND: '' };
    m.userData.shared = true;
    m.userData.pbr = 'own';
    m.userData.pbrTune = false; // render's retune is written into shader.ts
    chain(m, `${m.name}-4.${tier.level}`, u, (sh) => {
      const own = !hostWets(m, sh.fragmentShader);
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', pars), 'project_vertex', vertexMain(count));
      let f = inject(sh.fragmentShader, 'common', fragPars(tier.level));
      f = inject(f, 'emissivemap_fragment', fragMain(own, tier.level));
      if (rich) f = inject(f, 'lights_physical_fragment', RICH_MATERIAL);
      sh.fragmentShader = inject(f, 'aomap_fragment', FRAG_AO + SPEC_AO + (rich ? richAO(tier.level >= 3) : ''));
    }, () => (hostWets(m) ? ':w' : ''));
    // Per-fragment controls are ours; ask the host only for its global lighting.
    return { material: extend(m, { macro: 0 }), update, castShadow: !ground };
  };
  const solid = make(false);
  let ground: ChannelMaterial | null = null;

  let disposed = false;
  const browser = typeof document !== 'undefined';
  const ready = !browser ? Promise.resolve() : (async () => {
    const gl = host?.renderer && host.assets !== false && !/[?&]pbr=0/.test(location.search) ? host.renderer : null;
    const standalone = location.pathname.includes('/src/');
    // In the game render loads the scans itself; only captures wait for them.
    const wait = !!gl && (standalone || /[?&]manual=1/.test(location.search));
    if (standalone) { setPbrQuality(quality); setWearQuality(quality); }
    const scans = gl ? loadPbr(gl).then(async (ok) => {
      if (ok && wait) await (standalone ? streamPbrHigh() : pbrSettled());
      stats.state = ok ? 'baked' : 'procedural';
      return ok;
    }) : Promise.resolve(false);
    if (!gl) stats.state = 'procedural';
    const [macro] = await Promise.all([buildMacro(tier.macro, rich), wait ? scans : null]);
    if (disposed) return;
    u.rdMacro.value.dispose(); u.rdMacro.value = macro; u.rdLawnGain.value.fromArray(macro.userData.lawnGain as number[]);
    stats.textureBytes = Math.round((tier.macro * tier.macro * 16 * (rich ? 6 : 4)) / 3);
  })().catch((err) => console.warn('[roads] materials fallback', err));

  const adopt = (m: THREE.MeshStandardMaterial, o: AdoptOpts = {}): THREE.Material => {
    if (!m?.isMeshStandardMaterial) return extend(m, o.wettable === undefined ? {} : { wettable: o.wettable });
    if (m.userData.rdAdopted) return m.userData.rdAdopted as THREE.Material;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const wet = clamp01(o.wettable ?? 1), por = clamp01(o.porosity ?? 0.5);
    if (o.vertexAO) {
      chain(m, 'roads-vao', {}, (sh) => {
        sh.fragmentShader = inject(inject(sh.fragmentShader, 'color_fragment', '#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)\ndiffuseColor.a = opacity;\n#endif'), 'aomap_fragment',
          '#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)\nreflectedLight.indirectDiffuse *= vColor.a; reflectedLight.indirectSpecular *= vColor.a; reflectedLight.directDiffuse *= mix(1.0, vColor.a, 0.6);\n#endif');
      });
    }
    const ext: Record<string, unknown> = {};
    if (o.wettable !== undefined) ext.wettable = wet;
    if (o.porosity !== undefined) ext.porosity = por;
    if (o.nightEmissive) ext.nightEmissive = true;
    const before = m.onBeforeCompile;
    const out = extend(m, ext);
    const hostNight = !!o.nightEmissive && (out !== m || m.onBeforeCompile !== before);
    if ((out as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      const own = { ...env, rdAdoptWet: env.rdWet, rdAdoptNight: env.rdNight, rdAdopted: { value: new THREE.Vector4(wet, por, 0, o.nightEmissive && !hostNight ? 1 : 0) } };
      chain(out, 'roads-adopt-1', own, (sh) => {
        // Layers that already shade their own wetness from rdWet keep it.
        const callerWets = Object.entries(sh.uniforms).some(([k]) => /wet/i.test(k) && new RegExp(`\\b${k}\\b`).test(sh.fragmentShader));
        const hosted = hostWets(out, sh.fragmentShader) || callerWets;
        // Private aliases: the caller's shader may declare rdWet and friends itself.
        let f = inject(sh.fragmentShader, 'common', 'uniform vec4 rdAdopted; uniform float rdAdoptWet; uniform float rdAdoptNight;');
        f = inject(f, 'emissivemap_fragment', hosted ? FALLBACK_NIGHT : FALLBACK_WET);
        sh.fragmentShader = f;
      }, () => (hostWets(out) ? ':w' : ''));
    }
    Object.defineProperty(m.userData, 'rdAdopted', { value: out, enumerable: false, configurable: true });
    return out;
  };

  return {
    solid, ready, stats, adopt, hostWet: () => hostWets(),
    uniforms: { ...env, rdWaterY: u.rdWaterY },
    variant: (ch) => (ch === 'solid:ground' || ch.startsWith('solid:ground:') ? (ground ??= make(true)) : ch.startsWith('solid:') ? { ...solid, castShadow: false } : null),
    dispose: () => { disposed = true; solid.material.dispose(); ground?.material.dispose(); },
  };
}
