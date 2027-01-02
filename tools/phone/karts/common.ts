import * as THREE from 'three';
import { createEnv } from '../../../src/core/env';
import { DefaultMaterials } from '../../../src/core/materials';
import { QUALITY_PRESETS } from '../../../src/core/quality';
import type { VehicleEnv } from '../../../src/vehicles/core/types';
import { Assets } from '../../../src/world/engine/assets';

declare global {
  interface Window { save(name: string, b64: string): Promise<void>; done?: string }
}

export function makeRenderer(w = 256, h = 256) {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(w, h, false);
  document.body.appendChild(r.domElement);
  return r;
}

export const makeEnv = (renderer: THREE.WebGLRenderer): VehicleEnv => ({ renderer, assets: new Assets(renderer), materials: new DefaultMaterials(), quality: structuredClone(QUALITY_PRESETS.medium), env: createEnv(14, 'clear'), studio: true });

export function b64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const save = (name: string, bytes: Uint8Array) => window.save(name, b64(bytes));
export const saveUrl = (name: string, url: string) => window.save(name, url.split(',')[1]);

export function main(fn: () => Promise<void>) {
  fn().then(() => { window.done = 'ok'; }, (e) => { window.done = String(e?.stack ?? e); });
}
