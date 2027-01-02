/** A still picture behind the few screens that bring none of their own. */
import { setImageSrc } from '../../core/assets-io';
import type { Backdrop } from '../../ui/brand/backdrop';
import { h } from '../../ui/core/dom';
import { phoneArt } from './art';
import { freeImage } from './release';

const STILL = '/__cursor/assets/ui/impact/mode-timetrial.webp';

export function stillBackdrop(): Backdrop {
  const stage = h('div.sr-backdrop-stage');
  const el = h('div.sr-backdrop', { 'aria-hidden': 'true' }, stage, h('div.sr-backdrop-grade'));
  let img: HTMLImageElement | null = null;
  const off = () => { if (img) { freeImage(img); img.remove(); img = null; } };
  return {
    el,
    setActive(on) {
      el.style.display = on ? '' : 'none';
      if (!on) { off(); return; }
      if (img) return;
      img = h('img.pm-still', { alt: '', decoding: 'async' });
      setImageSrc(img, phoneArt(STILL));
      stage.appendChild(img);
    },
    update() {},
    dispose: off,
  };
}
