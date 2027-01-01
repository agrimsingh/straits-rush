import * as THREE from 'three';

export type Role = 'solid' | 'soft' | 'water' | 'skip';

const SKY = /(^|[^a-z])(sky|skydome|backdrop\w*|matte|skybox|skysphere|clouds?|atmos\w*|stars|starfield|sun|moon|aurora|horizon)([^a-z]|$)/i;
const FX = /(^|[^a-z])(fx|vfx|kartfx|particles?|sparks?|rain|raindrops|splash\w*|smoke|dust|mist|glow|halo|flare|beam|godrays?|trail|wake|foam|blobshadow|contactshadow|shadowblob|decal-shadow|shadow(caster|proxy|catcher)?|overlay|gizmo|helper)([^a-z]|$)/i;
const WATER = /(^|[^a-z])(water|ocean|sea|seawater|river|lake|pond|lagoon|watersurface)([^a-z]|$)|water(body|surface|mesh|plane)/i;

/** Readable ancestry path, e.g. city/tiles/roads:1_2/asphalt. */
export function pathOf(o: THREE.Object3D, mat?: THREE.Material): string {
  const parts: string[] = [];
  for (let p: THREE.Object3D | null = o, i = 0; p && p.parent && i < 12; p = p.parent, i++) if (p.name) parts.unshift(p.name);
  if (!o.name) parts.push(`${mat?.name || o.type}#${o.id}`);
  return parts.slice(-4).join('/');
}

/** userData.vprobe = 'ignore' | 'solid' | 'soft' | 'water' | false on an object or material overrides classification. */
function override(o: THREE.Object3D, m: THREE.Material): string | undefined {
  const read = (u: any) => (u?.vprobe === false || u?.vprobeIgnore ? 'ignore' : typeof u?.vprobe === 'string' ? u.vprobe : undefined);
  const own = read(m.userData);
  if (own) return own;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) { const v = read(p.userData); if (v) return v; }
  return undefined;
}

export function ancestryNames(o: THREE.Object3D, depth = 5): string {
  let s = '';
  for (let p: THREE.Object3D | null = o, i = 0; p && p.parent && i < depth; p = p.parent, i++) if (p.name) s += ` ${p.name}`;
  return s;
}

export function worldBox(mesh: THREE.Mesh, out = new THREE.Box3()): THREE.Box3 {
  const m = mesh as any;
  if (m.isInstancedMesh || m.isBatchedMesh) {
    if (!m.boundingBox) m.computeBoundingBox();
    out.copy(m.boundingBox);
  } else {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    out.copy(g.boundingBox!);
  }
  return out.applyMatrix4(mesh.matrixWorld);
}

const size = new THREE.Vector3();
const FX_ROOT = /^(fx|vfx|kartfx|particles)$/i;
function inFx(o: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.perfLayer === 'fx' || FX_ROOT.test(p.name)) return true;
  return false;
}

/** Coarse appearance key: two coplanar surfaces that look identical cannot visibly fight. */
export function lookOf(mat: THREE.Material): string {
  const m = mat as any;
  return [mat.type, mat.name, m.color?.getHexString?.(), m.emissive?.getHexString?.(), m.map?.uuid, m.vertexColors ? 'vc' : '', m.customProgramCacheKey?.()].join('|');
}

export function roleOf(mesh: THREE.Mesh, mat: THREE.Material, box: THREE.Box3): Role {
  const m = mat as any;
  if (!m || !m.visible || m.colorWrite === false || m.wireframe) return 'skip';
  const ov = override(mesh, mat);
  if (ov === 'ignore') return 'skip';
  if (ov === 'solid' || ov === 'soft' || ov === 'water') return ov;
  const own = `${mesh.name} ${mat.name}`;
  const custom = !!(m.isShaderMaterial || m.isRawMaterial || m.isRawShaderMaterial);
  box.getSize(size);
  const extent = Math.max(size.x, size.z);
  if (m.userData?.water || (WATER.test(own) && size.y < Math.max(20, extent * 0.2))) return 'water';
  if (m.depthTest === false) return 'skip';
  if (mesh.userData.skyDome || SKY.test(own) || (SKY.test(ancestryNames(mesh, 3)) && (custom || !m.depthWrite))) return 'skip';
  // Sky domes: a huge volume seen from inside, or a huge unlit shell that ignores depth.
  if (extent > 1500 && size.y > 300 && (m.side === THREE.BackSide || !m.depthWrite || custom || m.isMeshBasicMaterial)) return 'skip';
    if (m.blending !== THREE.NormalBlending && m.blending !== THREE.NoBlending) return 'skip';
  if (m.depthWrite === false) return (m.transparent && m.opacity > 0.05 && extent > 300 && size.y < 5) ? 'soft' : 'skip';
  if (FX.test(own) || inFx(mesh)) return 'skip';
  if (m.opacity <= 0.05) return 'skip';
  if (m.transparent && m.opacity < 0.98) return 'soft';
  if (m.alphaTest > 0 || m.alphaToCoverage || m.alphaHash) return 'soft';
  if (custom) return extent > 1000 && size.y < 50 ? 'water' : 'soft';
  return 'solid';
}

export const materialsOf = (mesh: THREE.Mesh): THREE.Material[] => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]);
