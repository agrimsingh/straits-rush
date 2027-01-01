export const FRAME_CAP_MS: number;
export function sampleFrames(o: { ms: number; warm?: number; lead?: number; least?: number; cap?: number }, onStart?: () => void): Promise<{ frames: number[]; waitMs: number }>;
