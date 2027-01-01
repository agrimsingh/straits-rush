// Skinning and builder code added to the shared material.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../../render/lighting/shared';
import type { CustomShader, FigureShader, MaterialOpts } from './api';

const FIG_UV = `
vec2 photoUv; vec3 photoN;
vec3 photoP = photoFigure(position, uv, photoUv, photoN);
#ifdef USE_MAP
vMapUv = photoUv;
#endif
#ifdef USE_ALPHAMAP
vAlphaMapUv = photoUv;
#endif
#ifdef USE_NORMALMAP
vNormalMapUv = photoUv;
#endif
#ifdef USE_ROUGHNESSMAP
vRoughnessMapUv = photoUv;
#endif
`;

const shaderIds = new Map<string, number>();
/** Program key for injected vertex code. */
function keyOf(src: string) { let k = shaderIds.get(src); if (k === undefined) shaderIds.set(src, (k = shaderIds.size)); return k; }

/** Runs custom vertex code after a figure or body has placed the vertex. */
export function moveFigure(fig: FigureShader, k: CustomShader): FigureShader {
  return {
    uniforms: { ...fig.uniforms, ...k.uniforms },
    vertex: `${fig.vertex.replace(/\bphotoFigure\b/g, 'photoPlaced')}
${k.vertexPars ?? ''}
vec3 photoFigure(vec3 at, vec2 uv, out vec2 outUv, out vec3 outN) {
  vec3 transformed = photoPlaced(at, uv, outUv, outN);
  {
${k.vertex}
  }
  return transformed;
}`,
  };
}

/** Depth material for casting figure shadows. */
export function figureDepth(o: MaterialOpts): THREE.Material {
  const fig = o.figure!;
  const m = new THREE.MeshDepthMaterial({ map: o.map, alphaMap: o.alphaMap ?? null, alphaTest: o.cutoff || 0.5 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, fig.uniforms);
    sh.vertexShader = inject(inject(inject(sh.vertexShader, 'common', fig.vertex), 'uv_vertex', FIG_UV), 'begin_vertex', 'transformed = photoP;');
  };
  const key = `photo-depth:${keyOf(fig.vertex)}`;
  m.customProgramCacheKey = () => key;
  return m;
}

const BEGIN = '#include <lights_fragment_begin>', ANCHOR = '// photo-anchor';
/**
 * The shared material expands the lighting chunk. Keep its tag in place for builders that extend the
 * returned material, so their `inject` calls still find it.
 */
export function keepAnchor(m: THREE.Material) {
  if ((m as THREE.ShaderMaterial).isShaderMaterial) return;
  extendMaterial(m, { id: 'photo-anchor-a', order: 49, apply(sh) { sh.fragmentShader = sh.fragmentShader.replace(BEGIN, `${ANCHOR}\n${BEGIN}`); } });
  extendMaterial(m, { id: 'photo-anchor-b', order: 50, apply(sh) {
    const f = sh.fragmentShader;
    sh.fragmentShader = f.includes(BEGIN) ? f.replace(ANCHOR, '') : f.replace(ANCHOR, `${ANCHOR}\n${BEGIN}`);
  } });
  extendMaterial(m, { id: 'photo-anchor-c', order: 1900, apply(sh) {
    const f = sh.fragmentShader;
    if (f.includes(ANCHOR)) sh.fragmentShader = f.replace(BEGIN, '').replace(ANCHOR, '');
  } });
}

/** Adds body skinning to a built-in material. False when the material is a custom shader. */
export function addSkin(m: THREE.Material, b: FigureShader): boolean {
  if ((m as THREE.ShaderMaterial).isShaderMaterial) return false;
  extendMaterial(m, {
    id: `photo-skin:${keyOf(b.vertex)}`, order: -100, uniforms: b.uniforms,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', b.vertex);
      v = inject(v, 'uv_vertex', FIG_UV);
      if (v.includes('#include <beginnormal_vertex>')) v = inject(v, 'beginnormal_vertex', 'objectNormal = photoN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = photoP;');
    },
  });
  return true;
}

export function addCustom(m: THREE.Material, k: CustomShader) {
  extendMaterial(m, {
    id: `photo-custom:${k.id}`, order: -80, uniforms: k.uniforms,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', k.vertexPars ?? '');
      if (k.vertex) {
        // Run once, before the normal is used, keeping the result for the position.
        if (v.includes('#include <beginnormal_vertex>')) {
          v = inject(v, 'beginnormal_vertex', `vec3 photoMoved; { vec3 transformed = vec3(position);\n${k.vertex}\nphotoMoved = transformed; }`);
          v = inject(v, 'begin_vertex', 'transformed = photoMoved;');
        } else v = inject(v, 'begin_vertex', k.vertex);
      }
      let f = inject(sh.fragmentShader, 'common', `vec3 photoNormal = vec3(0.0); float photoAO = 1.0;\n${k.fragmentPars ?? ''}`);
      f = inject(f, 'alphatest_fragment', k.fragment ?? '', 'before');
      if (f.includes('#include <normal_fragment_maps>')) f = inject(f, 'normal_fragment_maps', 'if (dot(photoNormal, photoNormal) > 0.0) normal = normalize(mat3(viewMatrix) * photoNormal);');
      sh.vertexShader = v; sh.fragmentShader = f;
    },
  });
  // After the shared material, which may rewrite the lighting.
  extendMaterial(m, {
    id: 'photo-custom-ao', order: 400,
    apply(sh) {
      const ao = sh.fragmentShader.includes('psL.a') ? 'reflectedLight.indirectDiffuse *= photoAO; reflectedLight.directDiffuse *= mix(1.0, photoAO, psL.a);' : 'reflectedLight.indirectDiffuse *= photoAO;';
      sh.fragmentShader = sh.fragmentShader.replace(/vec3 outgoingLight =/, (q) => `${ao}\n${q}`);
    },
  });
}
