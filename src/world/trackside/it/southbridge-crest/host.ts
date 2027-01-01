// Switches the crossing beside the crest inside the fitted streetscape.
import type * as THREE from 'three';
import type { CrowdsService } from '../../../crowds/api';
import { houseCrowd } from '../../../roads/iterate/canal-fit/crowd';
import type { Fit, Spot } from '../../../roads/iterate/canal-fit/site';
import { vergeHook } from '../../../vegetation/dense/verges/look';
import type { Trackside } from '../../types';
import type { Locator } from '../street-c/site';
import { cutWalls, lowCrest } from './crest';
import { BUILDS, type Mode } from './flag';
import { holder, join } from './live';

export const OLD = 'crest0', NEW = 'crest1';

/** The builds of the crossing to lay out, each under its own tag. */
export function crestBuilds(mode: Mode, raised: (f: Fit) => void): [string, (f: Fit) => void][] {
  return mode === 'dev' ? [[OLD, raised], [NEW, lowCrest]] : [[NEW, lowCrest]];
}

export class CrestHost {
  private held;
  private redraw: ((keep: (id: string) => boolean) => void) | null = null;
  private on = true;
  private undo: (() => void) | null = null;
  private housed: ReturnType<typeof houseCrowd> | null = null;
  private spots: () => Spot[] = () => [];

  constructor(private mode: Mode, root: THREE.Object3D, private ts: Trackside, private L: Locator) {
    this.held = holder(root, 'canal-fit');
    if (mode === 'dev') vergeHook.live = (redraw) => { this.redraw = redraw; this.beds(); };
  }
  /** Where the meshes of a build go. */
  parent(f: Fit) { return f.tag === OLD ? this.held.of(null) : f.tag === NEW ? this.held.of(BUILDS[0]) : null; }
  private beds() {
    const off = `canal-fit-${this.on ? OLD : NEW}`;
    this.redraw?.((id) => !id.startsWith(off));
  }
  /** Houses the onlookers of the chosen build. */
  crowd(svc: CrowdsService, owner: string, fits: Fit[], taken: (x: number, y: number, z: number) => { side: number } | null) {
    this.spots = () => fits.filter((f) => f.tag !== (this.on ? OLD : NEW)).flatMap((f) => f.spots).map((s) => ({ ...s }));
    return (this.housed = houseCrowd(svc, owner, this.spots(), taken));
  }
  start() {
    let first = true;
    const leave = join(this.mode, (how) => {
      const on = !!how;
      if (!first && on === this.on) return;
      const changed = on !== this.on;
      first = false; this.on = on;
      this.held.show(on ? BUILDS[0] : null);
      this.undo?.(); this.undo = on ? cutWalls(this.ts, this.L) : null;
      this.beds();
      if (changed) this.housed?.swap(this.spots());
    });
    return () => { leave(); this.undo?.(); this.housed?.dispose(); if (this.mode === 'dev') vergeHook.live = null; };
  }
}
