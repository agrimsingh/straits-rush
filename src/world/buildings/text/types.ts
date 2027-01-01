import type * as THREE from 'three';
import type { TextReq } from '../core/sink';

/** Rectangle in atlas UV space (v up, like WebGL). The lettering fills the rectangle and matches req.aspect. */
export interface TextSlot { u0: number; v0: number; u1: number; v1: number }

/** Shared text atlas. The red channel holds coverage (or a signed distance when `sdf`). */
export interface TextAtlas {
  texture: THREE.Texture;
  /** true when the red channel is a signed distance field with the edge at 0.5 */
  sdf: boolean;
  /** Optional preparation, e.g. loading fonts. `read` loads an asset path relative to /__cursor/assets/. */
  ready?(): Promise<void>;
  /** Acquire (ref-counted) a slot; null when full. */
  acquire(req: TextReq): TextSlot | null;
  release(req: TextReq): void;
  /** Flush pending uploads. Called once after a batch of acquires. */
  flush(): void;
  dispose(): void;
}
export interface TextAtlasOptions { size: number; read: (path: string) => Promise<ArrayBuffer> }
