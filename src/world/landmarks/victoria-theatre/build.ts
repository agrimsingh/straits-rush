import { defineBuild, SignAtlas } from '../_kit/kit';
import bake from './bake';
import { body, FRIEZE_Y, FRIEZE_Z } from './body';
import { richDetail } from './detail';
import { resetPanes } from './geom';
import { ground } from './ground';
import { PORTICO_X } from './layout';
import { rich } from './look';
import { roofs } from './roof';
import { tower } from './tower';

const lettering = { color: '#232323', heightM: 0.62, font: 'Georgia, "Times New Roman", serif', weight: 500, spacing: 0.16, glow: 0, glowColor: 'black' };

export default defineBuild({
  bake,
  build(b, lod, ctx) {
    resetPanes();
    tower(b);
    body(b);
    roofs(b);
    ground(b);
    rich.value = ctx.quality === 'high' ? 1 : 0;
    if (lod === 0 && ctx.quality === 'high') richDetail(b);
    const signs = lod < 2 ? SignAtlas.create(['VICTORIA', 'THEATRE', 'MEMORIAL', 'HALL'].map((text) => ({ ...lettering, text }))) : null;
    if (signs) {
      // Seen from the front, the viewer's left is +X.
      signs.place(0, PORTICO_X + 3.0, FRIEZE_Y, FRIEZE_Z, 0).place(1, PORTICO_X - 3.0, FRIEZE_Y, FRIEZE_Z, 0);
      signs.place(0, -PORTICO_X + 4.4, FRIEZE_Y, FRIEZE_Z, 0).place(2, -PORTICO_X - 0.6, FRIEZE_Y, FRIEZE_Z, 0).place(3, -PORTICO_X - 4.8, FRIEZE_Y, FRIEZE_Z, 0);
      b.add(signs.mesh());
    }
  },
});
