// Water race dressing. On by default; `?tsWater=0` restores the earlier look.
export const waterOn = (): boolean => typeof location === 'undefined' || new URLSearchParams(location.search).get('tsWater') !== '0';
