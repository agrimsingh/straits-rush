/** `?sky.farside-a=0` restores the stock buildings and distant blocks. */
export const farsideOn = (raw?: URLSearchParams) => raw?.get('sky.farside-a') !== '0';
