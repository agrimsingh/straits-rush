// Chase-camera finish for circuit tracks. On by default; `?tsChase=0` restores the earlier look.
export const chaseOn = (): boolean => typeof location === 'undefined' || new URLSearchParams(location.search).get('tsChase') !== '0';
