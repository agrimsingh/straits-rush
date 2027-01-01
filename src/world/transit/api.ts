/**
 * Public contract of the 'transit' service: MRT network, timetable-driven trains and the player's location.
 * Type-only; safe to import from Node. Look the service up lazily and cope with its absence:
 *   const transit = ctx.services.get<TransitService>('transit');
 *
 * World frame: metres, +Y up. Heading is radians, 0 faces -Z, positive turns left.
 * Station ids are kebab-case names ('bayfront', 'raffles-place'); line ids are 'NSL' | 'EWL' | 'NEL' | 'CCL' | 'DTL' | 'TEL'.
 */
import type { Vec3 } from '../../core/math';

export type { Vec3 };

export interface TransitExit {
  /** Exit letter or number as signed on site, e.g. 'A'. Unique within its station. */
  id: string;
  /** Street-level arrival point outside the entrance (underground links without a surface opening report their surface access). */
  pos: Vec3;
  /** Facing out of the station. */
  heading: number;
  /** 'street' | 'link' (underground connection into a neighbouring building). */
  kind?: string;
  /** True when a player can walk in through this exit. */
  open?: boolean;
}

export interface TransitStation {
  id: string;
  name: string;
  /** Localised names by language code: en, zh, ms, ta. */
  names?: Record<string, string>;
  /** Official station codes, e.g. ['CC34', 'DT16']. */
  codes: string[];
  lines: string[];
  /** Station centre at street level. */
  pos: Vec3;
  /** True when the station has a walkable interior. */
  interior: boolean;
  exits: TransitExit[];
  /** 0..1 busyness at the current timetable time, from ridership data. */
  crowding?: number;
}

export interface TransitLine {
  id: string;
  name: string;
  /** CSS hex colour. */
  color: string;
  /** Polyline of the main alignment near the play area, at street level. */
  points: Vec3[];
  /** Station ids in line order, including those beyond the play area. */
  stations?: { id: string; code: string; name: string }[];
  loop?: boolean;
}

export interface TransitTrain {
  id: string;
  line: string;
  /** Centre of the train at floor level. */
  pos: Vec3;
  heading: number;
  /** Station the train is approaching, or standing at. */
  next: string;
  /** m/s. */
  speed: number;
  /** Terminus or loop direction shown on signs. */
  headsign?: string;
  /** True while stopped at `next`. */
  dwelling?: boolean;
}

export interface TransitLocation {
  station: string | null;
  train: string | null;
  /** 'L1' | 'B1' | 'B2' ... inside a station, 'train' aboard. */
  level: string | null;
}

export interface TransitArrival {
  train: string;
  line: string;
  headsign: string;
  next: string;
  /** Platform letter where known. */
  platform: string | null;
  /** Seconds until arrival; 0 while dwelling. */
  eta: number;
}

export interface TransitService {
  /** Timetable seconds since midnight, 0..86400. */
  clock(): number;
  stations(): TransitStation[];
  lines(): TransitLine[];
  trains(): TransitTrain[];
  /** Player location; null when the player is nowhere near MRT content. */
  where(): TransitLocation | null;
  /** Move the player to that station's entrance or platform. Resolves without effect outside free roam. */
  visit?(stationId: string): Promise<void>;
  /** Upcoming trains at a station. */
  arrivals?(stationId: string, limit?: number): TransitArrival[];
}

export interface TransitEvent {
  pos: Vec3;
  station?: string | null;
  train?: string | null;
  line?: string;
}

declare module '../../core/world-types' {
  interface ServiceMap { transit: TransitService }
}
declare module '../../core/events' {
  interface AppEvents {
    /** A train has stopped at a platform near the player. */
    'transit:arrive': TransitEvent;
    /** Doors are starting to open or close. */
    'transit:doors': TransitEvent & { open: boolean };
    'transit:depart': TransitEvent;
    /** A fare gate opened for the player. */
    'transit:gate': TransitEvent & { entering?: boolean };
    /** The player's location changed. */
    'transit:location': TransitLocation;
  }
}
