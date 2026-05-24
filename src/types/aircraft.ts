/** Geographic position */
export type GeoPosition = {
  readonly lat: number;  // degrees
  readonly lng: number;  // degrees
};

/** Flight phase lifecycle */
export type FlightPhase =
  | 'preflight'
  | 'taxi-out'
  | 'hold-short'
  | 'lineup'
  | 'takeoff'
  | 'climb'
  | 'cruise'
  | 'descent'
  | 'approach'
  | 'final'
  | 'landing'
  | 'taxi-in'
  | 'parked'
  | 'go-around'
  | 'holding'
  | 'emergency';

/** Squawk code (4-digit octal) */
export type SquawkCode = string;

/** Emergency type */
export type EmergencyType = 'none' | 'low-fuel' | 'engine-failure' | 'medical' | 'radio-failure' | 'pressurization' | 'unstable-approach';

export type FuelUrgency = 'normal' | 'low' | 'minimum' | 'mayday';

/** Aircraft kinetic state — everything that changes each tick */
export type AircraftKinematics = {
  position: GeoPosition;
  altitude: number;         // feet MSL
  heading: number;          // degrees true (0-360)
  speed: number;            // knots indicated airspeed
  groundSpeed: number;      // knots
  verticalSpeed: number;    // feet per minute (positive = climb)
  track: number;            // degrees true ground track
};

/** Aircraft fuel state */
export type FuelState = {
  currentKg: number;
  maxKg: number;
  burnRateKgPerHour: number;
  bingoFuelKg: number;      // minimum fuel to reach alternate
  urgency: FuelUrgency;
};

/** Performance envelope for an aircraft type */
export type AircraftPerformance = {
  readonly typeCode: string;          // e.g. 'B738'
  readonly typeName: string;          // e.g. 'Boeing 737-800'
  readonly category: WakeCategory;
  readonly maxSpeedKts: number;
  readonly cruiseSpeedKts: number;
  readonly approachSpeedKts: number;
  readonly maxAltitudeFt: number;
  readonly maxClimbRateFpm: number;
  readonly maxDescentRateFpm: number;
  readonly standardTurnRateDegPerSec: number; // typically 3
  readonly fuelCapacityKg: number;
  readonly cruiseBurnKgPerHour: number;
  readonly minSpeedKts: number;
};

/** Wake turbulence category */
export type WakeCategory = 'L' | 'M' | 'H' | 'J';  // Light, Medium, Heavy, Super

/** Full flight plan */
export type FlightPlan = {
  callsign: string;
  aircraftType: string;      // type code
  departure: string;         // ICAO code
  arrival: string;           // ICAO code
  cruiseAltitude: number;    // feet
  route: string[];           // waypoint names
  squawk: SquawkCode;
  filedSpeed: number;        // knots
};

/** Complete aircraft state (snapshot at a point in time) */
export type AircraftState = {
  readonly id: string;               // unique aircraft ID
  callsign: string;
  aircraftType: string;              // type code
  kinematics: AircraftKinematics;
  flightPlan: FlightPlan;
  phase: FlightPhase;
  fuel: FuelState;
  emergency: EmergencyType;
  assignedAltitude: number;          // ATC assigned
  assignedHeading: number | null;    // null = follow route
  assignedSpeed: number | null;      // null = pilot discretion
  targetWaypointIndex: number;       // current waypoint in route
  isSelected: boolean;               // UI selection state
  holdingPattern: HoldingAssignment | null;
  clearedForApproach: boolean;
  clearedForTakeoff: boolean;
  clearedForLanding: boolean;
  onGround: boolean;
};

/** Holding pattern assignment */
export type HoldingAssignment = {
  fixName: string;
  fixPosition: GeoPosition;
  inboundCourse: number;    // degrees
  turnDirection: 'left' | 'right';
  legLengthNm: number;
};

/** Trail point for radar history */
export type TrailPoint = {
  position: GeoPosition;
  altitude: number;
  timestamp: number;
};
