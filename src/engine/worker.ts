/**
 * Project Aegis ATC — Simulation Worker Entry Point
 */
import type { WorkerCommand, WorkerEvent } from './worker-protocol.ts';
import type { SimulationConfig } from '../types/simulation.ts';
import type { ScenarioDefinition } from '../types/scenario.ts';
import { DEFAULT_CONFIG } from './simulation-config.ts';
import { SimulationEngine } from './simulation-engine.ts';
import { ReplayRecorder } from './replay-recorder.ts';

let engine: SimulationEngine | null = null;
let running = false;
let paused = true;
let speed: 0 | 1 | 2 | 4 | 8 = 1;
let tickInterval: ReturnType<typeof setInterval> | null = null;
let currentConfig: SimulationConfig = { ...DEFAULT_CONFIG };
let activeScenarioDef: ScenarioDefinition | null = null;
let replayRecorder: ReplayRecorder | null = null;

self.onmessage = (e: MessageEvent<WorkerCommand>) => {
  const cmd = e.data;
  switch (cmd.type) {
    case 'init':
      handleInit(cmd.config);
      break;
    case 'start':
      handleStart();
      break;
    case 'pause':
      handlePause();
      break;
    case 'reset':
      handleReset(cmd.config);
      break;
    case 'set-speed':
      speed = cmd.speed;
      if (running && !paused) {
        restartLoop();
      }
      break;
    case 'atc-command':
      if (engine) engine.handleATCCommand(cmd);
      break;
    case 'select-aircraft':
      if (engine) engine.selectAircraft(cmd.aircraftId);
      break;
    case 'trigger-emergency':
      if (engine) engine.triggerEmergency(cmd.emergencyType, cmd.aircraftId || null);
      break;
    case 'load-scenario':
      handleLoadScenario(cmd.scenario);
      break;
    case 'trigger-scenario-event':
      if (engine) engine.scenarioEngine.triggerEvent(cmd.event);
      break;
    case 'get-replay-timeline':
      if (replayRecorder) {
        emit({ type: 'replay-timeline', frames: replayRecorder.getChronologicalFrames() });
      }
      break;
    case 'export-full-state':
      if (engine) {
        emit({
          type: 'export-full-state-data',
          data: {
            schemaVersion: '1.0',
            scenarioDef: activeScenarioDef,
            config: currentConfig,
            simTimeMs: engine.state.timestamp,
            state: engine.exportState()
          }
        });
      }
      break;
    case 'load-full-state':
      handleLoadFullState(cmd.data);
      break;
  }
};

function handleInit(cfg: SimulationConfig): void {
  currentConfig = { ...cfg };
  engine = new SimulationEngine(currentConfig);
  activeScenarioDef = null;
  
  const freq = currentConfig.snapshotFrequencyHz || 1;
  replayRecorder = new ReplayRecorder(1800, freq);
  
  paused = true;
  running = true;
  emit({ type: 'ready', config: currentConfig });
}

function handleStart(): void {
  if (!running || !engine) return;
  paused = false;
  startLoop();
}

function handlePause(): void {
  paused = true;
  stopLoop();
}

function handleReset(cfg?: SimulationConfig): void {
  stopLoop();
  if (cfg) currentConfig = { ...cfg };
  engine = new SimulationEngine(currentConfig);
  activeScenarioDef = null;
  
  const freq = currentConfig.snapshotFrequencyHz || 1;
  replayRecorder = new ReplayRecorder(1800, freq);
  
  paused = true;
  running = true;
  emit({ type: 'ready', config: currentConfig });
}

function handleLoadScenario(scenario: ScenarioDefinition): void {
  stopLoop();
  activeScenarioDef = scenario;
  currentConfig = {
    ...DEFAULT_CONFIG,
    ...scenario.config,
    scenario: scenario.id
  };
  
  engine = new SimulationEngine(currentConfig);
  engine.scenarioEngine.setScenario(scenario);
  
  const freq = currentConfig.snapshotFrequencyHz || 1;
  replayRecorder = new ReplayRecorder(1800, freq);
  
  paused = true;
  running = true;
  emit({ type: 'ready', config: currentConfig });
}

function handleLoadFullState(data: any): void {
  stopLoop();
  activeScenarioDef = data.scenarioDef;
  currentConfig = data.config;
  
  engine = new SimulationEngine(currentConfig);
  if (activeScenarioDef) {
    engine.scenarioEngine.setScenario(activeScenarioDef);
  }
  engine.importState(data.state);
  
  const freq = currentConfig.snapshotFrequencyHz || 1;
  replayRecorder = new ReplayRecorder(1800, freq);
  
  paused = true;
  running = true;
  
  emit({ type: 'ready', config: currentConfig });
  emit(engine.generateSnapshot());
}

function startLoop(): void {
  stopLoop();
  if (speed === 0 || !engine) return;

  const intervalMs = 1000 / currentConfig.tickRateHz;

  tickInterval = setInterval(() => {
    if (paused || !engine) return;

    const dtMs = intervalMs * speed;
    engine.tick(dtMs);
    
    const snapshot = engine.generateSnapshot();
    
    // Record snapshot at config frequency
    const freq = currentConfig.snapshotFrequencyHz || 1;
    const ticksPerSnapshot = Math.max(1, Math.round(currentConfig.tickRateHz / freq));
    if (engine.state.tick % ticksPerSnapshot === 0) {
      if (replayRecorder) {
        replayRecorder.record(snapshot);
      }
    }

    emit(snapshot);
  }, intervalMs);
}

function stopLoop(): void {
  if (tickInterval !== null) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function restartLoop(): void {
  if (!paused) {
    stopLoop();
    startLoop();
  }
}

function emit(event: WorkerEvent): void {
  self.postMessage(event);
}
