import type { GeoPosition } from './aircraft.ts';

/** Runway definition */
export type Runway = {
  readonly id: string;           // e.g. '04L/22R'
  readonly headings: [number, number]; // two runway end headings
  readonly lengthFt: number;
  readonly widthFt: number;
  readonly position: GeoPosition; // center point
  readonly hasILS: boolean;
  readonly elevation: number;    // feet MSL
  activeDirection: number;       // current active heading
  occupied: boolean;
  occupiedBy: string | null;     // aircraft ID
  isClosed: boolean;
  closureReason: 'none' | 'blocked-runway' | 'runway-incursion' | 'inspection';
};

/** Gate/stand definition */
export type Gate = {
  readonly id: string;
  readonly position: GeoPosition;
  occupied: boolean;
  occupiedBy: string | null;
};

/** Airport definition */
export type Airport = {
  readonly icao: string;         // e.g. 'KJFK'
  readonly name: string;
  readonly position: GeoPosition;
  readonly elevation: number;    // feet MSL
  readonly runways: Runway[];
  readonly gates: Gate[];
  departureQueue: string[];      // aircraft IDs waiting
  arrivalQueue: string[];        // aircraft IDs sequenced
};
