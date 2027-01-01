// The Straits View stretch's side of the swap: the earlier face it keeps apart and the hedges each look grows.
import type * as THREE from 'three';
import type { Route } from '../../../lookdev/stretch/dress/site';
import type { BedSpec, TreeSpec } from '../../../lookdev/stretches/straitsview/foliage';
import { HEDGE as h, link, type Look } from './flag';

export function hedges(R: Route, s0: number, s1: number): BedSpec[] {
  const out: BedSpec[] = [];
  for (let a = s0 + 0.3; a < s1 - 0.31;) {
    const b = Math.min(s1 - 0.3, a + 22), n = Math.max(1, Math.ceil((b - a) / 2));
    const at = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    out.push({ kind: 'hedge', height: h.h, inner: at.map((s) => R.out(s, -1, h.e0, h.y)), outer: at.map((s) => R.out(s, -1, h.e1, h.y)), at: a, lean: 0.4 });
    a = b;
  }
  return out;
}

/** Prepares the swap for a wall ride, or returns null when the earlier face stays. */
export function hostWall(R: Route, wall: { s0: number; s1: number } | undefined) {
  if (!wall || !link.mode) return null;
  const faces: THREE.Object3D[] = [];
  return {
    keep: link.mode === 'dev', faces,
    // One group per bed, so the far end of the hedge drops detail first.
    extra: hedges(R, wall.s0, wall.s1).map((b) => ({ trees: [] as TreeSpec[], beds: [b] })),
    /** Hands the earlier faces and the grown hedge over; returns the undo. */
    attach(grown: THREE.Object3D[], shadows: boolean) {
      link.host({ shadows, show(look: Look | null) { for (const f of faces) f.visible = !look; for (const g of grown) g.visible = !!look; } });
      return () => link.host(null);
    },
  };
}
