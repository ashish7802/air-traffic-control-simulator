/**
 * Project Aegis ATC — Simulation Configuration
 *
 * Centralized configuration with validated defaults.
 * All simulation parameters flow from here.
 */

import type { SimulationConfig } from '../types/simulation.ts';
import {
  DEFAULT_TICK_RATE,
  DEFAULT_TRAIL_LENGTH,
  SEP_HORIZONTAL_ENROUTE_NM,
  SEP_VERTICAL_FT,
} from '../utils/constants.ts';

/** Default simulation configuration */
export const DEFAULT_CONFIG: Readonly<SimulationConfig> = {
  tickRateHz: DEFAULT_TICK_RATE,
  separationMinNm: SEP_HORIZONTAL_ENROUTE_NM,
  separationMinFt: SEP_VERTICAL_FT,
  trailLength: DEFAULT_TRAIL_LENGTH,
  conflictLookAheadSec: 120,
  maxAircraft: 30,
  spawnIntervalSec: 45,
  scenario: 'default',
  emergencyMode: 'realistic',
  emergencySeed: 99999,
  snapshotFrequencyHz: 1,
};

/**
 * Create a simulation config by merging partial overrides
 * with validated defaults.
 */
export function createConfig(
  overrides?: Partial<SimulationConfig>
): SimulationConfig {
  const config = { ...DEFAULT_CONFIG, ...overrides };

  // Validate bounds
  config.tickRateHz = clamp(config.tickRateHz, 1, 60);
  config.separationMinNm = clamp(config.separationMinNm, 1, 10);
  config.separationMinFt = clamp(config.separationMinFt, 500, 2000);
  config.trailLength = clamp(config.trailLength, 1, 20);
  config.conflictLookAheadSec = clamp(config.conflictLookAheadSec, 30, 600);
  config.maxAircraft = clamp(config.maxAircraft, 1, 100);
  config.spawnIntervalSec = clamp(config.spawnIntervalSec, 10, 300);
  if (config.snapshotFrequencyHz !== undefined) {
    config.snapshotFrequencyHz = clamp(config.snapshotFrequencyHz, 1, 10);
  }

  return config;
}

/** Clamp a value between min and max */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
