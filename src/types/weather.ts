import type { GeoPosition } from './aircraft.ts';

/** Weather intensity */
export type WeatherIntensity = 'light' | 'moderate' | 'severe' | 'extreme';

/** Visibility condition */
export type VisibilityCondition = 'CAVOK' | 'VMC' | 'MVFR' | 'IFR' | 'LIFR';

/** Wind layer at a given altitude band */
export type WindLayer = {
  altitudeMinFt: number;
  altitudeMaxFt: number;
  directionDeg: number;   // degrees true, direction FROM
  speedKts: number;
  gustKts: number;
};

/** Weather cell (storm, turbulence) */
export type WeatherCell = {
  id: string;
  position: GeoPosition;
  radiusNm: number;
  intensity: WeatherIntensity;
  type: 'thunderstorm' | 'turbulence' | 'icing' | 'fog';
  topAltitudeFt: number;
  baseAltitudeFt: number;
  movementHeading: number;
  movementSpeedKts: number;
};

/** Complete weather state */
export type WeatherState = {
  windLayers: WindLayer[];
  cells: WeatherCell[];
  visibility: VisibilityCondition;
  ceilingFt: number | null;  // null = clear
  temperature: number;        // celsius at ground
  altimeterSetting: number;   // inHg
};
