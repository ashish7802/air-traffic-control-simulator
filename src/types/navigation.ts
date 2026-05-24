import type { GeoPosition } from './aircraft.ts';

/** Navigation fix type */
export type NavaidType = 'VOR' | 'NDB' | 'FIX' | 'AIRPORT' | 'DME';

/** Waypoint/navigation fix */
export type Waypoint = {
  readonly name: string;
  readonly position: GeoPosition;
  readonly type: NavaidType;
};
