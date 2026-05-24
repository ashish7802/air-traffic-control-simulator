import type { SimulationConfig, SimulationState } from '../types/simulation.ts';
import type { AircraftState, TrailPoint } from '../types/aircraft.ts';
import { updateAircraftPhysics } from './aircraft-physics.ts';
import { updateNavigation } from './navigation-engine.ts';
import { detectConflicts } from './conflict-engine.ts';
import { FlightPlanGenerator } from './flight-plan-generator.ts';
import { AirportOperationsEngine } from './airport-ops-engine.ts';
import { EmergencyEngine } from './emergency-engine.ts';
import { WeatherEngine } from './weather-engine.ts';
import { airports } from '../data/airports.ts';
import { waypoints } from '../data/waypoints.ts';
import { aircraftTypes } from '../data/aircraft-types.ts';
import { DEFAULT_CONFIG } from './simulation-config.ts';
import type { ATCCommandMessage, StateUpdateEvent } from './worker-protocol.ts';
import { SeededRandom } from '../utils/random.ts';
import { distanceNm } from '../utils/geo.ts';
import { IncidentTracker } from './incident-tracker.ts';
import { ScenarioEngine } from './scenario-engine.ts';

/**
 * Core simulation orchestrator.
 * Runs in the Web Worker, ticks at a fixed rate, and manages all subsystems.
 */
export class SimulationEngine {
  private config: SimulationConfig;
  public state: SimulationState;
  private fpg: FlightPlanGenerator;
  private ops: AirportOperationsEngine;
  private wx: WeatherEngine;
  private emg: EmergencyEngine;
  private rng: SeededRandom;
  
  public incidentTracker: IncidentTracker;
  public scenarioEngine: ScenarioEngine;
  private loggedEmergencies = new Set<string>(); // "aircraftId-emergencyType"
  private loggedRunwayClosures = new Set<string>(); // "runwayId-closureReason"

  private nextSpawnTime = 0;

  constructor(config: SimulationConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    // Seeded random for deterministic behavior
    // Seeded random for deterministic behavior
    const seed = 12345;
    this.fpg = new FlightPlanGenerator(seed);
    this.ops = new AirportOperationsEngine();
    this.wx = new WeatherEngine(seed);
    this.emg = new EmergencyEngine(config);
    this.rng = new SeededRandom(seed);
    this.incidentTracker = new IncidentTracker();

    this.state = {
      tick: 0,
      timestamp: 0,
      realTimestamp: Date.now(),
      speed: 1,
      paused: true,
      aircraft: [],
      trails: new Map<string, TrailPoint[]>(),
      airports: structuredClone(airports),
      waypoints: structuredClone(waypoints),
      weather: this.wx.generateInitialState(),
      conflicts: [],
      alerts: [],
      commLog: [],
      stats: {
        totalAircraft: 0,
        airborne: 0,
        onGround: 0,
        departures: 0,
        arrivals: 0,
        conflicts: 0,
        emergencies: 0,
        operationsPerHour: 0
      },
      incidents: this.incidentTracker.getIncidents()
    };

    this.scenarioEngine = new ScenarioEngine(this.state as any, this.emg);
    
    // Initial spawn
    this.nextSpawnTime = 5000; // spawn first aircraft after 5s of sim time
  }

  /**
   * Main simulation tick
   */
  tick(dtMs: number): void {
    // Tick scenario engine
    this.scenarioEngine.tick(this.state.timestamp);

    this.state.tick++;
    this.state.timestamp += dtMs;
    this.state.realTimestamp = Date.now();

    // 1. Spawner
    this.handleSpawning();

    // 2. Update aircraft
    for (const ac of this.state.aircraft) {
      this.updateAircraft(ac, dtMs);
    }
    
    // 3. 1Hz Updates (Trails, Conflicts, Ops, Wx)
    if (this.state.tick % this.config.tickRateHz === 0) {
      this.updateTrails();
      this.checkConflicts();
      this.wx.updateWeather(this.state.weather, 1.0); // 1 sec
      
      // Determine surface wind direction for runway ops
      let sfcWindDir = 0;
      if (this.state.weather.windLayers.length > 0) {
         const sfcLayer = this.state.weather.windLayers.find(l => l.altitudeMinFt === 0);
         if (sfcLayer) sfcWindDir = sfcLayer.directionDeg;
      }
      this.ops.updateActiveRunways(this.state.airports, sfcWindDir);
      
      // Emergency generation tick
      this.emg.tick(
        this.state.timestamp,
        this.state.aircraft,
        this.state.airports,
        this.state.alerts,
        this.state.commLog
      );

      // Audit emergencies
      for (const ac of this.state.aircraft) {
        if (ac.emergency !== 'none') {
          const key = `${ac.id}-${ac.emergency}`;
          if (!this.loggedEmergencies.has(key)) {
            this.loggedEmergencies.add(key);
            this.incidentTracker.addIncident(
              'emergency',
              'critical',
              `MAYDAY: ${ac.callsign} declared emergency: ${ac.emergency}`,
              [ac.id],
              this.state.timestamp
            );
          }
        }
      }

      // Audit runway closures
      for (const ap of this.state.airports) {
        for (const rw of ap.runways) {
          if (rw.isClosed) {
            const key = `${rw.id}-${rw.closureReason}`;
            if (!this.loggedRunwayClosures.has(key)) {
              this.loggedRunwayClosures.add(key);
              this.incidentTracker.addIncident(
                'runway',
                rw.closureReason === 'runway-incursion' ? 'critical' : 'warning',
                `Runway ${rw.id} closed due to ${rw.closureReason}`,
                [],
                this.state.timestamp
              );
            }
          } else {
            for (const key of Array.from(this.loggedRunwayClosures.keys())) {
              if (key.startsWith(`${rw.id}-`)) {
                this.loggedRunwayClosures.delete(key);
                this.incidentTracker.addIncident(
                  'runway',
                  'info',
                  `Runway ${rw.id} at ${ap.icao} is now open`,
                  [],
                  this.state.timestamp
                );
              }
            }
          }
        }
      }
      
      // Weather chatter (turbulence reports)
      for (const ac of this.state.aircraft) {
        if (ac.onGround) continue;
        for (const cell of this.state.weather.cells) {
          if (ac.kinematics.altitude >= cell.baseAltitudeFt && ac.kinematics.altitude <= cell.topAltitudeFt) {
            const dist = distanceNm(ac.kinematics.position, cell.position);
            if (dist <= cell.radiusNm) {
              // 5% chance per second to report turbulence if inside a cell
              if (this.rng.float(0, 1) < 0.05) {
                const sev = cell.intensity === 'light' ? 'light' : cell.intensity === 'moderate' ? 'moderate' : 'severe';
                this.logComm(ac.callsign, 'ATC', `encountering ${sev} turbulence`, 'routine');
              }
              break;
            }
          }
        }
      }
    }

    // Update stats
    this.state.stats.totalAircraft = this.state.aircraft.length;
    this.state.stats.airborne = this.state.aircraft.filter(a => !a.onGround).length;
  }
  
  private handleSpawning(): void {
    if (this.state.timestamp >= this.nextSpawnTime && this.state.aircraft.length < this.config.maxAircraft) {
      const ac = this.fpg.spawnRandomAircraft(this.state.airports, this.state.waypoints);
      if (ac) {
        this.state.aircraft.push(ac);
        this.state.trails.set(ac.id, []);
        
        let msg = '';
        if (ac.phase === 'climb') {
           msg = `passing FL${(ac.kinematics.altitude / 100).toFixed(0)} for FL${(ac.assignedAltitude / 100).toFixed(0)}`;
        } else {
           msg = `checking in, FL${(ac.kinematics.altitude / 100).toFixed(0)}`;
        }
        this.logComm(ac.callsign, 'ATC', msg, 'routine');
        this.incidentTracker.addIncident('system event', 'info', `${ac.callsign} (${ac.aircraftType}) entered sector`, [ac.id], this.state.timestamp);
      }
      
      // Jitter spawn time between 50% and 150% of the configured interval
      const jitter = (Math.random() * 0.5 + 0.75);
      this.nextSpawnTime = this.state.timestamp + (this.config.spawnIntervalSec * 1000 * jitter);
    }
  }

  private updateAircraft(ac: AircraftState, dtMs: number): void {
    const perf = aircraftTypes[ac.aircraftType];
    if (!perf) return;

    const oldWpIdx = ac.targetWaypointIndex;

    // Navigation decides where to go
    updateNavigation(ac, this.state.waypoints);
    
    // Physics moves the aircraft
    updateAircraftPhysics(ac, perf, this.state.weather, dtMs, this.rng);
    
    // Phase transitions
    if (ac.phase === 'takeoff' && ac.kinematics.speed > perf.minSpeedKts) {
       ac.phase = 'climb';
       ac.onGround = false;
       ac.clearedForTakeoff = false;
    }
    
    if (ac.phase === 'approach' && ac.clearedForLanding && ac.kinematics.altitude < 50) {
       ac.phase = 'landing';
       ac.onGround = true;
    }
    
    // Check if runway was closed while on approach
    if (ac.phase === 'approach' || ac.phase === 'final') {
       const apt = this.state.airports.find(a => a.icao === ac.flightPlan.arrival);
       if (apt) {
         // Assuming we can figure out which runway it was cleared for, or simply check all active
         const arrivalRw = this.ops.getBestArrivalRunway(apt);
         if (!arrivalRw) {
           // No open runways at all
           if (ac.emergency !== 'unstable-approach') {
             ac.phase = 'go-around';
             ac.assignedAltitude = 3000;
             this.logComm('SYSTEM', ac.callsign, `Runways closed, execute missed approach.`, 'emergency');
             ac.clearedForLanding = false;
           }
         }
       }
    }
    
    if (ac.phase === 'landing' && ac.kinematics.speed < 40) {
       ac.phase = 'taxi-in';
       ac.clearedForLanding = false;
       // We'd clear the runway here in a full simulation
       const apt = this.state.airports.find(a => a.icao === ac.flightPlan.arrival);
       if (apt) {
         for (const rw of apt.runways) {
            if (rw.occupiedBy === ac.id) {
               this.ops.clearRunway(rw);
            }
         }
       }
    }

    // Automatic Comms: Waypoint sequencing
    if (ac.targetWaypointIndex > oldWpIdx && ac.targetWaypointIndex < ac.flightPlan.route.length) {
       const nextWp = ac.flightPlan.route[ac.targetWaypointIndex];
       if (nextWp) {
         // Randomly report position occasionally
         if (Math.random() < 0.3) {
           this.logComm(ac.callsign, 'ATC', `direct ${nextWp}`, 'routine');
         }
       }
    }
  }

  private updateTrails(): void {
    for (const ac of this.state.aircraft) {
      const trail = this.state.trails.get(ac.id) || [];
      trail.push({
        position: { ...ac.kinematics.position },
        altitude: ac.kinematics.altitude,
        timestamp: this.state.timestamp
      });
      
      // Trim trail
      if (trail.length > this.config.trailLength) {
        trail.shift();
      }
      this.state.trails.set(ac.id, trail);
    }
  }

  private checkConflicts(): void {
    const { conflicts, alerts } = detectConflicts(
      this.state.aircraft,
      this.state.timestamp
    );
    
    this.state.conflicts = conflicts;
    
    // Process new alerts (in a real system we'd track alert lifecycle)
    // For now, we'll just log new alerts if they haven't been seen in the last few seconds
    // Since this runs every 1Hz, we'd flood the comms if we aren't careful.
    // Let's only log alerts that just crossed a severity threshold or are brand new
    for (const alert of alerts) {
      // Find existing alert for this pair
      const existingIdx = this.state.alerts.findIndex(a => 
        a.relatedAircraftIds.includes(alert.relatedAircraftIds[0]!) && 
        a.relatedAircraftIds.includes(alert.relatedAircraftIds[1]!)
      );

      if (existingIdx === -1) {
        // New alert
        this.state.alerts.push(alert);
        this.logComm('SYSTEM', 'ALL', alert.message, alert.severity as 'routine' | 'caution' | 'emergency');
        this.incidentTracker.addIncident(
          'conflict',
          alert.severity === 'critical' ? 'critical' : 'warning',
          alert.message,
          alert.relatedAircraftIds,
          this.state.timestamp
        );
      } else {
        const existing = this.state.alerts[existingIdx]!;
        // Upgrade severity if needed
        if (existing.severity !== alert.severity && alert.severity === 'critical') {
           existing.severity = alert.severity;
           existing.message = alert.message;
           this.logComm('SYSTEM', 'ALL', alert.message, 'emergency');
        } else {
           // Just update message/timestamp silently
           existing.message = alert.message;
           existing.timestamp = alert.timestamp;
        }
      }
    }

    // Clean up stale alerts (conflicts that resolved)
    this.state.alerts = this.state.alerts.filter(a => {
      // Keep if there's an active conflict for this pair
      return conflicts.some(c => 
        c.aircraftIdA === a.relatedAircraftIds[0] && 
        c.aircraftIdB === a.relatedAircraftIds[1]
      );
    });
  }

  triggerEmergency(type: string, aircraftId: string | null): void {
    this.emg.triggerManualEmergency(
      type,
      aircraftId,
      this.state.aircraft,
      this.state.airports,
      this.state.timestamp,
      this.state.alerts,
      this.state.commLog
    );
  }

  handleATCCommand(msg: ATCCommandMessage): void {
    const { command } = msg;
    const ac = this.state.aircraft.find(a => a.id === command.aircraftId);
    if (!ac) return;

    switch (command.type) {
      case 'heading':
        ac.assignedHeading = command.heading;
        this.logComm('ATC', ac.callsign, `Fly heading ${String(command.heading).padStart(3, '0')}`, 'routine');
        break;
      case 'altitude':
        ac.assignedAltitude = command.altitude;
        this.logComm('ATC', ac.callsign, `Climb and maintain ${command.altitude}`, 'routine');
        break;
      case 'speed':
        ac.assignedSpeed = command.speed;
        this.logComm('ATC', ac.callsign, `Maintain ${command.speed} knots`, 'routine');
        break;
      case 'direct-to':
        ac.assignedHeading = null;
        const idx = ac.flightPlan.route.findIndex(w => w === command.waypointName);
        if (idx !== -1) {
           ac.targetWaypointIndex = idx;
        } else {
           ac.flightPlan.route.splice(ac.targetWaypointIndex, 0, command.waypointName);
        }
        this.logComm('ATC', ac.callsign, `Cleared direct ${command.waypointName}`, 'routine');
        break;
      case 'landing-clearance':
        ac.clearedForLanding = true;
        this.logComm('ATC', ac.callsign, `Cleared to land runway ${command.runwayId}`, 'routine');
        break;
      case 'takeoff-clearance':
        ac.clearedForTakeoff = true;
        ac.phase = 'takeoff';
        const aptDep = this.state.airports.find(a => a.icao === ac.flightPlan.departure);
        if (aptDep) {
          const rw = aptDep.runways.find(r => r.id === command.runwayId);
          if (rw) {
             ac.kinematics.heading = rw.activeDirection;
             this.ops.occupyRunway(rw, ac.id);
          }
        }
        this.logComm('ATC', ac.callsign, `Cleared for takeoff runway ${command.runwayId}`, 'routine');
        break;
      case 'line-up-and-wait':
        ac.phase = 'lineup';
        const aptLu = this.state.airports.find(a => a.icao === ac.flightPlan.departure);
        if (aptLu) {
          const rw = aptLu.runways.find(r => r.id === command.runwayId);
          if (rw) {
             this.ops.occupyRunway(rw, ac.id);
          }
        }
        this.logComm('ATC', ac.callsign, `Line up and wait runway ${command.runwayId}`, 'routine');
        break;
      case 'go-around':
        ac.phase = 'go-around';
        ac.clearedForLanding = false;
        ac.assignedAltitude = ac.kinematics.altitude + 3000; // Go around altitude
        ac.onGround = false;
        this.logComm('ATC', ac.callsign, `Go around, acknowledge`, 'emergency');
        break;
      case 'expedite':
        this.logComm('ATC', ac.callsign, `Expedite descent/climb immediately`, 'emergency');
        break;
      case 'emergency-land':
        ac.clearedForLanding = true;
        this.logComm('ATC', ac.callsign, `Cleared to land any runway, emergency equipment standing by`, 'emergency');
        break;
    }

    // Log ATC commands in the Incident Tracker
    let cmdDesc = '';
    switch (command.type) {
      case 'heading': cmdDesc = `Assigned heading ${command.heading}°`; break;
      case 'altitude': cmdDesc = `Assigned altitude ${command.altitude} ft`; break;
      case 'speed': cmdDesc = `Assigned speed ${command.speed} kts`; break;
      case 'direct-to': cmdDesc = `Cleared direct to ${command.waypointName}`; break;
      case 'landing-clearance': cmdDesc = `Cleared to land runway ${command.runwayId}`; break;
      case 'takeoff-clearance': cmdDesc = `Cleared for takeoff runway ${command.runwayId}`; break;
      case 'line-up-and-wait': cmdDesc = `Line up and wait runway ${command.runwayId}`; break;
      case 'go-around': cmdDesc = `Go around executed`; break;
      case 'expedite': cmdDesc = `Expedite instructed`; break;
      case 'emergency-land': cmdDesc = `Cleared for emergency landing`; break;
    }
    if (cmdDesc) {
      this.incidentTracker.addIncident('ATC command', 'info', `${ac.callsign}: ${cmdDesc}`, [ac.id], this.state.timestamp);
    }
  }

  selectAircraft(aircraftId: string | null): void {
    for (const ac of this.state.aircraft) {
      ac.isSelected = (ac.id === aircraftId);
    }
  }
  
  private logComm(from: string, to: string, message: string, priority: 'routine' | 'caution' | 'emergency'): void {
    this.state.commLog.push({
      timestamp: this.state.timestamp,
      from,
      to,
      message,
      priority
    });
    // Keep last 50
    if (this.state.commLog.length > 50) {
      this.state.commLog.shift();
    }
  }

  /**
   * Generates a snapshot for the main thread.
   */
  generateSnapshot(): StateUpdateEvent {
    // We must serialize the snapshot cleanly
    // Maps -> plain objects, remove methods, etc.
    const serializedTrails: Record<string, any[]> = {};
    for (const [id, trail] of this.state.trails.entries()) {
      serializedTrails[id] = trail.map(t => ({
        lat: t.position.lat,
        lng: t.position.lng,
        altitude: t.altitude,
        timestamp: t.timestamp
      }));
    }

    const serializedAircraft = this.state.aircraft.map(ac => ({
      id: ac.id,
      callsign: ac.callsign,
      aircraftType: ac.aircraftType,
      lat: ac.kinematics.position.lat,
      lng: ac.kinematics.position.lng,
      altitude: ac.kinematics.altitude,
      heading: ac.kinematics.heading,
      speed: ac.kinematics.speed,
      groundSpeed: ac.kinematics.groundSpeed,
      verticalSpeed: ac.kinematics.verticalSpeed,
      track: ac.kinematics.track,
      phase: ac.phase,
      emergency: ac.emergency,
      assignedAltitude: ac.assignedAltitude,
      assignedHeading: ac.assignedHeading,
      assignedSpeed: ac.assignedSpeed,
      fuelKg: ac.fuel.currentKg,
      fuelMaxKg: ac.fuel.maxKg,
      fuelUrgency: ac.fuel.urgency,
      departure: ac.flightPlan.departure,
      arrival: ac.flightPlan.arrival,
      callsignShort: ac.callsign,
      isSelected: ac.isSelected,
      onGround: ac.onGround,
      clearedForApproach: ac.clearedForApproach,
      clearedForTakeoff: ac.clearedForTakeoff,
      clearedForLanding: ac.clearedForLanding
    }));

    return {
      type: 'state-update',
      tick: this.state.tick,
      timestamp: this.state.timestamp,
      realTimestamp: this.state.realTimestamp,
      speed: this.state.speed,
      paused: this.state.paused,
      aircraft: serializedAircraft,
      trails: serializedTrails,
      conflicts: this.state.conflicts.map(c => ({
        id: c.id,
        aircraftIdA: c.aircraftIdA,
        aircraftIdB: c.aircraftIdB,
        horizontalSepNm: c.horizontalSepNm,
        verticalSepFt: c.verticalSepFt,
        severity: c.severity
      })),
      alerts: this.state.alerts.map(a => ({
        id: a.id,
        type: a.type,
        severity: a.severity,
        message: a.message,
        timestamp: a.timestamp,
        relatedAircraftIds: [...a.relatedAircraftIds],
        acknowledged: a.acknowledged
      })),
      commLog: [...this.state.commLog],
      stats: { ...this.state.stats },
      weather: {
        visibility: this.state.weather.visibility,
        ceilingFt: this.state.weather.ceilingFt,
        windLayers: [...this.state.weather.windLayers],
        cells: this.state.weather.cells.map(c => ({
          id: c.id,
          lat: c.position.lat,
          lng: c.position.lng,
          radiusNm: c.radiusNm,
          intensity: c.intensity,
          type: c.type,
          topAltitudeFt: c.topAltitudeFt,
          baseAltitudeFt: c.baseAltitudeFt
        })),
        temperature: this.state.weather.temperature,
        altimeterSetting: this.state.weather.altimeterSetting
      },
      incidents: this.incidentTracker.getIncidents()
    };
  }

  setIncidents(incidents: any[]): void {
    this.incidentTracker.setIncidents(incidents);
    this.loggedEmergencies.clear();
    this.loggedRunwayClosures.clear();
    for (const inc of incidents) {
      if (inc.type === 'emergency' && inc.relatedAircraftIds?.length > 0) {
        const ac = this.state.aircraft.find((a: any) => a.id === inc.relatedAircraftIds[0]);
        if (ac && ac.emergency !== 'none') {
          this.loggedEmergencies.add(`${ac.id}-${ac.emergency}`);
        }
      }
    }
    // Repopulate runway closures from the current airport runways state
    for (const ap of this.state.airports) {
      for (const rw of ap.runways) {
        if (rw.isClosed) {
          this.loggedRunwayClosures.add(`${rw.id}-${rw.closureReason}`);
        }
      }
    }
  }

  exportState(): any {
    const trailsRecord: Record<string, any[]> = {};
    for (const [id, trail] of this.state.trails.entries()) {
      trailsRecord[id] = trail;
    }

    return {
      tick: this.state.tick,
      timestamp: this.state.timestamp,
      aircraft: this.state.aircraft,
      trails: trailsRecord,
      airports: this.state.airports,
      weather: this.state.weather,
      conflicts: this.state.conflicts,
      alerts: this.state.alerts,
      commLog: this.state.commLog,
      stats: this.state.stats,
      incidents: this.incidentTracker.getIncidents()
    };
  }

  importState(data: any): void {
    this.state.tick = data.tick;
    this.state.timestamp = data.timestamp;
    this.state.aircraft = data.aircraft || [];
    
    this.state.trails.clear();
    if (data.trails) {
      for (const [id, trail] of Object.entries(data.trails)) {
        this.state.trails.set(id, trail as any);
      }
    }

    this.state.airports = data.airports || [];
    this.state.weather = data.weather;
    this.state.conflicts = data.conflicts || [];
    this.state.alerts = data.alerts || [];
    this.state.commLog = data.commLog || [];
    this.state.stats = data.stats;
    
    this.setIncidents(data.incidents || []);
  }
}
