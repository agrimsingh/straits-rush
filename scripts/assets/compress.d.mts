export function compressGlb(input: Buffer | string, o?: object): Promise<{ glb: Buffer; trianglesBefore: number; trianglesAfter: number }>;
