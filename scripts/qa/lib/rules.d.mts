type V = ['fail' | 'warn', string, string][];
export interface FrameStats { mean: number; std: number; black: number; white: number; dominant: number; edges: number; colors: number; magenta: number }
export interface Timing { frames: number; medianMs: number; p95Ms: number; maxMs: number; long: number; fps: number }
export function frameStats(px: Uint8Array, w: number, h: number): FrameStats;
export function frameVerdict(s: FrameStats, o?: { night?: boolean; drawCalls?: number }): V;
export function timingStats(ms: number[], longMs?: number): Timing;
export function timingVerdict(t: Timing, o?: { software?: boolean; tier?: string }): V;
export function leakVerdict(samples: Record<string, number>[]): V;
export function menuSystem(modules: { kind: string; id?: string; slot?: string; stub?: boolean; file?: string }[], live?: { id: string; slot?: string; stub?: boolean }[]): { id?: string; slot?: string; file?: string } | null;
