export const LIVE_FAILED: number;
export function gpuError(text: string): string | null;
export function liveVerdict(r: { lost?: boolean; gpuErrors?: string[]; error?: string; frames?: number; drawCalls?: number; emptyMs?: number }): string[];
export function affectsRendering(f: string): boolean;
export function wantsLive(o: { smoke?: boolean; skip?: boolean; mac?: boolean; files?: string[] }): boolean;
export function liveQueries(base: string, extra?: string): { extra: string; query: string }[];
