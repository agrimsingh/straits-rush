// Night tuning matched to photographs: small, evenly bright warm-white windows in short stacks,
// floodlit end walls, a glowing atrium and fixture-led light on the frontages.
export const NL = {
  /** Share of window cells lit and their brightness after the shared night limit. */ dens: 0.34, win: 2.6,
  /** Lamp colour at the warm and the neutral end. */ warm: [1, 0.44, 0.1], cool: [1, 0.58, 0.2],
  /** Floodlight on the end walls, its colour high up and low down. */ wall: 0.42, wallC: [0.6, 0.56, 1], footC: [1, 0.62, 0.48],
  /** Atrium gain and colour. */ atrium: 2.4, atrC: [1, 0.42, 0.04],
  /** Lobby and podium interior gains. */ lobby: 3.2, podium: 3.2,
  /** Share of flat street light kept on frontages, and strength of fixture falloff. */ fill: 0.5, fix: 1,
  /** Artwall gain. */ art: 0.7,
};

export const nf = (n: number) => n.toFixed(3);
export const nv = (c: number[]) => `vec3(${c.map(nf).join(', ')})`;
