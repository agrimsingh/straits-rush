/** People drawn by another system in place of some of the simulated crowd. */
export interface CrowdStandIn {
  /** True where the simulated person is not drawn. */
  hides(x: number, y: number, z: number): boolean;
  /** People the stand-in shows now. */
  shown(): number;
  /** Stand-in people within `r` of a point. */
  within(x: number, y: number, z: number, r: number, band: number): number;
  /** Simulated people left out of the last frame. Written by the host. */
  hidden: number;
}
export interface SimPerson { x: number; y: number; z: number; heading: number; energy: number }
