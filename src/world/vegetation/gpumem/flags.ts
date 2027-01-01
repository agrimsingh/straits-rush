/** `?vegmem=0` keeps the full-size textures and vertex layouts of the layers that use this folder. */
export const leanMemory = (raw: URLSearchParams) => !['0', 'off', 'false'].includes(raw.get('vegmem') ?? '');
