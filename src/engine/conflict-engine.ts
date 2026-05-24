import type { AircraftState } from '../types/aircraft.ts';
import type { Conflict, ConflictSeverity, Alert } from '../types/simulation.ts';
import { DEG_TO_RAD } from '../utils/constants.ts';

const VERTICAL_SEP_MIN_FT = 1000;
const HORIZONTAL_SEP_MIN_NM = 5.0; 
const CONFLICT_LOOKAHEAD_SEC = 120; // 2 minutes

/**
 * Calculates Time to Closest Point of Approach (TCPA) and distance at that time.
 * Uses local flat-plane approximation which is accurate enough for short distances (ATC scale).
 */
function calculateCPA(
  ac1: AircraftState,
  ac2: AircraftState
): { tcpaSec: number; distAtCpaNm: number; isDiverging: boolean } {
  // Local cartesian projection centered on ac1 (in NM)
  const dLat = ac2.kinematics.position.lat - ac1.kinematics.position.lat;
  const dLng = ac2.kinematics.position.lng - ac1.kinematics.position.lng;
  
  // 60 NM per degree of latitude
  const dpY = dLat * 60;
  // 60 NM per degree of longitude, scaled by cos(lat)
  const dpX = dLng * 60 * Math.cos(ac1.kinematics.position.lat * DEG_TO_RAD);

  // Velocities in NM/sec
  const v1NmSec = ac1.kinematics.groundSpeed / 3600;
  const v1X = v1NmSec * Math.sin(ac1.kinematics.track * DEG_TO_RAD);
  const v1Y = v1NmSec * Math.cos(ac1.kinematics.track * DEG_TO_RAD);

  const v2NmSec = ac2.kinematics.groundSpeed / 3600;
  const v2X = v2NmSec * Math.sin(ac2.kinematics.track * DEG_TO_RAD);
  const v2Y = v2NmSec * Math.cos(ac2.kinematics.track * DEG_TO_RAD);

  // Relative velocity
  const dvX = v2X - v1X;
  const dvY = v2Y - v1Y;

  const dv2 = dvX * dvX + dvY * dvY;
  
  // If relative velocity is effectively zero, they are flying in formation
  if (dv2 < 0.000001) {
    const dist = Math.sqrt(dpX * dpX + dpY * dpY);
    return { tcpaSec: 0, distAtCpaNm: dist, isDiverging: true };
  }

  // Dot product of relative position and relative velocity
  const dot = dpX * dvX + dpY * dvY;
  
  // TCPA in seconds
  const tcpa = -dot / dv2;
  
  if (tcpa < 0) {
    // Already diverging
    const dist = Math.sqrt(dpX * dpX + dpY * dpY);
    return { tcpaSec: 0, distAtCpaNm: dist, isDiverging: true };
  }

  // Calculate positions at TCPA to get DCPA (Distance at CPA)
  const cpaDpX = dpX + dvX * tcpa;
  const cpaDpY = dpY + dvY * tcpa;
  const distAtCpaNm = Math.sqrt(cpaDpX * cpaDpX + cpaDpY * cpaDpY);

  return { tcpaSec: tcpa, distAtCpaNm, isDiverging: false };
}

/**
 * Detects conflicts between all aircraft pairs.
 * Returns active conflicts and new alerts.
 */
export function detectConflicts(
  aircraft: AircraftState[],
  timestampMs: number
): { conflicts: Conflict[], alerts: Alert[] } {
  const conflicts: Conflict[] = [];
  const alerts: Alert[] = [];
  
  const airborne = aircraft.filter(a => !a.onGround);

  for (let i = 0; i < airborne.length; i++) {
    for (let j = i + 1; j < airborne.length; j++) {
      const a1 = airborne[i]!;
      const a2 = airborne[j]!;

      // 1. Current Vertical Separation
      const vSep = Math.abs(a1.kinematics.altitude - a2.kinematics.altitude);
      
      // If they are vertically separated by > 1000ft (and not climbing/descending into each other fast),
      // we might skip. But to be rigorous, we predict vertical overlap.
      
      // 2. Horizontal CPA Math
      const { tcpaSec, distAtCpaNm, isDiverging } = calculateCPA(a1, a2);
      
      // Current Horizontal Separation
      
      const dLat = a2.kinematics.position.lat - a1.kinematics.position.lat;
      const dLng = a2.kinematics.position.lng - a1.kinematics.position.lng;
      const dpY = dLat * 60;
      const dpX = dLng * 60 * Math.cos(a1.kinematics.position.lat * DEG_TO_RAD);
      const hSep = Math.sqrt(dpX * dpX + dpY * dpY);

      // Current Loss of Separation (LOS)
      const currentLoss = (hSep < HORIZONTAL_SEP_MIN_NM) && (vSep < VERTICAL_SEP_MIN_FT);

      // Predicted Vertical Separation at TCPA
      const a1AltAtCpa = a1.kinematics.altitude + (a1.kinematics.verticalSpeed / 60) * tcpaSec;
      const a2AltAtCpa = a2.kinematics.altitude + (a2.kinematics.verticalSpeed / 60) * tcpaSec;
      const predictedVSep = Math.abs(a1AltAtCpa - a2AltAtCpa);
      
      const predictedLoss = (!isDiverging && tcpaSec <= CONFLICT_LOOKAHEAD_SEC && distAtCpaNm < HORIZONTAL_SEP_MIN_NM && predictedVSep < VERTICAL_SEP_MIN_FT);

      if (currentLoss || predictedLoss) {
        let severity: ConflictSeverity;
        
        if (currentLoss) {
          severity = 'critical';
        } else if (tcpaSec < 45) {
          severity = 'warning';
        } else {
          severity = 'caution';
        }

        const conflictId = [a1.id, a2.id].sort().join('-');

        conflicts.push({
          id: conflictId,
          aircraftIdA: a1.id,
          aircraftIdB: a2.id,
          horizontalSepNm: hSep,
          verticalSepFt: vSep,
          timeToClosestApproachSec: currentLoss ? 0 : tcpaSec,
          severity
        });
        
        // Generate Alert
        const msg = currentLoss 
          ? `WARNING — ${a1.callsign} / ${a2.callsign} loss of separation! (${hSep.toFixed(1)}NM, ${Math.round(vSep)}FT)`
          : `CAUTION — ${a1.callsign} / ${a2.callsign} predicted loss of separation in ${Math.round(tcpaSec)} sec`;
          
        alerts.push({
          id: `alert-${conflictId}-${timestampMs}`,
          type: 'conflict',
          severity,
          message: msg,
          timestamp: timestampMs,
          relatedAircraftIds: [a1.id, a2.id],
          acknowledged: false
        });
      }
    }
  }

  return { conflicts, alerts };
}
