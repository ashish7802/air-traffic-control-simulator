import { SeededRandom } from '../utils/random.ts';
import type { AircraftState, EmergencyType } from '../types/aircraft.ts';
import type { Airport, Runway } from '../types/airport.ts';
import type { SimulationConfig } from '../types/simulation.ts';
import type { Alert, CommLogEntry } from '../types/simulation.ts';

export class EmergencyEngine {
  private rng: SeededRandom;
  private mode: 'realistic' | 'training' | 'chaos';

  // State to avoid duplicating logs or overlapping too many emergencies
  private lastEvaluationTime: number = 0;
  private evalIntervalMs: number = 60000; // Evaluate once per sim-minute

  constructor(config: SimulationConfig) {
    this.mode = config.emergencyMode;
    this.rng = new SeededRandom(config.emergencySeed || 99999);
    
    if (this.mode === 'chaos') this.evalIntervalMs = 10000; // 10s
    if (this.mode === 'training') this.evalIntervalMs = 30000; // 30s
  }

  /**
   * Main emergency tick logic.
   * Evaluates probabilities to spawn new emergencies.
   */
  public tick(
    simTimeMs: number,
    aircraftList: AircraftState[],
    airports: Airport[],
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    if (simTimeMs - this.lastEvaluationTime < this.evalIntervalMs) {
      return; // Only evaluate on interval
    }
    this.lastEvaluationTime = simTimeMs;

    this.evaluateAircraftEmergencies(simTimeMs, aircraftList, alerts, commLog);
    this.evaluateAirportEmergencies(simTimeMs, airports, alerts, commLog);
  }

  /**
   * Triggers a specific emergency on a specific target (for testing or manual injection).
   */
  public triggerManualEmergency(
    emergencyType: string,
    targetId: string | null,
    aircraftList: AircraftState[],
    airports: Airport[],
    simTimeMs: number,
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    // Aircraft emergencies
    const acTypes = ['low-fuel', 'engine-failure', 'medical', 'radio-failure', 'pressurization'];
    if (acTypes.includes(emergencyType)) {
      let targetAc = targetId ? aircraftList.find(a => a.id === targetId) : null;
      if (!targetAc && aircraftList.length > 0) {
        // Pick random aircraft if none specified
        targetAc = aircraftList[Math.floor(this.rng.next() * aircraftList.length)];
      }
      if (targetAc) {
        this.injectAircraftEmergency(targetAc, emergencyType as EmergencyType, simTimeMs, alerts, commLog);
      }
    }

    // Airport emergencies
    const apTypes = ['blocked-runway', 'runway-incursion', 'inspection'];
    if (apTypes.includes(emergencyType)) {
      // Pick random runway from first airport
      if (airports.length > 0) {
        const ap = airports[0];
        if (ap.runways.length > 0) {
          const rw = targetId 
            ? ap.runways.find(r => r.id === targetId) 
            : ap.runways[Math.floor(this.rng.next() * ap.runways.length)];
            
          if (rw) {
            this.injectAirportEmergency(rw, emergencyType as any, simTimeMs, alerts, commLog);
          }
        }
      }
    }
  }

  private evaluateAircraftEmergencies(
    simTimeMs: number,
    aircraftList: AircraftState[],
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    // Define base probability per aircraft per evaluation
    let prob = 0.0005; // realistic (very rare)
    if (this.mode === 'training') prob = 0.05;
    if (this.mode === 'chaos') prob = 0.20;

    for (const ac of aircraftList) {
      if (ac.emergency !== 'none') continue; // Already has an emergency
      if (!ac.onGround && this.rng.next() < prob) {
        const types: EmergencyType[] = ['low-fuel', 'engine-failure', 'medical', 'radio-failure', 'pressurization'];
        const chosenType = types[Math.floor(this.rng.next() * types.length)];
        this.injectAircraftEmergency(ac, chosenType, simTimeMs, alerts, commLog);
      }
    }
  }

  private evaluateAirportEmergencies(
    simTimeMs: number,
    airports: Airport[],
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    let prob = 0.0002;
    if (this.mode === 'training') prob = 0.02;
    if (this.mode === 'chaos') prob = 0.10;

    for (const ap of airports) {
      for (const rw of ap.runways) {
        if (rw.isClosed) {
          // Chance to reopen
          if (this.rng.next() < 0.1) {
            rw.isClosed = false;
            rw.closureReason = 'none';
            alerts.push({
              id: `alert-rw-open-${simTimeMs}`,
              type: 'system',
              severity: 'advisory',
              message: `Runway ${rw.id} at ${ap.icao} is now OPEN.`,
              timestamp: simTimeMs,
              relatedAircraftIds: [],
              acknowledged: false
            });
          }
          continue;
        }

        if (this.rng.next() < prob) {
          const types: Array<'blocked-runway' | 'runway-incursion' | 'inspection'> = ['blocked-runway', 'runway-incursion', 'inspection'];
          const chosen = types[Math.floor(this.rng.next() * types.length)];
          this.injectAirportEmergency(rw, chosen, simTimeMs, alerts, commLog);
        }
      }
    }
  }

  private injectAircraftEmergency(
    ac: AircraftState,
    type: EmergencyType,
    simTimeMs: number,
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    ac.emergency = type;

    let alertSeverity: 'critical' | 'warning' = 'critical';
    let message = '';
    let voice = '';

    switch (type) {
      case 'low-fuel':
        ac.fuel.urgency = 'minimum';
        alertSeverity = 'warning';
        message = `MINIMUM FUEL declared by ${ac.callsign}`;
        voice = `MAYDAY MAYDAY ${ac.callsign} declaring minimum fuel, request priority.`;
        break;
      case 'engine-failure':
        message = `ENGINE FAILURE declared by ${ac.callsign}`;
        voice = `MAYDAY MAYDAY ${ac.callsign} engine failure, requesting immediate return or diversion.`;
        break;
      case 'medical':
        alertSeverity = 'warning';
        message = `MEDICAL EMERGENCY aboard ${ac.callsign}`;
        voice = `PAN-PAN PAN-PAN ${ac.callsign} medical emergency on board, request priority landing and paramedics on standby.`;
        break;
      case 'radio-failure':
        alertSeverity = 'warning';
        message = `RADIO FAILURE (7600) on ${ac.callsign}`;
        ac.flightPlan.squawk = '7600';
        voice = ``; // No voice, they lost comms!
        break;
      case 'pressurization':
        message = `RAPID DEPRESSURIZATION on ${ac.callsign}`;
        voice = `MAYDAY MAYDAY ${ac.callsign} rapid depressurization, executing emergency descent to 10,000.`;
        ac.flightPlan.squawk = '7700';
        break;
      default:
        message = `EMERGENCY declared by ${ac.callsign}`;
        voice = `MAYDAY MAYDAY ${ac.callsign} declaring an emergency.`;
    }

    alerts.push({
      id: `alert-emg-${ac.id}-${simTimeMs}`,
      type: 'system',
      severity: alertSeverity,
      message,
      timestamp: simTimeMs,
      relatedAircraftIds: [ac.id],
      acknowledged: false
    });

    if (voice !== '') {
      commLog.push({
        timestamp: simTimeMs,
        from: ac.callsign,
        to: 'ATC',
        message: voice,
        priority: 'emergency'
      });
    }
  }

  private injectAirportEmergency(
    rw: Runway,
    type: 'blocked-runway' | 'runway-incursion' | 'inspection',
    simTimeMs: number,
    alerts: Alert[],
    commLog: CommLogEntry[]
  ): void {
    rw.isClosed = true;
    rw.closureReason = type;

    let msg = '';
    switch (type) {
      case 'blocked-runway': msg = `Runway ${rw.id} BLOCKED by disabled aircraft.`; break;
      case 'runway-incursion': msg = `RUNWAY INCURSION on ${rw.id}. Immediate go-around advised.`; break;
      case 'inspection': msg = `Runway ${rw.id} closed for FOD inspection.`; break;
    }

    alerts.push({
      id: `alert-rw-${rw.id}-${simTimeMs}`,
      type: 'runway-incursion',
      severity: type === 'runway-incursion' ? 'critical' : 'warning',
      message: msg,
      timestamp: simTimeMs,
      relatedAircraftIds: [],
      acknowledged: false
    });

    if (type === 'runway-incursion') {
      commLog.push({
        timestamp: simTimeMs,
        from: 'TOWER',
        to: 'ALL AIRCRAFT',
        message: `All aircraft on approach to ${rw.id}, go around immediately, runway incursion.`,
        priority: 'emergency'
      });
    }
  }
}
