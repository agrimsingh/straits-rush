export interface Img { width: number; height: number; data: Uint8Array }
export function checker(n: number, a?: number[], b?: number[], alpha?: boolean): Img;
export function sampleGlb(seg?: number, png?: Buffer): Buffer;
export function sampleHdr(w?: number, h?: number): Buffer;
