export function unreachable(x: never, what = "value"): never {
  throw new Error(`geo data: unexpected ${what} ${JSON.stringify(x)}`);
}
