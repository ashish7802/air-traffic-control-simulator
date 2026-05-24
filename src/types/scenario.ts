export type ScenarioDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'CHAOS';

export interface ScenarioObjective {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: 'pending' | 'completed' | 'failed';
  // Future hooks for scoring/pass-fail criteria
  readonly successCriteria?: Record<string, any>;
  readonly failureCriteria?: Record<string, any>;
  readonly scoreWeight?: number;
}

export interface ScenarioEvent {
  readonly timeSec: number; // Trigger time in seconds since scenario start
  readonly type: 'emergency' | 'runway-closure' | 'weather-cell' | 'wind-change' | 'spawn';
  readonly params: Record<string, any>;
}

export interface ScenarioDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly difficulty: ScenarioDifficulty;
  readonly objectives: ScenarioObjective[];
  readonly tags: readonly string[];
  readonly config: {
    readonly spawnIntervalSec: number;
    readonly maxAircraft: number;
    readonly emergencyMode: 'realistic' | 'training' | 'chaos';
    readonly simulationSeed: number;
    readonly emergencySeed: number;
    readonly weatherSeed: number;
    readonly snapshotFrequencyHz?: number; // Configurable frequency (default 1Hz)
  };
  readonly events: readonly ScenarioEvent[];
}
