import { bearingToHeading, toX, toZ } from '../core/geo';

export interface StartSpec { kind: 'here' | 'at' | 'id'; id?: string; x?: number; y?: number; z?: number; heading?: number; pitch?: number }

/** Parses ?walk= and ?fly= values. Bearings and pitch are degrees. */
export function parseStart(v: string | null, pitch: string | null = null, aerial = false): StartSpec | null {
  if (v === null || v === '0' || v === 'false' || v === 'off') return null;
  const rad = (d: string | number | null | undefined) => (d === null || d === undefined || d === '' || !Number.isFinite(Number(d)) ? undefined : (Number(d) * Math.PI) / 180);
  const head = (d: number | undefined) => (d === undefined || !Number.isFinite(d) ? undefined : bearingToHeading(d));
  const p = rad(pitch);
  if (['', '1', 'true', 'on'].includes(v)) return { kind: 'here', pitch: p };
  const geo = /^geo[:,]/.test(v);
  const n = (geo ? v.slice(4) : v).split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));
  if (n.length < 2 || n.some((q) => !Number.isFinite(q))) return { kind: 'id', id: v, pitch: p };
  if (geo || (n.length <= 3 && Math.abs(n[0] - 1.3) < 0.3 && Math.abs(n[1] - 103.8) < 0.4)) return { kind: 'at', x: toX(n[1]), z: toZ(n[0]), heading: head(n[2]), pitch: p };
  if (aerial || n.length >= 4) return { kind: 'at', x: n[0], y: n[1], z: n[2], heading: head(n[3]), pitch: rad(n[4]) ?? p };
  return { kind: 'at', x: n[0], z: n[1], heading: head(n[2]), pitch: p };
}
