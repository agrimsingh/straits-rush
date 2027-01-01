import type { Finding } from './common.mjs';
export interface DiscoveredModule { file: string; kind: string; id?: string; slot?: string; stub?: boolean; owner: string; opaque?: boolean }
export function discoveryKind(file: string): string | null;
export function checkContract(files: string[], read: (file: string) => string): { findings: Finding[]; modules: DiscoveredModule[] };
export function checkRepoContract(root: string, files: string[]): { findings: Finding[]; modules: DiscoveredModule[] };
