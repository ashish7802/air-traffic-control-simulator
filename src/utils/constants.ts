/** Nautical miles to kilometers */
export const NM_TO_KM = 1.852;

/** Kilometers to nautical miles */
export const KM_TO_NM = 1 / NM_TO_KM;

/** Nautical miles to feet */
export const NM_TO_FT = 6076.12;

/** Feet to nautical miles */
export const FT_TO_NM = 1 / NM_TO_FT;

/** Knots to meters per second */
export const KTS_TO_MS = 0.514444;

/** Earth radius in nautical miles */
export const EARTH_RADIUS_NM = 3440.065;

/** Earth radius in kilometers */
export const EARTH_RADIUS_KM = 6371.0;

/** Degrees to radians multiplier */
export const DEG_TO_RAD = Math.PI / 180;

/** Radians to degrees multiplier */
export const RAD_TO_DEG = 180 / Math.PI;

/** Standard rate turn: degrees per second */
export const STANDARD_TURN_RATE = 3;

/** Standard pressure altitude (ISA) lapse rate: °C per 1000ft */
export const ISA_LAPSE_RATE = 1.98;

/** Standard sea level temperature in °C */
export const ISA_SEA_LEVEL_TEMP = 15;

/** Minimum horizontal separation en-route (nm) */
export const SEP_HORIZONTAL_ENROUTE_NM = 5;

/** Minimum horizontal separation terminal (nm) */
export const SEP_HORIZONTAL_TERMINAL_NM = 3;

/** Minimum vertical separation (ft) */
export const SEP_VERTICAL_FT = 1000;

/** Standard descent rate for approach (fpm) */
export const STANDARD_APPROACH_DESCENT_FPM = 700;

/** Glide slope angle (degrees) */
export const GLIDESLOPE_ANGLE = 3;

/** Trail history length (number of points) */
export const DEFAULT_TRAIL_LENGTH = 8;

/** Simulation tick rate (Hz) */
export const DEFAULT_TICK_RATE = 20;
