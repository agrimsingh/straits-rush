// Lets the garden light place its track lamps from the original planting, then hands those lamps to the
// authored palm stands, which light their own plants.
import type { GardenSpan } from '../../../lookdev/trials/garden-a/span';
import { stands, standsOn } from './state';

const span: GardenSpan = {
  spans: [[1140, 1330], [1430, 1610]],
  enabled: standsOn,
  place(api) {
    stands.lamps = api.fixes;
    stands.onLamps?.();
  },
  foliage(l) {
    const own = stands.owns;
    if (!own) return;
    const gone = stands.shades ?? (() => false);
    stands.uplights = l.plants.filter((u) => own(u.pos));
    l.plants.splice(0, l.plants.length, ...l.plants.filter((u) => !own(u.pos) && !gone(u.pos)));
    stands.onLamps?.();
  },
  build(api) {
    stands.lamps = api.fixes;
    stands.onLamps?.();
    return () => { if (stands.lamps === api.fixes) { stands.lamps = null; stands.uplights = []; stands.onLamps?.(); } };
  },
};
export default span;
