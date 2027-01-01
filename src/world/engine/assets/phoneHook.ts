import type * as THREE from 'three';
import type { AssetIO } from '../../../core/assets-io';
import type { TextureOptions } from './types';

type Read = (path: string) => Promise<ArrayBuffer>;
export interface KtxLike { isKTX2Loader: boolean; parse(buf: ArrayBuffer, ok: (t: THREE.Texture) => void, fail: (e: any) => void): void; load(...a: any[]): void; parseAsync(buf: ArrayBuffer): Promise<THREE.Texture> }

/** Filled in by the phone version before the first Assets exists. Stays null on desktop. */
export interface PhoneAssetHook {
  attach(r: THREE.WebGLRenderer | undefined): void;
  /** Path to read for a binary, JSON or glTF asset. */
  path(path: string): string;
  /** Longest edge for a texture or the textures of a glTF. */
  maxSize(path: string, max: number): number;
  ktx(r: THREE.WebGLRenderer | undefined, max: number, path?: string): KtxLike;
  /** null leaves the texture to the ordinary path. */
  texture(r: THREE.WebGLRenderer | undefined, path: string, o: TextureOptions, max: number, read: Read, io: AssetIO, anisotropy: number): Promise<THREE.Texture> | null;
  uploaded(r: THREE.WebGLRenderer, textures: Iterable<THREE.Texture>): void;
}

export const phoneAssets: { hook: PhoneAssetHook | null } = { hook: null };
