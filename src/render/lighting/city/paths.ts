import type { Material } from 'three';
import { SR_GLSL, extendMaterial, inject } from '../shared';
import { CITY_VERTEX_PARS, cityPars } from './glsl';

/** Gather local lights per vertex for dense foliage instead of per pixel. */
export function foliageLight(s0: number, sh: { vertexShader: string; fragmentShader: string }, leaf: string): boolean {
  const v = sh.vertexShader;
  if (!v.includes('#include <project_vertex>') || !v.includes('#include <common>')) return false;
  const pars = `${SR_GLSL}\nuniform highp sampler2D srCityData;\nuniform sampler2D srCityPools;\n${cityPars(s0)}${CITY_VERTEX_PARS}`;
  const body = 'srCityGather(transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz));';
  sh.vertexShader = inject(inject(v, 'common', pars), 'project_vertex', body);
  sh.fragmentShader = `#define SRC_VERTEX\n#define SRC_LEAF (${leaf})\nvarying vec4 vSrcA;\nvarying vec3 vSrcB;\n${sh.fragmentShader}`;
  return true;
}

const CHEAP = /(^|[:_-])(decal|decals|fence|fences|grass|cheap)($|[:_-])/;

/** Decals, fences and other minor surfaces take diffuse light from the few strongest lights only. */
export function cheapLight(m: Material, role: string): void {
  if (!CHEAP.test(role)) return;
  extendMaterial(m, { id: 'city-cheap', order: 50, apply(sh) { sh.fragmentShader = `#define SRC_CHEAP\n${sh.fragmentShader}`; } });
}
