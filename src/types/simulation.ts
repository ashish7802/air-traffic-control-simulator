import type { AircraftState, TrailPoint } from './aircraft.ts';
import type { Airport } from './airport.ts';
import type { Waypoint } from './navigation.ts';
import type { WeatherState } from './weather.ts';

/** Simulation speed multiplier */
export type SimulationSpeed = 0 | 1 | 2 | 4 | 8;

/** Conflict severity */
export type ConflictSeverity = 'advisory' | 'caution' | 'warning' | 'critical';

/** Detected conflict between two aircraft */
export type Conflict = {
  id: string;
  aircraftIdA: string;
  aircraftIdB: string;
  horizontalSepNm: number;
  verticalSepFt: number;
  timeToClosestApproachSec: number;
  severity: ConflictSeverity;
};

/** Communication log entry */
export type CommLogEntry = {
  timestamp: number;
  from: string;          // callsign or 'ATC'
  to: string;
  message: string;
  priority: 'routine' | 'caution' | 'emergency';
};

/** Alert types */
export type AlertType = 'conflict' | 'terrain' | 'weather' | 'fuel' | 'runway-incursion' | 'system';

/** System alert */
export type Alert = {
  id: string;
  type: AlertType;
  severity: ConflictSeverity;
  message: string;
  timestamp: number;
  relatedAircraftIds: string[];
  acknowledged: boolean;
};

import type { IncidentEntry } from '../engine/incident-tracker.ts';

/** Complete simulation state — sent from worker to main thread each tick */
export type SimulationState = {
  tick: number;
  timestamp: number;          // simulation time in ms
  realTimestamp: number;      // wall clock time
  speed: SimulationSpeed;
  paused: boolean;
  aircraft: AircraftState[];
  trails: Map<string, TrailPoint[]>;  // aircraftId -> trail
  airports: Airport[];
  waypoints: Waypoint[];
  weather: WeatherState;
  conflicts: Conflict[];
  alerts: Alert[];
  commLog: CommLogEntry[];
  stats: SimulationStats;
  incidents: IncidentEntry[];
};

/** Running statistics */
export type SimulationStats = {
  totalAircraft: number;
  airborne: number;
  onGround: number;
  departures: number;
  arrivals: number;
  conflicts: number;
  emergencies: number;
  operationsPerHour: number;
};

/** Simulation configuration */
export type SimulationConfig = {
  tickRateHz: number;          // simulation ticks per second
  separationMinNm: number;     // horizontal separation minimum
  separationMinFt: number;     // vertical separation minimum
  trailLength: number;         // number of trail points to keep
  conflictLookAheadSec: number;
  maxAircraft: number;
  spawnIntervalSec: number;    // new aircraft spawn interval
  scenario: string;            // scenario identifier
  emergencyMode: 'realistic' | 'training' | 'chaos';
  emergencySeed?: number;      // dedicated seed for reproducible emergencies
  snapshotFrequencyHz?: number; // Configurable frequency (default 1Hz)
};
