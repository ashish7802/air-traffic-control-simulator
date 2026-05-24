import type { AircraftState } from '../types/aircraft.ts';
import type { Waypoint } from '../types/navigation.ts';
import { distanceNm, bearing } from '../utils/geo.ts';

const WAYPOINT_CAPTURE_DIST_NM = 1.5;

/**
 * Updates an aircraft's navigation logic (following waypoints).
 * Mutates assignedHeading based on route.
 * 
 * @param ac Aircraft state
 * @param waypoints List of all known waypoints
 */
export function updateNavigation(ac: AircraftState, waypoints: Waypoint[]): void {
  // If lost comms, revert to route logic (deterministic lost comms)
  if (ac.emergency === 'radio-failure') {
    ac.assignedHeading = null;
  }

  // If ATC has assigned a heading, aircraft is off route (vectoring)
  if (ac.assignedHeading !== null) {
    return;
  }
  
  const route = ac.flightPlan.route;
  if (route.length === 0 || ac.targetWaypointIndex >= route.length) {
    return; // No route or finished
  }
  
  const targetWpName = route[ac.targetWaypointIndex];
  if (!targetWpName) return;

  const wp = waypoints.find(w => w.name === targetWpName);
  if (!wp) return; // Waypoint not found
  
  const distToWp = distanceNm(ac.kinematics.position, wp.position);
  
  if (distToWp <= WAYPOINT_CAPTURE_DIST_NM) {
    // Reached waypoint, sequence to next
    ac.targetWaypointIndex++;
    return;
  }
  
  // Navigate to current waypoint
  const targetBearing = bearing(ac.kinematics.position, wp.position);
  ac.kinematics.track = targetBearing;
}
