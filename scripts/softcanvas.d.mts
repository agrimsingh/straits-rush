import type { Plugin } from 'vite';
export function softCanvasPlugin(): Plugin;
export function wantsSoftCanvas(rel: string): boolean;
export function rewrite(code: string): string | null;
export function liveCanvases(): string[];
