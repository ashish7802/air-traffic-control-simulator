import type { ScenarioDefinition } from '../types/scenario.ts';

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 'normal-rush',
    name: 'Normal Traffic Rush',
    description: 'Manage a steady, moderate stream of incoming and outgoing flights under standard weather conditions.',
    difficulty: 'BEGINNER',
    tags: ['traffic', 'routine'],
    objectives: [
      { id: 'sep', title: 'Maintain Separation', description: 'Prevent any separation conflicts between aircraft.', status: 'pending' },
      { id: 'land', title: 'Sequence Arrivals', description: 'Safely land all incoming flights with proper runway clearance.', status: 'pending' },
      { id: 'dep', title: 'Authorize Departures', description: 'Handle departing aircraft promptly to minimize runway delay.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 35,
      maxAircraft: 12,
      emergencyMode: 'realistic',
      simulationSeed: 10001,
      emergencySeed: 20001,
      weatherSeed: 30001,
      snapshotFrequencyHz: 1
    },
    events: []
  },
  {
    id: 'weather-disruption',
    name: 'Weather Disruption',
    description: 'Visibility drops and winds shift, forcing active runway changes. Manage traffic under IMC conditions.',
    difficulty: 'INTERMEDIATE',
    tags: ['weather', 'runway-ops'],
    objectives: [
      { id: 'sep', title: 'Maintain Separation', description: 'Keep standard spacing in poor weather conditions.', status: 'pending' },
      { id: 'rw-shift', title: 'Adapt to Wind Shift', description: 'Coordinate arrivals and departures after the surface wind shifts.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 40,
      maxAircraft: 12,
      emergencyMode: 'realistic',
      simulationSeed: 10002,
      emergencySeed: 20002,
      weatherSeed: 30002,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 30,
        type: 'wind-change',
        params: { directionDeg: 270, speedKts: 18 }
      },
      {
        timeSec: 90,
        type: 'weather-cell',
        params: { lat: 37.62, lng: -122.38, radiusNm: 6, intensity: 'heavy' }
      }
    ]
  },
  {
    id: 'medical-diversion',
    name: 'Emergency Medical Diversion',
    description: 'An inbound flight declares a PAN-PAN medical emergency. Safely expedite their routing and clear them for immediate approach.',
    difficulty: 'INTERMEDIATE',
    tags: ['emergency', 'medical'],
    objectives: [
      { id: 'med-land', title: 'Prioritize Medical Flight', description: 'Guide the medical emergency flight safely to a runway.', status: 'pending' },
      { id: 'sep', title: 'Maintain Spacing', description: 'Ensure other traffic stays clear of the priority medical flight.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 35,
      maxAircraft: 10,
      emergencyMode: 'training',
      simulationSeed: 10003,
      emergencySeed: 20003,
      weatherSeed: 30003,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 15,
        type: 'emergency',
        params: { type: 'medical' }
      }
    ]
  },
  {
    id: 'low-fuel-priority',
    name: 'Low Fuel Priority Arrival',
    description: 'An aircraft reports MINIMUM FUEL. Expedite their descent and approach before their fuel state becomes critical.',
    difficulty: 'INTERMEDIATE',
    tags: ['emergency', 'fuel'],
    objectives: [
      { id: 'fuel-land', title: 'Land Low Fuel Aircraft', description: 'Safely land the minimum fuel aircraft before fuel levels reach empty.', status: 'pending' },
      { id: 'sep', title: 'Clear Conflict Paths', description: 'Vector other traffic out of the way of the low-fuel arrival.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 40,
      maxAircraft: 10,
      emergencyMode: 'training',
      simulationSeed: 10004,
      emergencySeed: 20004,
      weatherSeed: 30004,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 20,
        type: 'emergency',
        params: { type: 'low-fuel' }
      }
    ]
  },
  {
    id: 'radio-failure',
    name: 'Radio Failure (Squawk 7600)',
    description: 'An aircraft loses all communications. Keep separation while they follow standard lost communication procedures.',
    difficulty: 'ADVANCED',
    tags: ['emergency', 'radio-failure'],
    objectives: [
      { id: 'radio-sep', title: 'Isolate Comm-Failed Aircraft', description: 'Vector other aircraft away from the flight path of the comm-failed flight.', status: 'pending' },
      { id: 'predict', title: 'Track Predictable Route', description: 'Monitor the aircraft squawking 7600 as they fly their flight plan.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 30,
      maxAircraft: 12,
      emergencyMode: 'training',
      simulationSeed: 10005,
      emergencySeed: 20005,
      weatherSeed: 30005,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 25,
        type: 'emergency',
        params: { type: 'radio-failure' }
      }
    ]
  },
  {
    id: 'runway-incursion',
    name: 'Runway Incursion Alert',
    description: 'A ground hazard or vehicle incurs on the active arrival runway. Act quickly to issue go-arounds to approaching flights.',
    difficulty: 'ADVANCED',
    tags: ['emergency', 'airport-ops'],
    objectives: [
      { id: 'go-around', title: 'Initiate Go-Arounds', description: 'Instruct approaching aircraft to execute go-arounds immediately.', status: 'pending' },
      { id: 'sep', title: 'Re-sequence Inbound Traffic', description: 'Hold or vector go-around traffic safely while runway is cleared.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 30,
      maxAircraft: 10,
      emergencyMode: 'training',
      simulationSeed: 10006,
      emergencySeed: 20006,
      weatherSeed: 30006,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 45,
        type: 'emergency',
        params: { type: 'runway-incursion' }
      }
    ]
  },
  {
    id: 'blocked-runway',
    name: 'Blocked Runway Divert',
    description: 'A disabled aircraft blocks the main runway. Divert all arrivals to secondary airports or alternative runways.',
    difficulty: 'ADVANCED',
    tags: ['emergency', 'runway-ops'],
    objectives: [
      { id: 'divert', title: 'Reroute Arrivals', description: 'Direct approaching aircraft to use the alternative parallel runway or hold.', status: 'pending' },
      { id: 'sep', title: 'Manage Separation', description: 'Prevent conflicts during the sudden influx of diverted traffic.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 35,
      maxAircraft: 12,
      emergencyMode: 'training',
      simulationSeed: 10007,
      emergencySeed: 20007,
      weatherSeed: 30007,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 30,
        type: 'emergency',
        params: { type: 'blocked-runway' }
      }
    ]
  },
  {
    id: 'cascading-conflict',
    name: 'Cascading Conflict Challenge',
    description: 'A highly congested sector with multiple converging flight paths. Quick resolution of separation alerts is mandatory.',
    difficulty: 'ADVANCED',
    tags: ['traffic', 'conflict-heavy'],
    objectives: [
      { id: 'resolve', title: 'Resolve Separation Alerts', description: 'Immediately clear separation violations using altitude/heading commands.', status: 'pending' },
      { id: 'control', title: 'Establish Orderly Flows', description: 'Establish safe vertical and horizontal gaps between aircraft.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 18,
      maxAircraft: 16,
      emergencyMode: 'realistic',
      simulationSeed: 10008,
      emergencySeed: 20008,
      weatherSeed: 30008,
      snapshotFrequencyHz: 1
    },
    events: []
  },
  {
    id: 'storm-chaos',
    name: 'Storm Reroute Chaos',
    description: 'Severe moving thunderstorm cells sweep directly through the main arrival corridor. Guide aircraft around storm cores.',
    difficulty: 'CHAOS',
    tags: ['weather', 'chaos'],
    objectives: [
      { id: 'storm-avoid', title: 'Avoid Storm Cells', description: 'Vector aircraft around active heavy weather zones.', status: 'pending' },
      { id: 'sep', title: 'Maintain Separation', description: 'Do not allow weather deviations to cause separation conflicts.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 25,
      maxAircraft: 14,
      emergencyMode: 'realistic',
      simulationSeed: 10009,
      emergencySeed: 20009,
      weatherSeed: 30009,
      snapshotFrequencyHz: 1
    },
    events: [
      {
        timeSec: 10,
        type: 'weather-cell',
        params: { lat: 37.60, lng: -122.35, radiusNm: 7, intensity: 'severe' }
      },
      {
        timeSec: 40,
        type: 'weather-cell',
        params: { lat: 37.65, lng: -122.42, radiusNm: 5, intensity: 'heavy' }
      },
      {
        timeSec: 80,
        type: 'weather-cell',
        params: { lat: 37.58, lng: -122.48, radiusNm: 6, intensity: 'severe' }
      }
    ]
  },
  {
    id: 'stress-test',
    name: 'Heavy Traffic Stress Test',
    description: 'Unprecedented volume of aircraft entering the sector. Test your operational limits to see how long you can keep the airspace clean.',
    difficulty: 'CHAOS',
    tags: ['traffic', 'stress-test'],
    objectives: [
      { id: 'survival', title: 'Airspace Survival', description: 'Prevent catastrophic separation violations during peak traffic flow.', status: 'pending' }
    ],
    config: {
      spawnIntervalSec: 12,
      maxAircraft: 25,
      emergencyMode: 'chaos',
      simulationSeed: 10010,
      emergencySeed: 20010,
      weatherSeed: 30010,
      snapshotFrequencyHz: 1
    },
    events: []
  }
];
