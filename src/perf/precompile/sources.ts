/**
 * Keeps the source ids of custom shaders alive, so that a held program can be found again.
 *
 * three numbers each distinct `ShaderMaterial` source and starts the program's cache key with those
 * numbers. It forgets them once the last material using the source is disposed, after which the same
 * source gets new numbers and a held program is never found again.
 */
import * as THREE from 'three';
import type { GlProgram } from './glBackend';

/** `vertex,fragment` ids at the start of a custom program's cache key; '' for built-in shaders. */
export function sourceIds(p: GlProgram): string {
  return /^\d+,\d+(?=,)/.exec(p.cacheKey ?? '')?.[0] ?? '';
}

/** Answers every lookup with one program, so three records the sources and builds nothing. */
class Lookup extends Map<string, GlProgram> {
  key = '';
  program: GlProgram | undefined;
  override get(key: string) { this.key = key; return this.program; }
}

const MAX_HELD = 1000;

export class SourceHold {
  private held = new Set<string>();
  private lookup = new Lookup();
  private material: THREE.RawShaderMaterial | null = null;
  private mesh: THREE.Mesh | null = null;
  private camera = new THREE.Camera();
  private off = false;

  constructor(private r: THREE.WebGLRenderer) {}

  get size() { return this.held.size; }
  has(p: GlProgram) { return this.held.has(sourceIds(p)); }

  /** Hold the sources `m` was compiled from for the rest of the session. */
  hold(m: THREE.Material, p: GlProgram) {
    const ids = sourceIds(p), s = m as THREE.ShaderMaterial;
    if (!ids || this.held.has(ids) || this.off || this.held.size >= MAX_HELD || !s.isShaderMaterial) return;
    try {
      if (!this.mesh && !this.init(m, p)) { this.off = true; return; }
      const mat = this.material!, l = this.lookup, before = this.r.info.programs?.length;
      mat.vertexShader = s.vertexShader; mat.fragmentShader = s.fragmentShader;
      l.key = ''; l.program = p;
      try { this.r.compile(this.mesh!, this.camera); } finally { l.program = undefined; }
      const got = sourceIds({ cacheKey: l.key } as GlProgram);
      if (!got || this.r.info.programs?.length !== before) { this.off = true; return; }
      // Differs from `ids` only when the source changed after `p` was built.
      this.held.add(got);
    } catch (err) {
      this.off = true;
      console.warn('[perf] custom shader programs will not be held', err);
    }
  }

  private init(m: THREE.Material, p: GlProgram): boolean {
    const props = this.r.properties;
    // Relies on how three 0.188 looks programs up per material.
    if (typeof this.r.compile !== 'function' || (props.get(m) as any).programs?.get?.(p.cacheKey) !== p) return false;
    const mat = this.material = new THREE.RawShaderMaterial();
    mat.name = 'perf-sources';
    Object.assign(props.get(mat) as object, { programs: this.lookup, programVariants: new Map(), uniforms: mat.uniforms });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    return true;
  }
}

const holds = new WeakMap<object, SourceHold>();
/** One per renderer, shared by every backend that compiles with it. */
export function sourceHold(r: THREE.WebGLRenderer): SourceHold {
  let h = holds.get(r);
  if (!h) holds.set(r, (h = new SourceHold(r)));
  return h;
}
