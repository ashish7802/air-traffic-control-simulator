import type { Waypoint } from '../types/navigation.ts';

export const waypoints: Waypoint[] = [
  { name: 'CAMRN', position: { lat: 40.0, lng: -73.8 }, type: 'FIX' },
  { name: 'ROBER', position: { lat: 40.2, lng: -73.5 }, type: 'FIX' },
  { name: 'MERIT', position: { lat: 41.2, lng: -73.1 }, type: 'FIX' },
  { name: 'IGN', position: { lat: 41.6, lng: -73.8 }, type: 'VOR' },
  { name: 'DPK', position: { lat: 40.7, lng: -73.3 }, type: 'VOR' },
  { name: 'BDR', position: { lat: 41.1, lng: -73.1 }, type: 'VOR' },
  { name: 'CCC', position: { lat: 40.9, lng: -72.7 }, type: 'VOR' },
  { name: 'JFK', position: { lat: 40.6398, lng: -73.7789 }, type: 'VOR' }
];
