/** Whole-course minimap: static outline baked once, markers redrawn on top. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import type { RaceSession } from '../../core/world-types';
import type { EdgeService } from '../../sim/race/edge/types';
import { fitOutline, h } from '../core/dom';
import { gameplayOf, type RaceView } from '../core/raceView';

type Pt = { x: number; y: number; z: number };
const N = 320, K = isPhone() ? 1 : 2;
/** Heavier strokes keep a small map readable. */
const wt = () => (isPhone() ? phoneHud.mapWeight ?? 1 : 1);

/** Index ranges of the outline that pass clearly above another stretch. */
export function overpasses(pts: Pt[], loop: boolean, span = 5): [number, number][] {
  const n = pts.length, over: number[] = [], near = Math.max(8, span * 2);
  const side = (p: Pt, q: Pt, s: Pt) => (q.x - p.x) * (s.z - p.z) - (q.z - p.z) * (s.x - p.x);
  const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  for (let i = 0; i < n - 1; i++) for (let j = i + near; j < n - 1; j++) {
    if (loop && n - (j - i) < near) continue;
    if (cross(pts[i], pts[i + 1], pts[j], pts[j + 1])) { const dy = pts[i].y - pts[j].y; if (Math.abs(dy) > 2) over.push(dy > 0 ? i : j); }
  }
  over.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (const i of over) {
    const a = Math.max(0, i - span), b = Math.min(n - 1, i + span + 1), l = out[out.length - 1];
    if (l && a <= l[1]) l[1] = Math.max(l[1], b); else out.push([a, b]);
  }
  return out;
}

const at = (c: Pt): Pt => ({ x: c.x, y: c.y, z: c.z });

export class Minimap {
  el = h('canvas.hd-map', { width: N * K, height: N * K });
  private g = this.el.getContext('2d')!;
  private base = document.createElement('canvas');
  private fit = fitOutline([], N, N);
  private wait = 0;
  private ink = '#0C1B21'; private edge = '#060E12'; private sail = '#F3EDE1'; private beacon = '#FFB21E'; private loss = '#FF6A4D'; private echo = '#56C8F0'; private seek = '#F0519F'; private gateC = '#B07CFF';
  /** Extra staged markers for fixtures. */
  extra: { x: number; z: number; kind: 'echo' | 'hunter' | 'seeker' }[] = [];
  /** Staged rival positions by kart index. */
  staged = new Map<number, { x: number; z: number }>();

  build(r: RaceSession, root?: HTMLElement) {
    if (root) {
      const cs = getComputedStyle(root), tok = (k: string, d: string) => cs.getPropertyValue(`--hd-${k}`).trim() || cs.getPropertyValue(`--sr-${k}`).trim() || d;
      this.ink = tok('ink', this.ink); this.edge = tok('ink-deep', this.edge); this.sail = tok('sail', this.sail);
      this.beacon = tok('beacon', this.beacon); this.loss = tok('loss', this.loss); this.echo = tok('echo', this.echo); this.seek = tok('seek', this.seek); this.gateC = tok('gate', this.gateC);
    }
    const t = r.track, n = 240, prm = t.def.params ?? {}, course = gameplayOf(r.sim)?.course;
    let s0 = 0, s1 = t.length - 0.01;
    const from = course?.startP ?? prm.startS, to = course?.finishP ?? prm.finishS;
    if (!t.loop && to > 0 && to <= t.length + 1) { s1 = Math.min(s1, to); if (from > 0 && from < s1) s0 = from; }
    const S = (i: number) => s0 + ((s1 - s0) * i) / n;
    const pts = Array.from({ length: n + 1 }, (_, i) => at(t.sampleAt(S(i)).center));
    const branches = (t.def.shortcuts ?? []).filter((c) => c.kind !== 'hidden' && c.sEnd > c.sStart)
      .map((c) => Array.from({ length: 25 }, (_, i) => at(t.sampleAt(c.sStart + ((c.sEnd - c.sStart) * i) / 24, c.id).center)));
    const f = (this.fit = fitOutline(pts.concat(...branches), N, N, 24));
    this.extra = []; this.staged.clear(); this.wait = 0;
    this.base.width = this.base.height = N * K;
    const g = this.base.getContext('2d')!;
    g.setTransform(K, 0, 0, K, 0, 0); g.lineJoin = 'round'; g.lineCap = 'round';
    const path = (p: Pt[], a = 0, b = p.length - 1, close = false) => { g.beginPath(); for (let i = a; i <= b; i++) g.lineTo(f.X(p[i].x), f.Y(p[i].z)); if (close) g.closePath(); };
    const line = (c: string, w: number, alpha = 1) => { g.globalAlpha = alpha; g.strokeStyle = c; g.lineWidth = w * wt(); g.stroke(); g.globalAlpha = 1; };
    const shape = (r.sim.services?.edge as EdgeService | undefined)?.shape;
    if (shape?.rings.length) {
      // Out-of-bounds surround, then the edge. The surround follows the course so the view stays open.
      const all = (w: number, c: string, a = 1) => {
        g.globalAlpha = a; g.strokeStyle = c;
        path(pts, 0, n, t.loop); g.lineWidth = w; g.stroke();
        for (const b of branches) { path(b); g.lineWidth = w - 6; g.stroke(); }
        g.globalAlpha = 1;
      };
      all(58, this.edge, 0.6);
      g.globalCompositeOperation = 'source-atop'; g.globalAlpha = 0.5; g.strokeStyle = this.loss; g.lineWidth = 4; g.beginPath();
      for (let i = -N; i < N; i += 11) { g.moveTo(i, N); g.lineTo(i + N, 0); }
      g.stroke(); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      all(31, this.edge); all(27, this.loss); all(21, this.edge);
    } else { path(pts, 0, n, t.loop); line(this.edge, 24, 0.35); }
    for (const b of branches) { path(b); line(this.edge, 11, 0.85); }
    path(pts, 0, n, t.loop); line(this.edge, 16, 0.92);
    for (const b of branches) { path(b); line(this.sail, 4, 0.8); }
    path(pts, 0, n, t.loop); line(this.sail, 9);
    // Sized in map pixels so the gap reads the same on any course length.
    const span = Math.max(2, Math.min(14, Math.ceil(26 / Math.max(0.5, ((s1 - s0) / n) * f.scale))));
    for (const [a, b] of overpasses(pts, t.loop, span)) {
      const cut = Math.max(1, Math.round(span * 0.3));
      g.lineCap = 'butt'; path(pts, a + cut, Math.max(a + cut + 1, b - cut)); line(this.edge, 21);
      path(pts, a, b); line(this.sail, 9);
    }
    g.lineCap = 'round';
    const tick = (s: number) => {
      const c = t.sampleAt(s), x = f.X(c.center.x), y = f.Y(c.center.z);
      g.save(); g.translate(x, y); g.rotate(-c.heading);
      g.fillStyle = this.edge; g.fillRect(-15, -6, 30, 12); g.fillStyle = this.beacon; g.fillRect(-12, -3.5, 24, 7); g.restore();
    };
    if (t.loop) tick(course?.startP ?? 0);
    else {
      tick(s1); g.beginPath(); g.arc(f.X(pts[0].x), f.Y(pts[0].z), 7, 0, 7); g.fillStyle = this.ink; g.fill(); line(this.sail, 3.5);
    }
  }

  draw(r: RaceSession, v: RaceView, dt: number, force: boolean) {
    this.wait -= dt;
    if (!force && this.wait > 0) return;
    this.wait = 1 / 40;
    const g = this.g, f = this.fit, me = v.me.index;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, N * K, N * K); g.drawImage(this.base, 0, 0);
    g.setTransform(K, 0, 0, K, 0, 0); g.lineJoin = 'round';
    const gate = v.knockout?.gate;
    if (gate?.pos) this.gate(f.X(gate.pos.x), f.Y(gate.pos.z), gate.heading ?? 0);
    for (let i = v.order.length - 1; i >= 0; i--) {
      const k = v.order[i];
      if (k.index === me || k.out) continue;
      const p = this.staged.get(k.index) ?? k.state.pos;
      this.dot(f.X(p.x), f.Y(p.z), i === 0 ? 10 : 8.5, k.color, i === 0);
    }
    for (const k of v.karts) if (k.ghost) this.mark('echo', f.X(k.state.pos.x), f.Y(k.state.pos.z));
    for (const e of r.sim.entities) {
      if (!e.alive) continue;
      if (e.type === 'echo') { this.mark('echo', f.X(e.pos.x), f.Y(e.pos.z)); continue; }
      const d = e.data, kind = d?.kind;
      if (!kind || e.active === false || d.phase === 'fade') continue;
      if (kind === 'hunter') this.mark('hunter', f.X(e.pos.x), f.Y(e.pos.z));
      else if (d.target === me && (kind === 'seeker' || kind === 'shot' || kind === 'blast') && e.owner !== me) this.mark('seeker', f.X(e.pos.x), f.Y(e.pos.z));
    }
    for (const m of this.extra) this.mark(m.kind, f.X(m.x), f.Y(m.z));
    const k = v.kart;
    const warn = (r.sim.services?.edge as EdgeService | undefined)?.warning(me);
    if (warn) { g.globalAlpha = 0.35 + 0.5 * warn.level; g.beginPath(); g.arc(f.X(k.pos.x), f.Y(k.pos.z), 27, 0, 7); g.strokeStyle = this.loss; g.lineWidth = 6; g.stroke(); g.globalAlpha = 1; }
    g.save(); g.translate(f.X(k.pos.x), f.Y(k.pos.z)); g.rotate(-k.heading);
    if (isPhone()) g.scale(wt(), wt());
    g.beginPath(); g.moveTo(0, -20); g.lineTo(15, 14); g.lineTo(0, 7); g.lineTo(-15, 14); g.closePath();
    g.strokeStyle = this.edge; g.lineWidth = 10; g.stroke(); g.strokeStyle = this.sail; g.lineWidth = 4; g.stroke();
    g.fillStyle = this.beacon; g.fill(); g.restore();
  }
  /** A barred crossing with a post at each end. */
  private gate(x: number, y: number, heading: number) {
    const g = this.g;
    g.save(); g.translate(x, y); g.rotate(-heading);
    g.fillStyle = this.edge; g.fillRect(-24, -8, 48, 16);
    g.beginPath(); g.arc(-22, 0, 11, 0, 6.3); g.arc(22, 0, 11, 0, 6.3); g.fill();
    g.fillStyle = this.gateC; g.fillRect(-22, -5, 44, 10);
    g.beginPath(); g.arc(-22, 0, 8, 0, 6.3); g.fill(); g.beginPath(); g.arc(22, 0, 8, 0, 6.3); g.fill();
    g.fillStyle = this.sail; g.fillRect(-12, -5, 7, 10); g.fillRect(5, -5, 7, 10);
    g.restore();
  }
  private dot(x: number, y: number, rad: number, c: string, lead: boolean) {
    const g = this.g; g.beginPath(); g.arc(x, y, rad * wt(), 0, 6.3);
    g.strokeStyle = this.edge; g.lineWidth = lead ? 10 : 5; g.stroke();
    if (lead) { g.strokeStyle = this.sail; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = c; g.fill();
  }
  private mark(kind: string, x: number, y: number) {
    const g = this.g;
    if (kind === 'echo') {
      g.beginPath(); g.arc(x, y, 11, 0, 6.3); g.fillStyle = this.edge; g.fill();
      g.setLineDash([6, 4]); g.strokeStyle = this.echo; g.lineWidth = 4; g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(x, y, 5, 0, 6.3); g.fillStyle = this.echo; g.fill(); return;
    }
    g.beginPath();
    if (kind === 'hunter') g.rect(x - 15, y - 9, 30, 18);
    else { g.moveTo(x, y - 11); g.lineTo(x + 11, y); g.lineTo(x, y + 11); g.lineTo(x - 11, y); g.closePath(); }
    g.strokeStyle = this.edge; g.lineWidth = 6; g.stroke(); g.fillStyle = kind === 'hunter' ? this.loss : this.seek; g.fill();
    if (kind === 'hunter') { g.fillStyle = this.sail; g.fillRect(x - 8, y - 2.5, 16, 5); }
  }
}
