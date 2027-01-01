/** The shared toast and travel layer in the new dress. */
import '../impact.css';
import base from '../../system/toasts';
import './toasts.css';
import type { FeatureDef } from '../../core/types';
import { mark } from '../kit';

export default { id: base.id, order: base.order, create(ui) {
  const f = base.create(ui);
  f.el.classList.add('sx-toasts');
  f.el.querySelector('.sy-fade-mark')?.replaceChildren(mark());
  return f;
} } satisfies FeatureDef;
