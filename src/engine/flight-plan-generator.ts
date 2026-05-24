import type { AircraftState, FlightPlan } from '../types/aircraft.ts';
import type { Airport } from '../types/airport.ts';
import { SeededRandom } from '../utils/random.ts';
import { aircraftTypes } from '../data/aircraft-types.ts';
import { airlines } from '../data/airlines.ts';
import type { Waypoint } from '../types/navigation.ts';
import { bearing, distanceNm, projectPoint } from '../utils/geo.ts';

/**
 * Deterministically generates realistic flight plans and aircraft states.
 */
export class FlightPlanGenerator {
  private rng: SeededRandom;
  private idCounter = 1;

  constructor(seed: number) {
    this.rng = new SeededRandom(seed);
  }

  /**
   * Spawns a random aircraft (Arrival, Departure, or Overflight)
   */
  spawnRandomAircraft(airports: Airport[], waypoints: Waypoint[]): AircraftState | null {
    if (airports.length === 0 || waypoints.length < 2) return null;

    const r = this.rng.next();
    let type: 'arrival' | 'departure' | 'overflight';
    if (r < 0.4) type = 'arrival';
    else if (r < 0.8) type = 'departure';
    else type = 'overflight';

    const airline = this.rng.pick(airlines);
    const fltNum = this.rng.int(100, 2999);
    const callsign = `${airline.code}${fltNum}`;

    const typeCode = this.rng.pick(Object.keys(aircraftTypes));
    const perf = aircraftTypes[typeCode];
    if (!perf) return null;

    let route: string[] = [];
    let dep = 'UNKNOWN';
    let arr = 'UNKNOWN';
    let phase: AircraftState['phase'] = 'cruise';
    let spawnAlt = 0;
    let spawnSpeed = 0;
    let spawnPos = { lat: 0, lng: 0 };
    let initialHeading = 0;
    let assignedAltitude = 0;

    if (type === 'arrival') {
      const dest = this.rng.pick(airports);
      arr = dest.icao;
      
      // Build an arrival route from outer waypoints inward
      const availableFixes = waypoints.filter(w => distanceNm(w.position, dest.position) > 20);
      const outerFix = this.rng.pick(availableFixes);
      const innerFix = this.rng.pick(availableFixes.filter(w => w.name !== outerFix.name && distanceNm(w.position, dest.position) < distanceNm(outerFix.position, dest.position)));
      
      route = [outerFix.name, innerFix.name, dest.icao]; // Simplified STAR
      
      spawnAlt = this.rng.int(150, 240) * 100;
      assignedAltitude = spawnAlt;
      spawnSpeed = perf.cruiseSpeedKts * this.rng.float(0.8, 1.0);
      spawnPos = { lat: outerFix.position.lat + this.rng.float(-0.1, 0.1), lng: outerFix.position.lng + this.rng.float(-0.1, 0.1) };
      initialHeading = bearing(spawnPos, innerFix.position);
      phase = 'cruise';
    } 
    else if (type === 'departure') {
      const origin = this.rng.pick(airports);
      dep = origin.icao;
      
      // Build a departure route outward
      const availableFixes = waypoints.filter(w => distanceNm(w.position, origin.position) > 10);
      const innerFix = this.rng.pick(availableFixes);
      const outerFix = this.rng.pick(availableFixes.filter(w => w.name !== innerFix.name && distanceNm(w.position, origin.position) > distanceNm(innerFix.position, origin.position)));
      
      route = [innerFix.name, outerFix.name]; // Simplified SID
      
      // Spawn on ground at origin
      spawnAlt = origin.elevation;
      assignedAltitude = this.rng.int(240, 350) * 100;
      spawnSpeed = 0;
      spawnPos = { lat: origin.position.lat, lng: origin.position.lng };
      initialHeading = bearing(spawnPos, innerFix.position); // Will point to first WP but on ground
      phase = 'taxi-out';
    } 
    else {
      // Overflight
      const wp1 = this.rng.pick(waypoints);
      const wp2 = this.rng.pick(waypoints.filter(w => w.name !== wp1.name && distanceNm(w.position, wp1.position) > 30));
      
      route = [wp1.name, wp2.name];
      spawnAlt = this.rng.int(280, 390) * 100;
      assignedAltitude = spawnAlt;
      spawnSpeed = perf.cruiseSpeedKts;
      
      // Spawn before WP1
      const brg = bearing(wp1.position, wp2.position);
      spawnPos = projectPoint(wp1.position, (brg + 180) % 360, this.rng.float(5, 15));
      initialHeading = brg;
      phase = 'cruise';
    }

    const flightPlan: FlightPlan = {
      callsign,
      aircraftType: typeCode,
      departure: dep,
      arrival: arr,
      cruiseAltitude: (type === 'arrival' || type === 'overflight') ? assignedAltitude : assignedAltitude,
      route,
      squawk: this.generateSquawk(),
      filedSpeed: perf.cruiseSpeedKts
    };

    return {
      id: `AC_${this.idCounter++}`,
      callsign,
      aircraftType: typeCode,
      kinematics: {
        position: spawnPos,
        altitude: spawnAlt,
        heading: initialHeading,
        speed: spawnSpeed,
        groundSpeed: spawnSpeed,
        verticalSpeed: type === 'departure' ? perf.maxClimbRateFpm : 0,
        track: initialHeading
      },
      flightPlan,
      phase,
      fuel: {
        currentKg: perf.fuelCapacityKg * this.rng.float(0.4, 0.8),
        maxKg: perf.fuelCapacityKg,
        burnRateKgPerHour: perf.cruiseBurnKgPerHour,
        bingoFuelKg: perf.cruiseBurnKgPerHour * 1.5, // 1.5 hours reserve
        urgency: 'normal'
      },
      emergency: 'none',
      assignedAltitude,
      assignedHeading: null,
      assignedSpeed: null,
      targetWaypointIndex: 0,
      isSelected: false,
      holdingPattern: null,
      clearedForApproach: false,
      clearedForTakeoff: false,
      clearedForLanding: false,
      onGround: type === 'departure'
    };
  }

  private generateSquawk(): string {
    return `${this.rng.int(1,7)}${this.rng.int(0,7)}${this.rng.int(0,7)}${this.rng.int(0,7)}`;
  }
}
