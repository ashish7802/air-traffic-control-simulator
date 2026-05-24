/**
 * Format altitude for display.
 * Below transition level: raw feet. Above: flight level.
 * e.g., 3500 -> "3,500" or 35000 -> "FL350"
 */
export function formatAltitude(altitudeFt: number): string {
  if (altitudeFt >= 18000) {
    return `FL${Math.round(altitudeFt / 100)}`;
  }
  return altitudeFt.toLocaleString('en-US');
}

/**
 * Format speed in knots.
 * e.g., 250 -> "250kt"
 */
export function formatSpeed(speedKts: number): string {
  return `${Math.round(speedKts)}kt`;
}

/**
 * Format heading as 3-digit string.
 * e.g., 5 -> "005", 270 -> "270"
 */
export function formatHeading(headingDeg: number): string {
  return Math.round(headingDeg).toString().padStart(3, '0');
}

/**
 * Format vertical speed.
 * e.g., 1500 -> "+1500fpm", -800 -> "-800fpm"
 */
export function formatVerticalSpeed(fpm: number): string {
  const sign = fpm >= 0 ? '+' : '';
  return `${sign}${Math.round(fpm)}fpm`;
}

/**
 * Format simulation time (ms) as HH:MM:SS.
 */
export function formatSimTime(timeMs: number): string {
  const totalSeconds = Math.floor(timeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [
    hours.toString().padStart(2, '0'),
    minutes.toString().padStart(2, '0'),
    seconds.toString().padStart(2, '0'),
  ].join(':');
}

/**
 * Format distance in nautical miles.
 */
export function formatDistance(nm: number): string {
  if (nm < 1) {
    return `${(nm * 10).toFixed(0)}00ft`;
  }
  return `${nm.toFixed(1)}nm`;
}

/**
 * Format squawk code as 4-digit string.
 */
export function formatSquawk(code: string): string {
  return code.padStart(4, '0');
}

/**
 * Format fuel in kg.
 */
export function formatFuel(kg: number): string {
  if (kg >= 1000) {
    return `${(kg / 1000).toFixed(1)}t`;
  }
  return `${Math.round(kg)}kg`;
}
