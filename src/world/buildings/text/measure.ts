// Worker-safe text measurement shared by generators and the atlas.
import type { FontFace } from '../core/sink';

/** Advance widths of ASCII 32..126 in 1/50 em, base-63. */
const ALPHA = '#0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const ADV: Record<FontFace, string> = {
  "bold": "CDNVSjbDGGQSEFDKSSSSSSSSSSDDSSSNiYWVaRQZbJGWRkedUdWRSbWmXVSFKFRLITVPVTJVWEEUEmWUVVMOLWSgTSOJQJS",
  "sans": "EFOVTfZEFFTVFAFRVNUSVTURTUFHVUVTbYUYYSPdbDDVOgcdSfTTPWYpUUSGQGPPIPTNTQFTQCCPCdRRTTILDRNZNNOHFHS",
  "serif": "AGKRQhZAHHLQEGEGOHQQQQPNOQEEQQQOhVTTVRQWYEKWQdWXRXUPUVVjUTRGGGQQJPSOSOGQSDDSDhSQSRLLHRPcRQMGCGQ",
  "condensed": "BBGPNmS7FFKLAFBKQIOOPOQKPPCDJLJNkQSRSLKSTDGRLYRSRSSOLSPYONLGKFMHELOMNMFNOCCOCaONOOHKGNKTLLIHCHN",
  "script": "CJORRidDJJUREFEDRRRRRRRRRRHHRRRQjbXWbVUdeJJaWlcdWcYSWaYqaYWKDKRMGWUPWQJSWHGTHlXUUVRPKXShTSRLRLR",
  "mono": "UUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUUU"
};
const CAP: Record<FontFace, number> = { bold: 0.714, sans: 0.7, serif: 0.66, condensed: 0.81, script: 0.714, mono: 0.7 };

export const isHanChar = (c: number) => (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef) || (c >= 0xac00 && c <= 0xd7af);
export const isTamilChar = (c: number) => c >= 0xb80 && c <= 0xbff;

/** Relative size and vertical shift (em) that balance scripts sharing one line. */
export const hanScale = (face: FontFace) => (CAP[face] ?? 0.72) * 1.32;
export const TAMIL_SCALE = 1.08;
/** Ink height of one line in em, and the weight of secondary lines. */
export const lineEm = (text: string, face: FontFace) => {
  let han = false, ta = false, low = false;
  for (const ch of text) { const c = ch.codePointAt(0)!; if (isHanChar(c)) han = true; else if (isTamilChar(c)) ta = true; else if ('gjpqy'.includes(ch)) low = true; }
  if (ta) return 1.25;
  if (han) return hanScale(face) * 0.94;
  return (CAP[face] ?? 0.72) + (low ? 0.2 : 0.04);
};
export const subWeight = (sub: string) => (/[\u0b80-\u0bff]/.test(sub) ? 1.0 : /[\u3400-\u9fff]/.test(sub) ? 0.85 : 0.75);
export const LINE_GAP = 0.3;
/** A line starting with this mark is set with wide letter spacing, in em. */
export const WIDE = '\ue000', WIDE_TRACK = 0.22;

const tables = new Map<string, Float32Array>();
function table(face: FontFace) {
  let t = tables.get(face);
  if (!t) { const s = ADV[face] ?? ADV.bold; t = Float32Array.from(s, (ch) => ALPHA.indexOf(ch) / 50); tables.set(face, t); }
  return t;
}

/** Approximate advance of a line in em. */
export function measureEm(text: string, face: FontFace = 'bold'): number {
  const t = table(face), hs = hanScale(face);
  let w = 0;
  if (text[0] === WIDE) { text = text.slice(1); w = WIDE_TRACK * Math.max(0, [...text].length - 1); }
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c >= 32 && c < 127) w += t[c - 32];
    else if (isHanChar(c)) w += hs;
    else if (isTamilChar(c)) w += 0.86 * TAMIL_SCALE;
    else w += 0.58;
  }
  return w;
}

/** Width / height of the stacked layout of one or two lines, as the atlas draws it. */
export function estimateAspect(main: string, sub?: string, face: FontFace = 'bold'): number {
  const h1 = lineEm(main, face), w1 = measureEm(main, face);
  if (!sub) return w1 / h1;
  const k = subWeight(sub), h2 = lineEm(sub, face) * k, w2 = measureEm(sub, face) * k;
  return Math.max(w1, w2) / (h1 + h2 + LINE_GAP * h2 + 0.06);
}
