import { defineBuild } from '../_kit/kit';
import { rebuild } from './ioi-rebuild';

export default defineBuild({
  build(b) {
    rebuild(b);
  },
});
