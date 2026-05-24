import type { Airport } from '../types/airport.ts';

export const airports: Airport[] = [
  {
    icao: 'KJFK',
    name: 'John F. Kennedy International',
    position: { lat: 40.6398, lng: -73.7789 },
    elevation: 13,
    runways: [
      { id: '04L/22R', headings: [40, 220], lengthFt: 12079, widthFt: 200, position: { lat: 40.64, lng: -73.78 }, hasILS: true, elevation: 13, activeDirection: 40, occupied: false, occupiedBy: null, isClosed: false, closureReason: 'none' },
      { id: '13R/31L', headings: [130, 310], lengthFt: 14511, widthFt: 200, position: { lat: 40.63, lng: -73.77 }, hasILS: true, elevation: 13, activeDirection: 130, occupied: false, occupiedBy: null, isClosed: false, closureReason: 'none' },
    ],
    gates: [],
    departureQueue: [],
    arrivalQueue: []
  },
  {
    icao: 'KLGA',
    name: 'LaGuardia Airport',
    position: { lat: 40.7772, lng: -73.8726 },
    elevation: 21,
    runways: [
      { id: '04/22', headings: [40, 220], lengthFt: 7001, widthFt: 150, position: { lat: 40.77, lng: -73.87 }, hasILS: true, elevation: 21, activeDirection: 40, occupied: false, occupiedBy: null, isClosed: false, closureReason: 'none' },
    ],
    gates: [],
    departureQueue: [],
    arrivalQueue: []
  }
];
