import { feelForced, onFeelChange } from '../../../core/feel';
import { DEFAULT_POST_OPTIONS } from '../../post';
import type { FxPlugin } from '../core/types';
import { FeelFx } from './feelFx';
import { feelEnabled } from './state';

const idle = { update() {}, dispose() {} };
const on = () => typeof location !== 'undefined' && feelEnabled(location.search);
// The settings menu offers Motion blur once the post defaults carry that key.
const offerBlur = () => {
  if (on()) Object.assign(DEFAULT_POST_OPTIONS, { motionBlur: true });
  else delete (DEFAULT_POST_OPTIONS as { motionBlur?: boolean }).motionBlur;
};
if (typeof location !== 'undefined') { offerBlur(); onFeelChange(offerBlur); }

/** Sense-of-speed and impact layer, behind the `fx` part of the feel switch. Hosts are built per race.
 * The scripted preview outside races shows it only when the URL asks. */
const plugin: FxPlugin = {
  id: 'feel', order: 50,
  create: (w) => (on() && (w.race || feelForced(location.search)) ? new FeelFx(w) : idle),
};
export default plugin;
