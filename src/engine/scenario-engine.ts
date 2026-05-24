import type { ScenarioDefinition, ScenarioEvent } from '../types/scenario.ts';
import type { SimulationState } from '../types/simulation.ts';
import type { EmergencyEngine } from './emergency-engine.ts';

export class ScenarioEngine {
  private scenario: ScenarioDefinition | null = null;
  private firedEvents = new Set<number>(); // Track indices of events that have been fired
  private state: SimulationState;
  private emg: EmergencyEngine;

  constructor(
    state: SimulationState,
    emg: EmergencyEngine
  ) {
    this.state = state;
    this.emg = emg;
  }

  /** Set the active scenario and clear fired events */
  setScenario(scenario: ScenarioDefinition): void {
    this.scenario = scenario;
    this.firedEvents.clear();
  }

  /** Get current active scenario */
  getScenario(): ScenarioDefinition | null {
    return this.scenario;
  }

  /** Reset event tracker for deterministic replay/restart */
  reset(): void {
    this.firedEvents.clear();
  }

  /** Check and execute scheduled events */
  tick(simTimeMs: number): void {
    if (!this.scenario) return;

    const timeSec = simTimeMs / 1000;
    
    this.scenario.events.forEach((event, index) => {
      if (!this.firedEvents.has(index) && timeSec >= event.timeSec) {
        this.firedEvents.add(index);
        this.executeEvent(event);
      }
    });
  }

  /** Expose manual trigger support for dev tools and hooks */
  triggerEvent(event: ScenarioEvent): void {
    this.executeEvent(event);
  }

  private executeEvent(event: ScenarioEvent): void {
    switch (event.type) {
      case 'emergency': {
        const type = event.params.type;
        const targetId = event.params.targetAircraftId || null;
        this.emg.triggerManualEmergency(
          type,
          targetId,
          this.state.aircraft,
          this.state.airports,
          this.state.timestamp,
          this.state.alerts,
          this.state.commLog
        );
        break;
      }
      
      case 'runway-closure': {
        const airportIcao = event.params.airportIcao || (this.state.airports[0]?.icao);
        const runwayId = event.params.runwayId;
        const closureType = event.params.closureType || 'blocked-runway'; // blocked-runway | runway-incursion | inspection
        const apt = this.state.airports.find(a => a.icao === airportIcao);
        if (apt) {
          const rw = apt.runways.find(r => r.id === runwayId);
          if (rw) {
            this.emg.triggerManualEmergency(
              closureType,
              rw.id,
              this.state.aircraft,
              this.state.airports,
              this.state.timestamp,
              this.state.alerts,
              this.state.commLog
            );
          }
        }
        break;
      }

      case 'weather-cell': {
        const cellId = `WX-SCENARIO-${Date.now()}`;
        this.state.weather.cells.push({
          id: cellId,
          position: { lat: event.params.lat, lng: event.params.lng },
          radiusNm: event.params.radiusNm || 10,
          intensity: event.params.intensity || 'moderate',
          type: 'thunderstorm',
          topAltitudeFt: event.params.topAltitudeFt || 40000,
          baseAltitudeFt: event.params.baseAltitudeFt || 3000,
          movementHeading: event.params.movementHeading || 90,
          movementSpeedKts: event.params.movementSpeedKts || 20
        });
        
        this.state.alerts.push({
          id: `alert-wx-scenario-${cellId}`,
          type: 'weather',
          severity: event.params.intensity === 'severe' ? 'critical' : 'warning',
          message: `NEW WEATHER CELL: Storm cell detected in sector.`,
          timestamp: this.state.timestamp,
          relatedAircraftIds: [],
          acknowledged: false
        });
        
        this.state.commLog.push({
          timestamp: this.state.timestamp,
          from: 'WEATHER',
          to: 'ALL AIRCRAFT',
          message: `Attention all aircraft: new storm cell forming in sector.`,
          priority: 'caution'
        });
        break;
      }

      case 'wind-change': {
        const directionDeg = event.params.directionDeg ?? 270;
        const speedKts = event.params.speedKts ?? 15;
        const gustKts = event.params.gustKts ?? 0;
        
        const sfcLayer = this.state.weather.windLayers.find(l => l.altitudeMinFt === 0);
        if (sfcLayer) {
          sfcLayer.directionDeg = directionDeg;
          sfcLayer.speedKts = speedKts;
          sfcLayer.gustKts = gustKts;
        } else {
          this.state.weather.windLayers.push({
            altitudeMinFt: 0,
            altitudeMaxFt: 10000,
            directionDeg,
            speedKts,
            gustKts
          });
        }
        
        this.state.alerts.push({
          id: `alert-wind-scenario-${Date.now()}`,
          type: 'system',
          severity: 'advisory',
          message: `WIND SHIFT: Surface wind changed to ${directionDeg}° at ${speedKts} kts.`,
          timestamp: this.state.timestamp,
          relatedAircraftIds: [],
          acknowledged: false
        });
        
        this.state.commLog.push({
          timestamp: this.state.timestamp,
          from: 'ATIS',
          to: 'ALL AIRCRAFT',
          message: `Surface wind shift: wind now ${directionDeg} degrees at ${speedKts} knots.`,
          priority: 'routine'
        });
        break;
      }

      default:
        console.warn(`Unknown scenario event type: ${(event as any).type}`);
    }
  }
}
