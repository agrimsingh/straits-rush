import type { Finding } from '../common.mjs';
export function wantsMemory(o: { asked?: boolean; quick?: boolean; only?: string[]; skip?: string[]; inGate?: boolean }): boolean;
export function gateResult(r: { code: number; out: string; timedOut?: boolean }, rep: unknown, asked: boolean): { skipped?: boolean; findings: Finding[]; summary: string; data?: unknown };
