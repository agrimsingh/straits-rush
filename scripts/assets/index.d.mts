import type { AssetIndex } from '../../src/core/assets-io';
export function buildIndex(dir?: string, o?: object): AssetIndex;
export function summarize(idx: AssetIndex, o?: { hosting?: boolean }): string;
export function mountOf(rel: string, t: object, bytes: number): object | null;
export function holdsRelease(dir: string, rel: string): boolean;
export function saveIndex(idx: AssetIndex, dir?: string): boolean;
