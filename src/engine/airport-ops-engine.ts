import type { Airport, Runway } from '../types/airport.ts';

export class AirportOperationsEngine {
  /**
   * Evaluates wind and updates the active runways for all airports.
   */
  updateActiveRunways(airports: Airport[], windHeading: number = 0): void {
    for (const apt of airports) {
      for (const rw of apt.runways) {
        const h1 = rw.headings[0];
        const h2 = rw.headings[1];
        
        // Difference between wind and h1
        const d1 = Math.abs((windHeading - h1 + 180) % 360 - 180);
        const d2 = Math.abs((windHeading - h2 + 180) % 360 - 180);
        
        const currentActive = rw.activeDirection;
        const alternative = currentActive === h1 ? h2 : h1;
        
        const currentDiff = currentActive === h1 ? d1 : d2;
        const altDiff = currentActive === h1 ? d2 : d1;
        
        // Hysteresis: Only switch if the alternative is significantly better (e.g., 30 degrees more direct headwind)
        if (altDiff < currentDiff - 30) {
          rw.activeDirection = alternative;
        }
      }
    }
  }

  /**
   * Gets the best runway for departure based on wind.
   */
  getBestDepartureRunway(airport: Airport): Runway | null {
    if (airport.runways.length === 0) return null;
    const openRunways = airport.runways.filter(r => !r.isClosed);
    if (openRunways.length === 0) return null;
    return openRunways[0]!;
  }

  /**
   * Gets the best runway for arrival.
   */
  getBestArrivalRunway(airport: Airport): Runway | null {
    if (airport.runways.length === 0) return null;
    const openRunways = airport.runways.filter(r => !r.isClosed);
    if (openRunways.length === 0) return null;
    return openRunways[0]!;
  }

  /**
   * Checks if a specific runway is currently occupied by any aircraft
   */
  isRunwayClear(runway: Runway): boolean {
    return !runway.occupied && !runway.isClosed;
  }

  /**
   * Marks a runway as occupied by an aircraft
   */
  occupyRunway(runway: Runway, aircraftId: string): void {
    runway.occupied = true;
    runway.occupiedBy = aircraftId;
  }

  /**
   * Clears a runway
   */
  clearRunway(runway: Runway): void {
    runway.occupied = false;
    runway.occupiedBy = null;
  }
}
