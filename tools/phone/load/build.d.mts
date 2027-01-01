import type { Plugin } from 'vite';
export interface PhonePlan { kept: string[] | null; world: Record<string, string>; views: boolean; landmarks: boolean }
export function plan(root: string): PhonePlan;
export function usesSecondArg(code: string): boolean;
export function rewrite(file: string, code: string, p: PhonePlan): string | null;
export function fits(root: string): boolean;
export function rewriteEntry(code: string, url: string): string;
export function phoneBuildPlugin(): Plugin;
