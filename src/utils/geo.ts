import type { GeoPosition } from '../types/aircraft.ts';
import { DEG_TO_RAD, RAD_TO_DEG, EARTH_RADIUS_NM } from './constants.ts';

/**
 * Haversine distance between two points in nautical miles.
 */
export function distanceNm(a: GeoPosition, b: GeoPosition): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const aLat = a.lat * DEG_TO_RAD;
  const bLat = b.lat * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h = sinDLat * sinDLat + Math.cos(aLat) * Math.cos(bLat) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(h));
}

/**
 * Initial bearing from point A to point B in degrees true (0-360).
 */
export function bearing(from: GeoPosition, to: GeoPosition): number {
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;
  const fromLat = from.lat * DEG_TO_RAD;
  const toLat = to.lat * DEG_TO_RAD;

  const y = Math.sin(dLng) * Math.cos(toLat);
  const x = Math.cos(fromLat) * Math.sin(toLat) -
            Math.sin(fromLat) * Math.cos(toLat) * Math.cos(dLng);

  return (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360;
}

/**
 * Project a point by a given distance and bearing.
 * Returns the destination GeoPosition.
 */
export function projectPoint(
  origin: GeoPosition,
  bearingDeg: number,
  distNm: number
): GeoPosition {
  const lat1 = origin.lat * DEG_TO_RAD;
  const lng1 = origin.lng * DEG_TO_RAD;
  const brng = bearingDeg * DEG_TO_RAD;
  const d = distNm / EARTH_RADIUS_NM;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) +
    Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );

  const lng2 = lng1 + Math.atan2(
    Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    lat: lat2 * RAD_TO_DEG,
    lng: ((lng2 * RAD_TO_DEG) + 540) % 360 - 180,
  };
}

/**
 * Normalize a heading to 0-360 range.
 */
export function normalizeHeading(heading: number): number {
  return ((heading % 360) + 360) % 360;
}

/**
 * Shortest angular difference between two headings.
 * Positive = clockwise, negative = counterclockwise.
 */
export function headingDifference(from: number, to: number): number {
  let diff = normalizeHeading(to) - normalizeHeading(from);
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return diff;
}

/**
 * Check if heading is within a tolerance of target.
 */
export function isHeadingAligned(current: number, target: number, toleranceDeg: number = 2): boolean {
  return Math.abs(headingDifference(current, target)) <= toleranceDeg;
}
