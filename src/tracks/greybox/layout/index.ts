import type { Vec3 } from '../../../sim/kart/types';
import { buildCourse, type At, type Attachment, type CourseSpec } from './builder';
import { COURSE } from './course';
import type { GreyboxLayout, GreyboxTrack, RoadSample } from './types';
import { buildWorld, type GreyboxWorld } from './world';

export * from './types';
export {
  buildCourse,
  locate,
  ribbonPoint,
  type At,
  type Attachment,
  type CourseSpec,
  type DropSpec,
  type ElevationKey,
  type SegmentSpec,
  type WindowSpec,
} from './builder';
export { COURSE, STAGE_A_COURSE } from './course';
export { buildWorld, type GreyboxWorld, type WorldOptions } from './world';

export interface GreyboxOptions {
  /** Replace the default course description. */
  course?: CourseSpec;
  /**
   * Extra attachments layered on the course, e.g. `{ type: 'pad', id: 'p1', at: ['climb', 20] }`.
   * An attachment with the same type and id replaces the original, e.g. to widen the `gap` jump.
   */
  extra?: Attachment[];
  /** Hand edits applied to the generated layout before collision is compiled. */
  edit?: (layout: GreyboxLayout, sAt: (at: At) => number) => void;
}

/** Point on a cross-section, `offset` metres to the left of its centre. */
export function across(c: RoadSample, offset: number): Vec3 {
  return { x: c.pos.x + c.left.x * offset, y: c.pos.y + c.left.y * offset, z: c.pos.z + c.left.z * offset };
}

export function buildGreybox(opts: GreyboxOptions = {}): GreyboxTrack & { world: GreyboxWorld } {
  const base = opts.course ?? COURSE;
  let spec = base;
  if (opts.extra?.length) {
    const key = (a: Attachment) => ('id' in a ? `${a.type}:${a.id}` : '');
    const replaced = new Set(opts.extra.map(key).filter(Boolean));
    spec = { ...base, attachments: [...base.attachments.filter((a) => !replaced.has(key(a))), ...opts.extra] };
  }
  const { layout, sAt } = buildCourse(spec);
  opts.edit?.(layout, sAt);
  return { layout, world: buildWorld(layout) };
}
