/** Base command with target aircraft */
type BaseCommand = {
  readonly aircraftId: string;
  readonly timestamp: number;
};

export type HeadingCommand = BaseCommand & {
  readonly type: 'heading';
  readonly heading: number;        // degrees
  readonly turnDirection?: 'left' | 'right';
};

export type AltitudeCommand = BaseCommand & {
  readonly type: 'altitude';
  readonly altitude: number;       // feet
  readonly expedite?: boolean;
};

export type SpeedCommand = BaseCommand & {
  readonly type: 'speed';
  readonly speed: number;          // knots
};

export type DirectToCommand = BaseCommand & {
  readonly type: 'direct-to';
  readonly waypointName: string;
};

export type HoldCommand = BaseCommand & {
  readonly type: 'hold';
  readonly fixName: string;
  readonly inboundCourse: number;
  readonly turnDirection: 'left' | 'right';
};

export type ApproachClearance = BaseCommand & {
  readonly type: 'approach-clearance';
  readonly runwayId: string;
  readonly airportIcao: string;
};

export type TakeoffClearance = BaseCommand & {
  readonly type: 'takeoff-clearance';
  readonly runwayId: string;
};

export type LineUpAndWait = BaseCommand & {
  readonly type: 'line-up-and-wait';
  readonly runwayId: string;
};

export type LandingClearance = BaseCommand & {
  readonly type: 'landing-clearance';
  readonly runwayId: string;
};

export type GoAroundCommand = BaseCommand & {
  readonly type: 'go-around';
};

export type ExpediteCommand = BaseCommand & {
  readonly type: 'expedite';
};

export type EmergencyLandCommand = BaseCommand & {
  readonly type: 'emergency-land';
};

export type EmergencyDeclare = BaseCommand & {
  readonly type: 'emergency-declare';
  readonly emergencyType: 'fuel' | 'mechanical' | 'medical';
};

export type HandoffCommand = BaseCommand & {
  readonly type: 'handoff';
  readonly toSector: string;
};

/** Union of all ATC commands */
export type ATCCommand =
  | HeadingCommand
  | AltitudeCommand
  | SpeedCommand
  | DirectToCommand
  | HoldCommand
  | ApproachClearance
  | TakeoffClearance
  | LineUpAndWait
  | LandingClearance
  | GoAroundCommand
  | ExpediteCommand
  | EmergencyLandCommand
  | EmergencyDeclare
  | HandoffCommand;
