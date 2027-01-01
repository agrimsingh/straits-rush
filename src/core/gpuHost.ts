import type { WebGLRenderer } from 'three';

/** The game's renderer, for code that only needs GPU capabilities and would otherwise open another context. */
export const gpuHost: { renderer: WebGLRenderer | null } = { renderer: null };
