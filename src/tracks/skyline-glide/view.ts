import * as THREE from 'three';
import { citySite, tracksideView } from '../../world/trackside';

export default tracksideView({
  theme: 'skyline',
  crowd: 'host',
  extra: async (track, kit, race, ctx) => {
    const [{ buildSetPieces }, { buildVerges }, site] = await Promise.all([import('./setpieces'), import('./verges'), citySite(ctx, track)]);
    const pieces = buildSetPieces(track, race, ctx), verges = buildVerges(track, kit, ctx, site, { surf: pieces.surf, glow: pieces.glow }, pieces.feet);
    const object = new THREE.Group();
    object.name = 'skyline-extra';
    object.add(pieces.object, verges.object);
    object.userData.perfLayer = 'tracks';
    object.userData.stats = { triangles: pieces.triangles + verges.triangles, plants: verges.plants, get moved() { return verges.moved; } };
    return {
      object,
      update(f, c, dist) { pieces.update?.(f, c, dist); verges.update?.(f, c, dist); },
      dispose() { verges.dispose?.(); pieces.dispose?.(); },
    };
  },
});
