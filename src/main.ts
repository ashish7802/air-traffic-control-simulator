/**
 * Project Aegis ATC — Application Entry Point
 *
 * Bootstraps the application:
 * 1. Imports design system CSS
 * 2. Initializes the radar renderer
 * 3. Creates the worker bridge
 * 4. Wires up simulation controls
 * 5. Starts the render loop
 */

// Design system
import './styles/index.css';
import './styles/radar.css';
import './styles/panels.css';
import './styles/alerts.css';
import './styles/scenario.css';

// Core modules
import { RadarRenderer } from './renderer/radar-renderer.ts';
import { WorkerBridge } from './engine/worker-bridge.ts';
import { createConfig } from './engine/simulation-config.ts';
import { formatSimTime } from './utils/format.ts';
import { SCENARIOS } from './data/scenarios.ts';

import type { StateUpdateEvent, SerializedAircraftState, SerializedCommEntry, SerializedAlert, SerializedWeather } from './engine/worker-protocol.ts';
import type { SimulationSpeed } from './types/simulation.ts';
import type { ScenarioDefinition, ScenarioDifficulty } from './types/scenario.ts';
import type { IncidentEntry } from './engine/incident-tracker.ts';

// ============================================================
//  Application State
// ============================================================

const state = {
  speed: 1 as SimulationSpeed,
  paused: true,
  simTime: 0,
  tickCount: 0,
  aircraftCount: 0,
  conflictCount: 0,
  selectedAircraftId: null as string | null,
  aircraft: [] as SerializedAircraftState[],
  commLog: [] as SerializedCommEntry[],
  alerts: [] as SerializedAlert[],
  weather: null as SerializedWeather | null,
  incidents: [] as IncidentEntry[],
  
  // Replay state
  isReplayMode: false,
  replayFrames: [] as StateUpdateEvent[],
  replayIndex: 0,
  replayPaused: true,
  replayPlaybackInterval: null as ReturnType<typeof setInterval> | null,
  replaySpeed: 1,
  activeScenarioDef: null as ScenarioDefinition | null
};

let activeBridge: WorkerBridge | null = null;
let radarInstance: RadarRenderer | null = null;
let activeFilter: 'ALL' | ScenarioDifficulty = 'ALL';

// ============================================================
//  Initialization
// ============================================================

function init(): void {
  console.log(
    '%c⬡ PROJECT AEGIS ATC %cv1.0.0',
    'color: #00ff88; font-weight: bold; font-size: 14px; font-family: monospace;',
    'color: #8899aa; font-size: 11px; font-family: monospace;'
  );

  // Initialize radar renderer
  radarInstance = new RadarRenderer('radar-canvas', 'radar-container');
  radarInstance.start();

  // Initialize worker bridge
  const bridge = new WorkerBridge();
  activeBridge = bridge;
  const config = createConfig();

  // Wire up worker events
  bridge.on('ready', () => {
    console.log('[Aegis] Simulation worker ready');
    updateStatusIndicator('active');
  });

  bridge.on('state-update', (event: StateUpdateEvent) => {
    handleStateUpdate(event);
    if (!state.isReplayMode && radarInstance) {
      radarInstance.updateState(event.aircraft, event.trails, event.conflicts, event.weather);
    }
  });

  bridge.on('replay-timeline', (event) => {
    state.replayFrames = event.frames;
    state.replayIndex = 0;
    
    if (state.replayFrames.length > 0) {
      if ((state as any).targetJumpTimeMs !== undefined && (state as any).targetJumpTimeMs !== null) {
        const jumpTime = (state as any).targetJumpTimeMs;
        (state as any).targetJumpTimeMs = null;
        jumpToReplayTime(jumpTime);
      } else {
        setReplayIndex(0);
      }
    } else {
      renderReplayBar();
    }
  });

  // Handle radar clicks for selection
  const canvas = document.getElementById('radar-canvas');
  if (canvas) {
    canvas.addEventListener('click', (e) => {
      if (state.isReplayMode) return; // Disable interactive selections in replay
      if (!radarInstance) return;
      const clickedId = radarInstance.getAircraftAtPixel(e.clientX, e.clientY);
      if (clickedId !== state.selectedAircraftId) {
        state.selectedAircraftId = clickedId;
        bridge.send({ type: 'select-aircraft', aircraftId: clickedId });
        renderRightPanel(bridge);
      }
    });
  }

  bridge.on('error', (event) => {
    console.error('[Aegis] Simulation error:', event.message);
    updateStatusIndicator('danger');
  });

  // Initialize simulation
  bridge.send({ type: 'init', config });

  // Wire up UI controls
  setupSimControls(bridge);
  setupTabBar();
  setupScenarioControls(bridge);

  // Update clock display
  startClockUpdate();

  // Show training missions launcher modal on startup
  setTimeout(() => {
    openScenarioLauncher();
  }, 100);

  console.log('[Aegis] Application initialized');
}

// ============================================================
//  State Update Handler
// ============================================================

function handleStateUpdate(event: StateUpdateEvent): void {
  if (state.isReplayMode) return;
  updateUI(event);
}

// ============================================================
//  UI Updates
// ============================================================

function updateClock(timeMs: number): void {
  const clockEl = document.getElementById('sim-clock');
  if (clockEl) {
    clockEl.textContent = formatSimTime(timeMs);
  }
}

function updateCounters(aircraft: number, conflicts: number): void {
  const acEl = document.getElementById('aircraft-count');
  const sepEl = document.getElementById('conflict-count');
  if (acEl) acEl.textContent = `AC: ${aircraft}`;
  if (sepEl) {
    sepEl.textContent = `SEP: ${conflicts}`;
    sepEl.style.color = conflicts > 0 ? 'var(--color-danger)' : '';
  }
}

function updateSpeedDisplay(): void {
  const speedEl = document.getElementById('sim-speed');
  if (speedEl) {
    speedEl.textContent = state.paused ? '⏸' : `${state.speed}×`;
  }
}

function updateStatusIndicator(status: 'active' | 'warning' | 'danger'): void {
  const dot = document.getElementById('status-indicator');
  if (!dot) return;
  dot.className = `status-dot status-dot--${status}`;
}

function startClockUpdate(): void {
  // The clock updates from simulation state, but we also
  // want a steady visual update when paused
  setInterval(() => {
    if (state.paused) {
      updateClock(state.simTime);
    }
  }, 1000);
}

// ============================================================
//  Simulation Controls
// ============================================================

const SPEED_LEVELS: SimulationSpeed[] = [1, 2, 4, 8];

function setupSimControls(bridge: WorkerBridge): void {
  const btnPause = document.getElementById('btn-pause');
  const btnSpeedUp = document.getElementById('btn-speed-up');
  const btnSpeedDown = document.getElementById('btn-speed-down');

  btnPause?.addEventListener('click', () => {
    if (state.paused) {
      bridge.send({ type: 'start' });
      state.paused = false;
      btnPause.textContent = '❚❚';
      updateStatusIndicator('active');
    } else {
      bridge.send({ type: 'pause' });
      state.paused = true;
      btnPause.textContent = '▶';
      updateStatusIndicator('warning');
    }
    updateSpeedDisplay();
  });

  btnSpeedUp?.addEventListener('click', () => {
    const currentIdx = SPEED_LEVELS.indexOf(state.speed);
    if (currentIdx < SPEED_LEVELS.length - 1) {
      const nextSpeed = SPEED_LEVELS[currentIdx + 1];
      if (nextSpeed !== undefined) {
        state.speed = nextSpeed;
        bridge.send({ type: 'set-speed', speed: state.speed });
        updateSpeedDisplay();
      }
    }
  });

  btnSpeedDown?.addEventListener('click', () => {
    const currentIdx = SPEED_LEVELS.indexOf(state.speed);
    if (currentIdx > 0) {
      const prevSpeed = SPEED_LEVELS[currentIdx - 1];
      if (prevSpeed !== undefined) {
        state.speed = prevSpeed;
        bridge.send({ type: 'set-speed', speed: state.speed });
        updateSpeedDisplay();
      }
    }
  });
}

// ============================================================
//  Tab Bar
// ============================================================

function setupTabBar(): void {
  const tabBar = document.getElementById('tab-bar');
  if (!tabBar) return;

  tabBar.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (!target.classList.contains('tab')) return;

    // Update active tab
    tabBar.querySelectorAll('.tab').forEach(tab => {
      tab.classList.remove('tab--active');
    });
    target.classList.add('tab--active');

    // Phase 2+: Switch bottom panel content based on data-tab
    renderBottomPanel();
  });
}

// ============================================================
//  Bootstrap
// ============================================================

document.addEventListener('DOMContentLoaded', init);

// ============================================================
//  UI Rendering (Phase 3)
// ============================================================

function renderRightPanel(bridge: WorkerBridge): void {
  const container = document.getElementById('control-panel-body');
  if (!container) return;

  const ac = state.aircraft.find(a => a.id === state.selectedAircraftId);
  
  if (!ac) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">◎</div>
        <div>No aircraft selected</div>
        <div>Click on radar to select</div>
      </div>
    `;
    return;
  }

  // Convert numbers to readable strings
  const altStr = (ac.altitude / 100).toFixed(0).padStart(3, '0');
  const hdgStr = Math.round(ac.heading).toString().padStart(3, '0');
  const spdStr = Math.round(ac.speed).toString();

  const isEmergency = ac.emergency !== 'none';

  container.innerHTML = `
    ${isEmergency ? `
      <div style="background-color: #ff3333; color: white; padding: 8px; text-align: center; font-weight: bold; margin-bottom: 12px; border-radius: 4px; animation: pulse 2s infinite;">
        EMERGENCY: ${ac.emergency.toUpperCase()}
      </div>
    ` : ''}
    <div class="ac-info">
      <div class="ac-info__row">
        <span class="ac-info__label">CALLSIGN</span>
        <span class="ac-info__value data-value">${ac.callsign}</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">TYPE</span>
        <span class="ac-info__value">${ac.aircraftType}</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">ROUTE</span>
        <span class="ac-info__value">${ac.departure} → ${ac.arrival}</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">ALTITUDE</span>
        <span class="ac-info__value">FL${altStr} ${ac.assignedAltitude !== ac.altitude && ac.assignedAltitude !== null ? `(Target: FL${(ac.assignedAltitude/100).toFixed(0)})` : ''}</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">SPEED</span>
        <span class="ac-info__value">${spdStr} kts</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">HEADING</span>
        <span class="ac-info__value">${hdgStr}°</span>
      </div>
      <div class="ac-info__row">
        <span class="ac-info__label">FUEL / URGENCY</span>
        <span class="ac-info__value ${ac.fuelUrgency !== 'normal' ? 'data-value' : ''}" style="${ac.fuelUrgency !== 'normal' ? 'color:#ffaa00;' : ''}">${Math.round(ac.fuelKg)} kg / ${ac.fuelUrgency.toUpperCase()}</span>
      </div>
    </div>
    
    <hr class="panel__divider" />
    
    <div class="atc-commands" ${state.isReplayMode ? 'style="opacity: 0.5; pointer-events: none;"' : ''}>
      ${state.isReplayMode ? `
        <div style="background-color: var(--color-warning); color: #0b0f19; padding: 6px; text-align: center; font-weight: bold; font-size: 10px; border-radius: 4px; margin-bottom: 12px; font-family: var(--font-data);">
          REPLAY MODE — COMMANDS LOCKED
        </div>
      ` : ''}
      <h3 class="panel__subtitle">COMMANDS</h3>
      
      <div class="command-group">
        <label>HEADING</label>
        <div class="command-input-row">
          <input type="number" id="cmd-hdg-val" value="${hdgStr}" min="1" max="360" class="input-dark" />
          <button id="cmd-hdg-btn" class="btn btn--secondary">ISSUE</button>
        </div>
      </div>

      <div class="command-group">
        <label>ALTITUDE (FT)</label>
        <div class="command-input-row">
          <input type="number" id="cmd-alt-val" value="${ac.assignedAltitude || Math.round(ac.altitude)}" step="1000" class="input-dark" />
          <button id="cmd-alt-btn" class="btn btn--secondary">ISSUE</button>
        </div>
      </div>

      <div class="command-group">
        <label>SPEED (KTS)</label>
        <div class="command-input-row">
          <input type="number" id="cmd-spd-val" value="${spdStr}" step="10" class="input-dark" />
          <button id="cmd-spd-btn" class="btn btn--secondary">ISSUE</button>
        </div>
      </div>
      
      <button id="cmd-resume-nav" class="btn btn--block ${ac.assignedHeading === null ? 'btn--disabled' : ''}">RESUME LNAV</button>
      
      ${ac.phase === 'taxi-out' || ac.phase === 'lineup' ? `
        <hr class="panel__divider" style="margin: 16px 0;" />
        <h3 class="panel__subtitle">RUNWAY OPS</h3>
        <div style="display: flex; gap: 8px;">
          <button id="cmd-luaw-btn" class="btn btn--block ${ac.phase === 'lineup' ? 'btn--disabled' : ''}">LINE UP</button>
          <button id="cmd-to-btn" class="btn btn--block btn--primary ${ac.clearedForTakeoff ? 'btn--disabled' : ''}">TAKEOFF</button>
        </div>
      ` : ''}
      
      ${ac.phase === 'approach' || ac.phase === 'final' || ac.phase === 'cruise' ? `
        <hr class="panel__divider" style="margin: 16px 0;" />
        <h3 class="panel__subtitle">RUNWAY OPS</h3>
        <div style="display: flex; gap: 8px;">
          <button id="cmd-land-btn" class="btn btn--block btn--primary ${ac.clearedForLanding ? 'btn--disabled' : ''}">CLEAR TO LAND</button>
          <button id="cmd-ga-btn" class="btn btn--block btn--danger">GO AROUND</button>
        </div>
      ` : ''}
      
      <hr class="panel__divider" style="margin: 16px 0;" />
      <h3 class="panel__subtitle" style="color: #ffaa00;">PRIORITY / EMERGENCY</h3>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <button id="cmd-expedite-btn" class="btn btn--block" style="border-color: #ffaa00; color: #ffaa00; flex: 1;">EXPEDITE</button>
        <button id="cmd-emg-land-btn" class="btn btn--block" style="border-color: #ff3333; color: #ff3333; flex: 1;">EMERGENCY LAND</button>
      </div>
    </div>
  `;

  // Wire up command buttons
  document.getElementById('cmd-hdg-btn')?.addEventListener('click', () => {
    const val = parseInt((document.getElementById('cmd-hdg-val') as HTMLInputElement).value, 10);
    if (!isNaN(val)) bridge.send({ type: 'atc-command', command: { type: 'heading', aircraftId: ac.id, heading: val, timestamp: state.simTime } });
  });

  document.getElementById('cmd-alt-btn')?.addEventListener('click', () => {
    const val = parseInt((document.getElementById('cmd-alt-val') as HTMLInputElement).value, 10);
    if (!isNaN(val)) bridge.send({ type: 'atc-command', command: { type: 'altitude', aircraftId: ac.id, altitude: val, timestamp: state.simTime } });
  });

  document.getElementById('cmd-spd-btn')?.addEventListener('click', () => {
    const val = parseInt((document.getElementById('cmd-spd-val') as HTMLInputElement).value, 10);
    if (!isNaN(val)) bridge.send({ type: 'atc-command', command: { type: 'speed', aircraftId: ac.id, speed: val, timestamp: state.simTime } });
  });
  
  document.getElementById('cmd-resume-nav')?.addEventListener('click', () => {
    const nextWp = ac.arrival; 
    bridge.send({ type: 'atc-command', command: { type: 'direct-to', aircraftId: ac.id, waypointName: nextWp, timestamp: state.simTime } });
  });

  document.getElementById('cmd-luaw-btn')?.addEventListener('click', () => {
    // Hardcoding runway 04L/22R for the prototype
    bridge.send({ type: 'atc-command', command: { type: 'line-up-and-wait', aircraftId: ac.id, runwayId: '04L/22R', timestamp: state.simTime } });
  });

  document.getElementById('cmd-to-btn')?.addEventListener('click', () => {
    bridge.send({ type: 'atc-command', command: { type: 'takeoff-clearance', aircraftId: ac.id, runwayId: '04L/22R', timestamp: state.simTime } });
  });

  document.getElementById('cmd-land-btn')?.addEventListener('click', () => {
    bridge.send({ type: 'atc-command', command: { type: 'landing-clearance', aircraftId: ac.id, runwayId: '04L/22R', timestamp: state.simTime } });
  });

  document.getElementById('cmd-ga-btn')?.addEventListener('click', () => {
    bridge.send({ type: 'atc-command', command: { type: 'go-around', aircraftId: ac.id, timestamp: state.simTime } });
  });

  document.getElementById('cmd-expedite-btn')?.addEventListener('click', () => {
    bridge.send({ type: 'atc-command', command: { type: 'expedite', aircraftId: ac.id, timestamp: state.simTime } });
  });

  document.getElementById('cmd-emg-land-btn')?.addEventListener('click', () => {
    bridge.send({ type: 'atc-command', command: { type: 'emergency-land', aircraftId: ac.id, timestamp: state.simTime } });
  });
}

function renderFlightStrips(bridge: WorkerBridge): void {
  const container = document.getElementById('flight-strip-list');
  const countEl = document.getElementById('strip-count');
  if (!container || !countEl) return;

  const airborne = state.aircraft.filter(a => !a.onGround).sort((a, b) => a.callsign.localeCompare(b.callsign));
  countEl.textContent = airborne.length.toString();

  if (airborne.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon">✈</div>
        <div>No active flights</div>
        <div>Start simulation to begin</div>
      </div>
    `;
    return;
  }

  container.innerHTML = airborne.map(ac => {
    const isEmg = ac.emergency !== 'none';
    return `
    <div class="flight-strip ${ac.isSelected ? 'flight-strip--selected' : ''} ${isEmg ? 'flight-strip--emergency' : ''}" data-id="${ac.id}">
      <div class="flight-strip__header">
        <span class="flight-strip__callsign">${ac.callsign}</span>
        ${isEmg ? `<span style="color:#ff3333; font-weight:bold; font-size:10px;">${ac.emergency.toUpperCase()}</span>` : `<span class="flight-strip__type">${ac.aircraftType}</span>`}
      </div>
      <div class="flight-strip__data">
        <span>FL${(ac.altitude / 100).toFixed(0).padStart(3, '0')}</span>
        <span>${Math.round(ac.speed)}kts</span>
        <span>→ ${ac.arrival}</span>
      </div>
    </div>
  `;
  }).join('');

  // Add click listeners
  container.querySelectorAll('.flight-strip').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-id');
      if (id && id !== state.selectedAircraftId) {
        state.selectedAircraftId = id;
        bridge.send({ type: 'select-aircraft', aircraftId: id });
        renderRightPanel(bridge);
        renderFlightStrips(bridge); // Re-render to update selected class
      }
    });
  });
}

function renderBottomPanel(): void {
  const activeTab = document.querySelector('#tab-bar .tab--active')?.getAttribute('data-tab');
  if (activeTab === 'Comms') {
    renderCommLog();
  } else if (activeTab === 'Alerts') {
    renderAlertsLog();
  } else if (activeTab === 'Weather') {
    renderWeatherPanel();
  } else if (activeTab === 'Incidents') {
    renderIncidentsTimeline();
  } else if (activeTab === 'Dev') {
    renderDevPanel();
  } else {
    // Placeholder for Stats
    const container = document.getElementById('bottom-panel-body');
    if (container) {
      container.innerHTML = `<div class="empty-state"><div>${activeTab} not implemented yet</div></div>`;
    }
  }
}

function renderWeatherPanel(): void {
  const container = document.getElementById('bottom-panel-body');
  if (!container) return;

  if (!state.weather) {
    container.innerHTML = `<div class="empty-state"><div>No weather data available</div></div>`;
    return;
  }

  const wx = state.weather;
  const cellsHtml = wx.cells.length === 0 
    ? `<div class="empty-state" style="padding:10px 0;">Clear skies</div>`
    : wx.cells.map((c: any) => `
      <div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--color-border);">
        <span>Cell at (${c.position.lat.toFixed(2)}, ${c.position.lng.toFixed(2)})</span>
        <span style="color:var(--color-${c.intensity === 'extreme' ? 'danger' : c.intensity === 'severe' ? 'warning' : 'primary'}); text-transform:uppercase;">${c.intensity}</span>
      </div>
    `).join('');

  container.innerHTML = `
    <div style="padding: 10px;">
      <h3 style="color:var(--color-primary); font-family:var(--font-data); font-size:var(--text-sm); margin-bottom:8px;">Active Weather Cells</h3>
      ${cellsHtml}
    </div>
  `;
}

function renderCommLog(): void {
  const container = document.getElementById('bottom-panel-body');
  if (!container) return;

  if (state.commLog.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div>No communications yet</div>
      </div>
    `;
    return;
  }

  // Render last 10 messages, newest at bottom
  const visibleLogs = state.commLog.slice(-15);

  container.innerHTML = visibleLogs.map(log => `
    <div class="comm-entry comm-entry--${log.priority}">
      <span class="comm-entry__time">${formatSimTime(log.timestamp)}</span>
      <span class="comm-entry__from">${log.from}</span>
      <span class="comm-entry__arrow">▶</span>
      <span class="comm-entry__to">${log.to}</span>
      <span class="comm-entry__message">${log.message}</span>
    </div>
  `).join('');
  
  // Auto-scroll to bottom
  container.scrollTop = container.scrollHeight;
}

function renderAlertsLog(): void {
  const container = document.getElementById('bottom-panel-body');
  if (!container) return;

  if (state.alerts.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon" style="color: var(--color-success)">✓</div>
        <div>No active alerts</div>
        <div>All operations normal</div>
      </div>
    `;
    return;
  }

  // Sort by severity (critical > warning > caution > advisory) then timestamp
  const severityOrder: Record<string, number> = { 'critical': 3, 'warning': 2, 'caution': 1, 'advisory': 0 };
  const sortedAlerts = [...state.alerts].sort((a, b) => {
    const aSev = severityOrder[a.severity] || 0;
    const bSev = severityOrder[b.severity] || 0;
    if (aSev !== bSev) return bSev - aSev; // Descending severity
    return b.timestamp - a.timestamp; // Newest first
  });

  container.innerHTML = sortedAlerts.map(alert => `
    <div class="comm-entry comm-entry--${alert.severity === 'critical' ? 'emergency' : alert.severity === 'warning' ? 'caution' : 'routine'}">
      <span class="comm-entry__time">${formatSimTime(alert.timestamp)}</span>
      <span class="comm-entry__from">${alert.severity.toUpperCase()}</span>
      <span class="comm-entry__message">${alert.message}</span>
    </div>
  `).join('');
}

function renderDevPanel(): void {
  const container = document.getElementById('bottom-panel-body');
  if (!container) return;

  const acOptions = state.aircraft.filter(a => !a.onGround).map(a =>
    `<option value="${a.id}">${a.callsign}</option>`
  ).join('');

  container.innerHTML = `
    <div style="padding: 10px; display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end;">
      <div style="flex: 1; min-width: 140px;">
        <label style="font-size: 10px; color: var(--color-text-muted); display: block; margin-bottom: 4px;">TARGET AIRCRAFT</label>
        <select id="dev-ac-select" class="input-dark" style="width: 100%; padding: 4px;">
          <option value="">Random</option>
          ${acOptions}
        </select>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 6px;">
        <button class="btn btn--secondary" style="font-size: 10px;" data-emg="engine-failure">🔧 ENGINE</button>
        <button class="btn btn--secondary" style="font-size: 10px;" data-emg="low-fuel">⛽ FUEL</button>
        <button class="btn btn--secondary" style="font-size: 10px;" data-emg="medical">🏥 MEDICAL</button>
        <button class="btn btn--secondary" style="font-size: 10px;" data-emg="radio-failure">📡 RADIO</button>
        <button class="btn btn--secondary" style="font-size: 10px;" data-emg="pressurization">💨 PRESS</button>
        <button class="btn btn--secondary" style="font-size: 10px; border-color: #ff3333; color: #ff3333;" data-emg="blocked-runway">🚧 BLOCK RW</button>
        <button class="btn btn--secondary" style="font-size: 10px; border-color: #ff3333; color: #ff3333;" data-emg="runway-incursion">⚠ RW INCUR</button>
      </div>
    </div>
  `;

  // Wire up injection buttons
  container.querySelectorAll('[data-emg]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!activeBridge) return;
      const emgType = btn.getAttribute('data-emg') || '';
      const acSelect = document.getElementById('dev-ac-select') as HTMLSelectElement;
      const targetId = acSelect?.value || undefined;
      activeBridge.send({ type: 'trigger-emergency', emergencyType: emgType, aircraftId: targetId });
    });
  });
}

function updateUI(snapshot: StateUpdateEvent): void {
  state.simTime = snapshot.timestamp;
  state.tickCount = snapshot.tick;
  state.aircraftCount = snapshot.stats.totalAircraft;
  state.conflictCount = snapshot.stats.conflicts;
  state.aircraft = snapshot.aircraft;
  state.commLog = snapshot.commLog;
  state.alerts = snapshot.alerts;
  state.weather = snapshot.weather;
  state.incidents = snapshot.incidents || [];

  updateClock(snapshot.timestamp);
  updateCounters(snapshot.stats.totalAircraft, snapshot.stats.conflicts);
  
  if (activeBridge) {
    renderFlightStrips(activeBridge);
    renderRightPanel(activeBridge);
  }
  renderBottomPanel();
  renderMissionObjectives();

  if (radarInstance) {
    radarInstance.updateState(snapshot.aircraft as any, snapshot.trails as any, snapshot.conflicts as any, snapshot.weather as any);
  }
}

function renderIncidentsTimeline(): void {
  const container = document.getElementById('bottom-panel-body');
  if (!container) return;

  if (state.incidents.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__icon" style="color: var(--color-success)">✓</div>
        <div>No operational incidents recorded</div>
        <div>Airspace is currently completely clean</div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div style="padding: 10px 10px 0 10px; display: flex; justify-content: space-between; align-items: center;">
      <h3 style="color:var(--color-primary); font-family:var(--font-data); font-size:var(--text-sm); margin-bottom:8px; margin-top: 0;">Operational Audits</h3>
      <button class="btn btn--secondary btn--small" id="btn-replay-mode" style="padding: 2px 8px; font-size: 10px; display: ${state.isReplayMode ? 'none' : 'block'}; border-color: var(--color-primary); color: var(--color-primary);">🎛 Enter Replay Mode</button>
    </div>
    <div id="incidents-list" style="overflow-y: auto; max-height: calc(100% - 35px);">
      ${state.incidents.map(inc => {
        let typeClass = 'incident-entry__type--weather';
        if (inc.type === 'emergency') typeClass = 'incident-entry__type--emergency';
        else if (inc.type === 'conflict') typeClass = 'incident-entry__type--conflict';
        else if (inc.type === 'runway') typeClass = 'incident-entry__type--runway';
        else if (inc.type === 'ATC command') typeClass = 'incident-entry__type--atc-command';
        else if (inc.type === 'system event') typeClass = 'incident-entry__type--system-event';
        
        return `
          <div class="incident-entry" data-time="${inc.timestamp}">
            <span class="incident-entry__type ${typeClass}">${inc.type}</span>
            <span class="incident-entry__time">${formatSimTime(inc.timestamp)}</span>
            <span class="incident-entry__desc">${inc.description}</span>
            <span class="incident-entry__jump">Jump to Frame</span>
          </div>
        `;
      }).join('')}
    </div>
  `;

  // Wire up jump buttons
  container.querySelectorAll('.incident-entry').forEach(el => {
    el.addEventListener('click', () => {
      const timeMs = parseInt(el.getAttribute('data-time') || '0', 10);
      if (!state.isReplayMode) {
        if (activeBridge) {
          enterReplayMode(activeBridge);
          (state as any).targetJumpTimeMs = timeMs;
        }
      } else {
        jumpToReplayTime(timeMs);
      }
    });
  });

  const btnReplay = document.getElementById('btn-replay-mode');
  btnReplay?.addEventListener('click', () => {
    if (activeBridge) {
      enterReplayMode(activeBridge);
    }
  });
}

function enterReplayMode(bridge: WorkerBridge): void {
  if (state.isReplayMode) return;
  
  // Pause simulation
  bridge.send({ type: 'pause' });
  state.paused = true;
  updateStatusIndicator('warning');
  updateSpeedDisplay();
  
  const simControls = document.getElementById('sim-controls');
  if (simControls) {
    simControls.style.opacity = '0.3';
    simControls.style.pointerEvents = 'none';
  }

  // Show banner & controls
  const banner = document.getElementById('replay-banner');
  if (banner) banner.style.display = 'flex';
  const bar = document.getElementById('replay-bar');
  if (bar) bar.style.display = 'flex';

  state.isReplayMode = true;
  state.replayPaused = true;
  
  bridge.send({ type: 'get-replay-timeline' });
}

function exitReplayMode(): void {
  if (!state.isReplayMode) return;
  
  pauseReplayPlayback();
  
  const banner = document.getElementById('replay-banner');
  if (banner) banner.style.display = 'none';
  const bar = document.getElementById('replay-bar');
  if (bar) bar.style.display = 'none';
  
  const simControls = document.getElementById('sim-controls');
  if (simControls) {
    simControls.style.opacity = '1';
    simControls.style.pointerEvents = 'auto';
  }

  state.isReplayMode = false;
  
  if (activeBridge) {
    activeBridge.send({ type: 'pause' });
  }
  
  const btnPause = document.getElementById('btn-pause');
  if (btnPause) btnPause.textContent = '▶';
  
  renderBottomPanel();
}

function startReplayPlayback(): void {
  if (!state.isReplayMode || state.replayFrames.length === 0) return;
  state.replayPaused = false;
  renderReplayBar();
  
  const intervalMs = 1000 / state.replaySpeed;

  state.replayPlaybackInterval = setInterval(() => {
    if (state.replayIndex < state.replayFrames.length - 1) {
      setReplayIndex(state.replayIndex + 1);
    } else {
      pauseReplayPlayback();
    }
  }, intervalMs);
}

function pauseReplayPlayback(): void {
  state.replayPaused = true;
  if (state.replayPlaybackInterval) {
    clearInterval(state.replayPlaybackInterval);
    state.replayPlaybackInterval = null;
  }
  renderReplayBar();
}

function setReplayIndex(idx: number): void {
  if (idx < 0 || idx >= state.replayFrames.length) return;
  state.replayIndex = idx;
  const snapshot = state.replayFrames[idx]!;
  
  updateUI(snapshot);
  renderReplayBar();
}

function jumpToReplayTime(simTimeMs: number): void {
  if (!state.isReplayMode || state.replayFrames.length === 0) return;
  let bestIdx = 0;
  let minDiff = Math.abs(state.replayFrames[0]!.timestamp - simTimeMs);
  
  state.replayFrames.forEach((frame, index) => {
    const diff = Math.abs(frame.timestamp - simTimeMs);
    if (diff < minDiff) {
      minDiff = diff;
      bestIdx = index;
    }
  });
  setReplayIndex(bestIdx);
}

function renderReplayBar(): void {
  const replayBarEl = document.getElementById('replay-bar');
  if (!replayBarEl) return;

  const currentFrame = state.replayFrames[state.replayIndex];
  const totalFrames = state.replayFrames.length;
  const simTimeStr = currentFrame ? formatSimTime(currentFrame.timestamp) : '00:00:00';
  const durationStr = totalFrames > 0 ? formatSimTime(state.replayFrames[totalFrames - 1]!.timestamp) : '00:00:00';

  let markersStyleHtml = '';
  if (totalFrames > 1 && state.incidents.length > 0) {
    const t0 = state.replayFrames[0]!.timestamp;
    const tN = state.replayFrames[totalFrames - 1]!.timestamp;
    const range = tN - t0 || 1;
    markersStyleHtml = state.incidents.map(inc => {
      const pct = Math.max(0, Math.min(100, ((inc.timestamp - t0) / range) * 100));
      let colorClass = 'replay-marker--weather';
      if (inc.type === 'emergency') colorClass = 'replay-marker--emergency';
      else if (inc.type === 'conflict') colorClass = 'replay-marker--conflict';
      else if (inc.type === 'runway') colorClass = 'replay-marker--runway';
      return `<div class="replay-marker ${colorClass}" style="left: ${pct}%;" data-time="${inc.timestamp}" title="Jump to ${inc.type}: ${inc.description}"></div>`;
    }).join('');
  }

  replayBarEl.innerHTML = `
    <div class="replay-markers-bar">
      ${markersStyleHtml}
    </div>
    <div class="replay-controls-row">
      <button class="btn btn--primary btn--small" id="replay-play-btn" style="padding: 4px 10px; font-size: 11px;">
        ${state.replayPaused ? '▶ Play' : '❚❚ Pause'}
      </button>
      <div class="replay-slider-container">
        <input type="range" class="replay-slider" id="replay-range" min="0" max="${Math.max(0, totalFrames - 1)}" value="${state.replayIndex}" />
        <span class="replay-time">${simTimeStr} / ${durationStr}</span>
      </div>
      <div class="replay-btn-group">
        <button class="btn btn--secondary btn--small" id="replay-prev-btn" style="padding: 4px 8px; font-size: 11px;">◀ Prev</button>
        <button class="btn btn--secondary btn--small" id="replay-next-btn" style="padding: 4px 8px; font-size: 11px;">Next ▶</button>
        <select id="replay-speed-select" class="input-dark" style="padding: 2px 6px; font-size: 11px; height: 24px; background: #1f2937; border: 1px solid #374151; color: #fff;">
          <option value="1" ${state.replaySpeed === 1 ? 'selected' : ''}>1x</option>
          <option value="2" ${state.replaySpeed === 2 ? 'selected' : ''}>2x</option>
          <option value="4" ${state.replaySpeed === 4 ? 'selected' : ''}>4x</option>
          <option value="8" ${state.replaySpeed === 8 ? 'selected' : ''}>8x</option>
        </select>
        <button class="btn btn--secondary btn--small" id="replay-exit-btn" style="padding: 4px 8px; font-size: 11px; border-color: var(--color-danger); color: var(--color-danger);">Exit Replay</button>
      </div>
    </div>
  `;

  // Wire up controls
  document.getElementById('replay-play-btn')?.addEventListener('click', () => {
    if (state.replayPaused) startReplayPlayback();
    else pauseReplayPlayback();
  });

  const rangeSlider = document.getElementById('replay-range') as HTMLInputElement;
  rangeSlider?.addEventListener('input', () => {
    setReplayIndex(parseInt(rangeSlider.value, 10));
  });

  document.getElementById('replay-prev-btn')?.addEventListener('click', () => {
    setReplayIndex(Math.max(0, state.replayIndex - 1));
  });

  document.getElementById('replay-next-btn')?.addEventListener('click', () => {
    setReplayIndex(Math.min(state.replayFrames.length - 1, state.replayIndex + 1));
  });

  const speedSelect = document.getElementById('replay-speed-select') as HTMLSelectElement;
  speedSelect?.addEventListener('change', () => {
    state.replaySpeed = parseInt(speedSelect.value, 10);
    if (!state.replayPaused) {
      pauseReplayPlayback();
      startReplayPlayback();
    }
  });

  document.getElementById('replay-exit-btn')?.addEventListener('click', exitReplayMode);

  replayBarEl.querySelectorAll('.replay-marker').forEach(marker => {
    marker.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetTime = parseInt(marker.getAttribute('data-time') || '0', 10);
      jumpToReplayTime(targetTime);
    });
  });
}

function renderScenarioLauncher(): void {
  const modal = document.getElementById('scenario-launcher-modal');
  if (!modal) return;

  const filtered = SCENARIOS.filter(s => activeFilter === 'ALL' || s.difficulty === activeFilter);

  const cardsHtml = filtered.map(s => {
    const diffClass = `diff--${s.difficulty.toLowerCase()}`;
    const cardClass = `scenario-card--${s.difficulty.toLowerCase()}`;
    
    const objectivesHtml = s.objectives.map(obj => `
      <div class="objective-item" title="${obj.description}">
        <strong>${obj.title}</strong>
      </div>
    `).join('');

    return `
      <div class="scenario-card ${cardClass}">
        <div>
          <div class="scenario-meta">
            <span class="difficulty-badge ${diffClass}">${s.difficulty}</span>
            <div class="scenario-tags">
              ${s.tags.map(t => `<span class="scenario-tag">${t}</span>`).join('')}
            </div>
          </div>
          <div class="scenario-name">${s.name}</div>
          <div class="scenario-desc">${s.description}</div>
          
          <div class="scenario-objectives-preview">
            <div class="objectives-title">Objectives</div>
            ${objectivesHtml}
          </div>
        </div>
        <button class="btn-launch" data-id="${s.id}">Launch Mission</button>
      </div>
    `;
  }).join('');

  modal.innerHTML = `
    <div class="launcher-container">
      <div class="launcher-header">
        <div class="launcher-title">⬡ Aegis ATC Training Missions</div>
        <div class="launcher-filters">
          <button class="filter-btn ${activeFilter === 'ALL' ? 'active' : ''}" data-filter="ALL">ALL</button>
          <button class="filter-btn ${activeFilter === 'BEGINNER' ? 'active' : ''}" data-filter="BEGINNER">BEGINNER</button>
          <button class="filter-btn ${activeFilter === 'INTERMEDIATE' ? 'active' : ''}" data-filter="INTERMEDIATE">INTERMEDIATE</button>
          <button class="filter-btn ${activeFilter === 'ADVANCED' ? 'active' : ''}" data-filter="ADVANCED">ADVANCED</button>
          <button class="filter-btn ${activeFilter === 'CHAOS' ? 'active' : ''}" data-filter="CHAOS">CHAOS 😈</button>
        </div>
      </div>
      <div class="launcher-grid">
        ${cardsHtml}
      </div>
    </div>
  `;

  modal.querySelectorAll('.btn-launch').forEach(btn => {
    btn.addEventListener('click', () => {
      const scenarioId = btn.getAttribute('data-id');
      if (scenarioId) launchScenario(scenarioId);
    });
  });

  modal.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-filter') as any;
      renderScenarioLauncher();
    });
  });
}

function openScenarioLauncher(): void {
  const modal = document.getElementById('scenario-launcher-modal');
  if (modal) {
    modal.style.display = 'flex';
    renderScenarioLauncher();
  }
}

function closeScenarioLauncher(): void {
  const modal = document.getElementById('scenario-launcher-modal');
  if (modal) modal.style.display = 'none';
}

function launchScenario(id: string): void {
  const scenario = SCENARIOS.find(s => s.id === id);
  if (!scenario || !activeBridge) return;

  state.activeScenarioDef = scenario;
  
  if (state.isReplayMode) exitReplayMode();

  activeBridge.send({ type: 'load-scenario', scenario });
  
  state.paused = true;
  const btnPause = document.getElementById('btn-pause');
  if (btnPause) btnPause.textContent = '▶';
  updateStatusIndicator('warning');
  updateSpeedDisplay();

  closeScenarioLauncher();
  console.log(`[Aegis] Launched scenario: ${scenario.name}`);
}

function renderMissionObjectives(): void {
  const leftPanel = document.getElementById('left-panel');
  const stripContainer = document.getElementById('flight-strip-container');
  if (!leftPanel || !stripContainer) return;

  let pEl = document.getElementById('mission-objectives-panel');
  if (!pEl) {
    pEl = document.createElement('div');
    pEl.id = 'mission-objectives-panel';
    pEl.style.padding = '10px';
    pEl.style.borderBottom = '1px solid var(--color-border)';
    pEl.style.background = 'rgba(0, 255, 136, 0.02)';
    leftPanel.insertBefore(pEl, stripContainer);
  }

  if (!state.activeScenarioDef) {
    pEl.innerHTML = `
      <div style="font-size: 10px; color: var(--color-text-muted); text-transform: uppercase;">Active Mission</div>
      <div style="font-size: 13px; font-weight: bold; color: #fff;">Sandbox Mode</div>
    `;
    return;
  }

  const sc = state.activeScenarioDef;
  const objectivesHtml = sc.objectives.map(obj => `
    <div style="font-size: 11px; color: #d1d5db; margin-top: 4px; display: flex; align-items: flex-start;">
      <span style="color: var(--color-primary); margin-right: 6px;">■</span>
      <div>
        <strong style="color: #fff;">${obj.title}</strong>
        <div style="font-size: 10px; color: var(--color-text-muted);">${obj.description}</div>
      </div>
    </div>
  `).join('');

  pEl.innerHTML = `
    <div style="font-size: 10px; color: var(--color-text-muted); letter-spacing: 0.5px; text-transform: uppercase;">Active Mission</div>
    <div style="font-size: 14px; font-weight: bold; color: var(--color-primary); margin-bottom: 6px;">${sc.name}</div>
    <div style="max-height: 120px; overflow-y: auto;">
      ${objectivesHtml}
    </div>
  `;
}

function setupScenarioControls(bridge: WorkerBridge): void {
  document.getElementById('btn-open-scenarios')?.addEventListener('click', openScenarioLauncher);

  document.getElementById('btn-export-scenario')?.addEventListener('click', () => {
    if (!state.activeScenarioDef) {
      alert("No active training mission to export. Launch a mission first!");
      return;
    }
    const data = {
      schemaVersion: '1.0',
      type: 'scenario',
      scenarioDef: state.activeScenarioDef
    };
    downloadJson(data, `mission-${state.activeScenarioDef.id}.json`);
  });

  document.getElementById('btn-export-state')?.addEventListener('click', () => {
    bridge.send({ type: 'export-full-state' });
  });

  bridge.on('export-full-state-data', (event) => {
    const name = state.activeScenarioDef ? `save-state-${state.activeScenarioDef.id}-${Date.now()}.json` : `save-state-sandbox-${Date.now()}.json`;
    downloadJson(event.data, name);
  });

  const fileInput = document.getElementById('import-file') as HTMLInputElement;
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        if (!json.schemaVersion) {
          alert("Invalid file: Missing schemaVersion.");
          return;
        }

        if (json.type === 'full-state') {
          state.activeScenarioDef = json.scenarioDef;
          bridge.send({ type: 'load-full-state', data: json });
          
          state.paused = true;
          const btnPause = document.getElementById('btn-pause');
          if (btnPause) btnPause.textContent = '▶';
          updateStatusIndicator('warning');
          updateSpeedDisplay();
          
          renderBottomPanel();
          alert("Full state snapshot loaded successfully!");
        } else if (json.type === 'scenario') {
          state.activeScenarioDef = json.scenarioDef;
          bridge.send({ type: 'load-scenario', scenario: json.scenarioDef });
          
          state.paused = true;
          const btnPause = document.getElementById('btn-pause');
          if (btnPause) btnPause.textContent = '▶';
          updateStatusIndicator('warning');
          updateSpeedDisplay();
          
          alert(`Mission "${json.scenarioDef.name}" loaded successfully!`);
        } else {
          alert("Unknown file type.");
        }
      } catch (err) {
        console.error("Error parsing file:", err);
        alert("Failed to parse JSON file.");
      }
      fileInput.value = '';
    };
    reader.readAsText(file);
  });
}

function downloadJson(data: any, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

