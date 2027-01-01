/** `?gpumem=0` turns every saving in this folder off; `?gpumem=-shadow,-tex` turns off the named ones. */
export function gpuMemOn(part: string, search = typeof location !== 'undefined' ? location.search : ''): boolean {
  const q = new URLSearchParams(search).get('gpumem');
  if (q === null) return true;
  return q !== '0' && !q.split(',').includes('-' + part);
}
