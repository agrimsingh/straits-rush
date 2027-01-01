/** Draws the bodies of two packs as one cast. */
import type { Batch, Piece, Prop } from '../pedfit/batch';

export class Pair {
  readonly bodies: Piece[][];
  private second: Batch | null = null;
  private cur: Batch;
  private split: number;

  constructor(readonly first: Batch) { this.cur = first; this.bodies = [...first.bodies]; this.split = this.bodies.length; }
  join(b: Batch) { this.second = b; this.bodies.push(...b.bodies); }
  get joined() { return !!this.second; }
  private of(i: number) { return i < this.split ? this.first : this.second!; }

  get n() { return this.first.n + (this.second?.n ?? 0); }
  get tris() { return this.first.tris + (this.second?.tris ?? 0); }
  get bytes() { return this.first.bytes + (this.second?.bytes ?? 0); }
  get proven() { return this.first.proven; }
  get broken() { return this.first.broken; }
  get inst() { return this.cur.inst; }
  get props(): Map<Prop, Piece> { return this.cur.props; }
  begin(x: number, y: number, z: number) { this.first.begin(x, y, z); this.second?.begin(x, y, z); }
  /** Whether body `i` fits at level `lvl`. */
  room(i: number, lvl: number) { return this.of(i).fits(this.bodies[i]![lvl]!); }
  /** Opens a row for body `i`; what follows goes to the same pack. `who` keeps that row, so the triangle list rarely changes. */
  openFor(i: number, P: Float32Array, l: number, r: number, who?: object) { this.cur = this.of(i); return this.cur.open(P, l, r, who); }
  add(p: Piece) { this.cur.add(p); }
  cast(p: Piece) { this.cur.cast(p); }
  end() { return this.first.end() + (this.second?.end() ?? 0); }
  hide() { this.first.mesh.visible = false; if (this.second) this.second.mesh.visible = false; }
  dispose() { this.first.dispose(); this.second?.dispose(); }
}
