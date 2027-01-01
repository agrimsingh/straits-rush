// Photographic finish over the fitted Cross Street streetscape. Free of imports.

export const SYSTEM = 'roads-cross-photo';
const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('roadsit.cross-photo') : null;
/** `?roadsit.cross-photo=0` turns it off. */
export const photoOn = flag !== '0' && typeof document !== 'undefined';
/** 1 keeps the clipped character of each bed; 2 loosens the planting and darkens the frames. */
export const photoVariant = flag === '2' ? 2 : 1;
