import type { AircraftState, AircraftPerformance } from '../types/aircraft.ts';
import type { WeatherState } from '../types/weather.ts';
import { projectPoint, headingDifference, distanceNm } from '../utils/geo.ts';
import type { SeededRandom } from '../utils/random.ts';

/**
 * Updates an aircraft's physical state for one tick.
 * Handles position, altitude, speed, and heading transitions.
 * 
 * @param ac The aircraft state to update (mutates in place)
 * @param perf The performance envelope for this aircraft type
 * @param dtMs Delta time in milliseconds (scaled by simulation speed)
 */
export function updateAircraftPhysics(
  ac: AircraftState,
  perf: AircraftPerformance,
  weather: WeatherState,
  dtMs: number,
  rng: SeededRandom
): void {
  const dtSec = dtMs / 1000;
  
  // 1. Update Heading (Turn towards assigned heading or track)
  const targetHeading = ac.assignedHeading !== null ? ac.assignedHeading : ac.kinematics.track;
  const hdgDiff = headingDifference(ac.kinematics.heading, targetHeading);
  
  if (Math.abs(hdgDiff) > 0.1) {
    const turnAmount = Math.min(Math.abs(hdgDiff), perf.standardTurnRateDegPerSec * dtSec);
    const sign = hdgDiff > 0 ? 1 : -1;
    ac.kinematics.heading = (ac.kinematics.heading + sign * turnAmount + 360) % 360;
  } else {
    ac.kinematics.heading = targetHeading;
  }

  // 2. Update Speed
  let targetSpeed = ac.assignedSpeed !== null ? ac.assignedSpeed : perf.cruiseSpeedKts;
  let accelKtsPerSec = 3; // Knots per second acceleration/deceleration
  
  // Phase specific overrides
  if (ac.phase === 'taxi-out' || ac.phase === 'taxi-in' || ac.phase === 'hold-short' || ac.phase === 'parked') {
    targetSpeed = 0;
    accelKtsPerSec = 5; // Fast braking
  } else if (ac.phase === 'takeoff') {
    targetSpeed = perf.cruiseSpeedKts; // Will accelerate through Vr
    accelKtsPerSec = 5;
  } else if (ac.phase === 'approach' || ac.phase === 'final') {
    targetSpeed = ac.assignedSpeed !== null ? ac.assignedSpeed : perf.approachSpeedKts;
  } else if (ac.phase === 'landing') {
    targetSpeed = 0; // Decelerate on runway
    accelKtsPerSec = 6;
  }
  
  const speedDiff = targetSpeed - ac.kinematics.speed;
  
  if (Math.abs(speedDiff) > 0.5) {
    const accel = Math.min(Math.abs(speedDiff), accelKtsPerSec * dtSec);
    ac.kinematics.speed += speedDiff > 0 ? accel : -accel;
  }
  
  // 3. Apply Wind Drift (Calculate Track and Ground Speed)
  let windDir = 0;
  let windSpd = 0;
  
  if (!ac.onGround) {
    const layer = weather.windLayers.find(l => ac.kinematics.altitude >= l.altitudeMinFt && ac.kinematics.altitude <= l.altitudeMaxFt);
    if (layer) {
      windDir = layer.directionDeg;
      windSpd = layer.speedKts;
    }
  }

  if (windSpd > 0 && ac.kinematics.speed > 0) {
    // Convert to radians
    const hdgRad = ac.kinematics.heading * (Math.PI / 180);
    // Wind direction is WHERE IT COMES FROM, so wind vector travels towards (windDir + 180)
    const windRad = (windDir + 180) % 360 * (Math.PI / 180);
    
    // Aircraft velocity vector
    const vx = ac.kinematics.speed * Math.sin(hdgRad);
    const vy = ac.kinematics.speed * Math.cos(hdgRad);
    
    // Wind velocity vector
    const wx = windSpd * Math.sin(windRad);
    const wy = windSpd * Math.cos(windRad);
    
    // Ground velocity vector
    const gx = vx + wx;
    const gy = vy + wy;
    
    ac.kinematics.groundSpeed = Math.sqrt(gx * gx + gy * gy);
    const trackDeg = Math.atan2(gx, gy) * (180 / Math.PI);
    ac.kinematics.track = (trackDeg + 360) % 360;
  } else {
    ac.kinematics.groundSpeed = ac.kinematics.speed;
    ac.kinematics.track = ac.kinematics.heading;
  }

  // 3. Update Altitude
  let targetAlt = ac.assignedAltitude;

  // Emergency Overrides
  let climbRateLimit = perf.maxClimbRateFpm;
  let descentRateLimit = perf.maxDescentRateFpm;
  
  if (ac.emergency === 'pressurization') {
    if (ac.kinematics.altitude > 10000) {
      targetAlt = 10000;
      ac.assignedAltitude = 10000;
      descentRateLimit = -6000; // Emergency descent rate
    }
  } else if (ac.emergency === 'engine-failure') {
    climbRateLimit = 500; // Degraded single-engine climb
    // Single engine absolute ceiling is lower
    if (targetAlt > 25000) targetAlt = 25000;
  }
  
  if (ac.phase === 'taxi-out' || ac.phase === 'taxi-in' || ac.phase === 'hold-short' || ac.phase === 'lineup' || ac.phase === 'parked' || ac.phase === 'landing') {
     targetAlt = ac.kinematics.altitude; // Stay on ground
  }
  
  const altDiff = targetAlt - ac.kinematics.altitude;
  
  if (Math.abs(altDiff) > 5 && !ac.onGround) {
    // Determine climb/descend state
    const isClimb = altDiff > 0;
    let rateFpm = isClimb ? climbRateLimit : descentRateLimit;
    
    // On final approach, use standard 3 deg glideslope roughly ~700fpm
    if (ac.phase === 'final') {
      rateFpm = -700;
      
      // Unstable approach detection
      if (ac.kinematics.speed > perf.approachSpeedKts + 25 || ac.kinematics.speed < perf.approachSpeedKts - 10) {
        if (ac.kinematics.altitude < 1000 && ac.emergency === 'none') {
          // Trigger unstable approach emergency
          ac.emergency = 'unstable-approach';
          ac.phase = 'go-around';
          ac.assignedAltitude = 3000;
          targetAlt = 3000;
          rateFpm = climbRateLimit;
        }
      }
    }

    // Calculate vertical speed
    ac.kinematics.verticalSpeed = isClimb ? rateFpm : -Math.abs(rateFpm);
    
    // Apply vertical delta
    const deltaAlt = (ac.kinematics.verticalSpeed / 60) * dtSec;
    if (Math.abs(deltaAlt) > Math.abs(altDiff)) {
      ac.kinematics.altitude = targetAlt;
      ac.kinematics.verticalSpeed = 0;
    } else {
      ac.kinematics.altitude += deltaAlt;
    }
  } else {
    // On ground or level
    ac.kinematics.altitude = targetAlt;
    ac.kinematics.verticalSpeed = 0;
  }

  // 4. Update Position
  // Convert ground speed (knots) to NM per second
  const speedNmPerSec = ac.kinematics.groundSpeed / 3600;
  const distNm = speedNmPerSec * dtSec;
  
  ac.kinematics.position = projectPoint(
    ac.kinematics.position,
    ac.kinematics.track,
    distNm
  );
  
  // 5. Turbulence Disturbance
  if (!ac.onGround) {
    for (const cell of weather.cells) {
      if (ac.kinematics.altitude >= cell.baseAltitudeFt && ac.kinematics.altitude <= cell.topAltitudeFt) {
        const dist = distanceNm(ac.kinematics.position, cell.position);
        if (dist <= cell.radiusNm) {
          // Inside cell
          let severityScale = 0;
          switch (cell.intensity) {
            case 'light': severityScale = 1; break;
            case 'moderate': severityScale = 3; break;
            case 'severe': severityScale = 6; break;
            case 'extreme': severityScale = 10; break;
          }
          
          // Apply deterministic jitter
          const altJitter = rng.float(-1, 1) * severityScale * 2;
          const hdgJitter = rng.float(-1, 1) * severityScale * 0.2;
          
          ac.kinematics.altitude += altJitter;
          ac.kinematics.heading = (ac.kinematics.heading + hdgJitter + 360) % 360;
          
          // Emit a temporary flag for comms if we wanted to
          break; // Only apply one cell's influence
        }
      }
    }
  }
  
  // 6. Update Fuel
  const burnKgPerSec = perf.cruiseBurnKgPerHour / 3600;
  ac.fuel.currentKg = Math.max(0, ac.fuel.currentKg - burnKgPerSec * dtSec);

  // 7. Fuel Urgency Escalation
  const fuelRatio = ac.fuel.currentKg / ac.fuel.maxKg;
  if (fuelRatio < 0.05) {
    ac.fuel.urgency = 'mayday';
    if (ac.emergency === 'none') ac.emergency = 'low-fuel';
  } else if (fuelRatio < 0.10) {
    ac.fuel.urgency = 'minimum';
    if (ac.emergency === 'none') ac.emergency = 'low-fuel';
  } else if (fuelRatio < 0.20) {
    ac.fuel.urgency = 'low';
  } else {
    // Don't downgrade if emergency already set from outside
    if (ac.emergency !== 'low-fuel') ac.fuel.urgency = 'normal';
  }
}
