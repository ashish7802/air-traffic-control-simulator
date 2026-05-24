import type { WeatherState, WeatherCell } from '../types/weather.ts';
import { SeededRandom } from '../utils/random.ts';
import { projectPoint } from '../utils/geo.ts';

export class WeatherEngine {
  private rng: SeededRandom;

  constructor(seed: number) {
    this.rng = new SeededRandom(seed);
  }

  /**
   * Initializes a baseline weather state with a global wind layer
   * and a few moving storm cells.
   */
  generateInitialState(): WeatherState {
    const cells: WeatherCell[] = [];

    // Spawn 2 random thunderstorm cells in the sector
    for (let i = 0; i < 2; i++) {
      const lat = this.rng.float(39.5, 41.5);
      const lng = this.rng.float(-74.5, -72.0);
      
      cells.push({
        id: `WX-${i+1}`,
        position: { lat, lng },
        radiusNm: this.rng.float(10, 25), // 10 to 25 nm radius
        intensity: this.rng.pick(['moderate', 'severe', 'extreme']),
        type: 'thunderstorm',
        topAltitudeFt: this.rng.int(30, 45) * 1000,
        baseAltitudeFt: 3000,
        movementHeading: this.rng.float(70, 110), // Moving eastwards
        movementSpeedKts: this.rng.float(15, 30)
      });
    }

    return {
      windLayers: [
        {
          altitudeMinFt: 0,
          altitudeMaxFt: 10000,
          directionDeg: 270,
          speedKts: 15,
          gustKts: 22
        },
        {
          altitudeMinFt: 10000,
          altitudeMaxFt: 60000,
          directionDeg: 280,
          speedKts: 45,
          gustKts: 0
        }
      ],
      cells,
      visibility: 'VMC',
      ceilingFt: 5000,
      temperature: 15,
      altimeterSetting: 29.80
    };
  }

  /**
   * Advances the weather state by dtSec.
   * Moves storm cells along their heading at their specified speed.
   */
  updateWeather(state: WeatherState, dtSec: number): void {
    for (const cell of state.cells) {
      // speedKts / 3600 = nm/sec
      const distNm = (cell.movementSpeedKts / 3600) * dtSec;
      cell.position = projectPoint(cell.position, cell.movementHeading, distNm);
    }
  }
}
