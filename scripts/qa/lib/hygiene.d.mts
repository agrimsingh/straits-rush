import type { Finding } from './common.mjs';
export function sizeVerdict(bytes: number): 'pass' | 'warn' | 'fail';
export function gzipSize(files: Iterable<[string, Buffer]>): Promise<number>;
export function checkFiles(entries: Iterable<[string, Buffer]>): Finding[];
export function repoHealth(root: string, files: string[], ts?: unknown): Promise<{ size: { gzipBytes: number; rawBytes: number; files: number }; hygiene: Finding[] }>;
export function checkPurity(file: string, text: string): Finding[];
