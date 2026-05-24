/**
 * Project Aegis ATC — Worker Message Protocol
 *
 * Defines the structured message contract between the main thread
 * and the simulation Web Worker. All communication flows through
 * typed messages to ensure compile-time correctness.
 *
 * Architecture:
 *   Main Thread  →  WorkerCommand  →  Simulation Worker
 *   Main Thread  ←  WorkerEvent    ←  Simulation Worker
 */

import type { ATCCommand } from '../types/commands.ts';
import type { SimulationConfig, SimulationSpeed } from '../types/simulation.ts';
import type { ScenarioDefinition, ScenarioEvent } from '../types/scenario.ts';

// ============================================================
//  Main Thread → Worker (Commands)
// ============================================================

/** Initialize the simulation with config */
export type InitCommand = {
  readonly type: 'init';
  readonly config: SimulationConfig;
};

/** Start or resume the simulation */
export type StartCommand = {
  readonly type: 'start';
};

/** Pause the simulation */
export type PauseCommand = {
  readonly type: 'pause';
};

/** Reset the simulation to initial state */
export type ResetCommand = {
  readonly type: 'reset';
  readonly config?: SimulationConfig;
};

/** Change simulation speed multiplier */
export type SetSpeedCommand = {
  readonly type: 'set-speed';
  readonly speed: SimulationSpeed;
};

/** Issue an ATC command to an aircraft */
export type ATCCommandMessage = {
  readonly type: 'atc-command';
  readonly command: ATCCommand;
};

/** Select an aircraft (for UI sync) */
export type SelectAircraftCommand = {
  readonly type: 'select-aircraft';
  readonly aircraftId: string | null;
  readonly extras?: 
  | { type: 'speed'; aircraftId: string; speed: number }
  | { type: 'direct-to'; aircraftId: string; waypointName: string };
};

/** Manually trigger an emergency for testing */
export type TriggerEmergencyCommand = {
  readonly type: 'trigger-emergency';
  readonly aircraftId?: string;       // target specific aircraft, or null for random
  readonly emergencyType: string;     // e.g. 'engine-failure', 'blocked-runway'
};

/** Union of all commands sent TO the worker */
export type WorkerCommand =
  | InitCommand
  | StartCommand
  | PauseCommand
  | ResetCommand
  | SetSpeedCommand
  | ATCCommandMessage
  | SelectAircraftCommand
  | TriggerEmergencyCommand
  | LoadScenarioCommand
  | TriggerScenarioEventCommand
  | GetReplayTimelineCommand
  | LoadFullStateCommand
  | ExportFullStateCommand;

export type LoadScenarioCommand = {
  readonly type: 'load-scenario';
  readonly scenario: ScenarioDefinition;
};

export type TriggerScenarioEventCommand = {
  readonly type: 'trigger-scenario-event';
  readonly event: ScenarioEvent;
};

export type GetReplayTimelineCommand = {
  readonly type: 'get-replay-timeline';
};

export type LoadFullStateCommand = {
  readonly type: 'load-full-state';
  readonly data: {
    readonly schemaVersion: string;
    readonly scenarioDef: ScenarioDefinition | null;
    readonly config: SimulationConfig;
    readonly simTimeMs: number;
    readonly state: any; // Serialized state
  };
};

export type ExportFullStateCommand = {
  readonly type: 'export-full-state';
};

// ============================================================
//  Worker → Main Thread (Events)
// ============================================================

import type { IncidentEntry } from './incident-tracker.ts';

/** Simulation state snapshot — emitted every tick */
export type StateUpdateEvent = {
  readonly type: 'state-update';
  readonly tick: number;
  readonly timestamp: number;
  readonly realTimestamp: number;
  readonly speed: SimulationSpeed;
  readonly paused: boolean;
  readonly aircraft: SerializedAircraftState[];
  readonly trails: SerializedTrails;
  readonly conflicts: SerializedConflict[];
  readonly alerts: SerializedAlert[];
  readonly commLog: SerializedCommEntry[];
  readonly stats: SerializedStats;
  readonly weather: SerializedWeather;
  readonly incidents: IncidentEntry[];
};

/** Simulation has been initialized and is ready */
export type ReadyEvent = {
  readonly type: 'ready';
  readonly config: SimulationConfig;
};

/** Simulation error */
export type ErrorEvent = {
  readonly type: 'error';
  readonly message: string;
  readonly details?: string;
};

/** Union of all events sent FROM the worker */
export type WorkerEvent =
  | StateUpdateEvent
  | ReadyEvent
  | ErrorEvent
  | ReplayTimelineEvent
  | ExportFullStateEvent;

export type ReplayTimelineEvent = {
  readonly type: 'replay-timeline';
  readonly frames: StateUpdateEvent[];
};

export type ExportFullStateEvent = {
  readonly type: 'export-full-state-data';
  readonly data: {
    readonly schemaVersion: string;
    readonly scenarioDef: ScenarioDefinition | null;
    readonly config: SimulationConfig;
    readonly simTimeMs: number;
    readonly state: any; // Serialized state
  };
};

// ============================================================
//  Serialized types for postMessage (no class instances)
// ============================================================

/**
 * Serialized aircraft state — plain object for structured clone.
 * Maps 1:1 with AircraftState but uses only transferable types.
 */
export type SerializedAircraftState = {
  id: string;
  callsign: string;
  aircraftType: string;
  lat: number;
  lng: number;
  altitude: number;
  heading: number;
  speed: number;
  groundSpeed: number;
  verticalSpeed: number;
  track: number;
  phase: string;
  emergency: string;
  assignedAltitude: number;
  assignedHeading: number | null;
  assignedSpeed: number | null;
  fuelKg: number;
  fuelMaxKg: number;
  fuelUrgency: string;
  departure: string;
  arrival: string;
  callsignShort: string;
  isSelected: boolean;
  onGround: boolean;
  clearedForApproach: boolean;
  clearedForTakeoff: boolean;
  clearedForLanding: boolean;
};

/** Trails serialized as a flat record */
export type SerializedTrails = Record<string, Array<{
  lat: number;
  lng: number;
  altitude: number;
  timestamp: number;
}>>;

export type SerializedConflict = {
  id: string;
  aircraftIdA: string;
  aircraftIdB: string;
  horizontalSepNm: number;
  verticalSepFt: number;
  severity: string;
};

export type SerializedAlert = {
  id: string;
  type: string;
  severity: string;
  message: string;
  timestamp: number;
  relatedAircraftIds: string[];
  acknowledged: boolean;
};

export type SerializedCommEntry = {
  timestamp: number;
  from: string;
  to: string;
  message: string;
  priority: string;
};

export type SerializedStats = {
  totalAircraft: number;
  airborne: number;
  onGround: number;
  departures: number;
  arrivals: number;
  conflicts: number;
  emergencies: number;
  operationsPerHour: number;
};

export type SerializedWeather = {
  visibility: string;
  ceilingFt: number | null;
  windLayers: Array<{
    altitudeMinFt: number;
    altitudeMaxFt: number;
    directionDeg: number;
    speedKts: number;
  }>;
  cells: Array<{
    id: string;
    lat: number;
    lng: number;
    radiusNm: number;
    intensity: string;
    type: string;
    topAltitudeFt: number;
    baseAltitudeFt: number;
  }>;
  temperature: number;
  altimeterSetting: number;
};
