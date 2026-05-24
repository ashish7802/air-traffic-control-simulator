import type { AircraftPerformance } from '../types/aircraft.ts';

export const aircraftTypes: Record<string, AircraftPerformance> = {
  'B738': { typeCode: 'B738', typeName: 'Boeing 737-800', category: 'M', maxSpeedKts: 470, cruiseSpeedKts: 450, approachSpeedKts: 140, maxAltitudeFt: 41000, maxClimbRateFpm: 3000, maxDescentRateFpm: -3000, standardTurnRateDegPerSec: 3, fuelCapacityKg: 20890, cruiseBurnKgPerHour: 2400, minSpeedKts: 120 },
  'A320': { typeCode: 'A320', typeName: 'Airbus A320', category: 'M', maxSpeedKts: 470, cruiseSpeedKts: 450, approachSpeedKts: 135, maxAltitudeFt: 39000, maxClimbRateFpm: 3000, maxDescentRateFpm: -3000, standardTurnRateDegPerSec: 3, fuelCapacityKg: 23859, cruiseBurnKgPerHour: 2500, minSpeedKts: 120 },
  'B77W': { typeCode: 'B77W', typeName: 'Boeing 777-300ER', category: 'H', maxSpeedKts: 500, cruiseSpeedKts: 490, approachSpeedKts: 150, maxAltitudeFt: 43100, maxClimbRateFpm: 2500, maxDescentRateFpm: -2500, standardTurnRateDegPerSec: 3, fuelCapacityKg: 145538, cruiseBurnKgPerHour: 7500, minSpeedKts: 140 },
  'E175': { typeCode: 'E175', typeName: 'Embraer 175', category: 'M', maxSpeedKts: 460, cruiseSpeedKts: 440, approachSpeedKts: 130, maxAltitudeFt: 41000, maxClimbRateFpm: 3000, maxDescentRateFpm: -3000, standardTurnRateDegPerSec: 3, fuelCapacityKg: 9335, cruiseBurnKgPerHour: 1800, minSpeedKts: 110 },
  'CRJ9': { typeCode: 'CRJ9', typeName: 'Bombardier CRJ-900', category: 'M', maxSpeedKts: 460, cruiseSpeedKts: 440, approachSpeedKts: 135, maxAltitudeFt: 41000, maxClimbRateFpm: 2500, maxDescentRateFpm: -2500, standardTurnRateDegPerSec: 3, fuelCapacityKg: 8822, cruiseBurnKgPerHour: 1600, minSpeedKts: 115 },
  'C172': { typeCode: 'C172', typeName: 'Cessna 172 Skyhawk', category: 'L', maxSpeedKts: 120, cruiseSpeedKts: 110, approachSpeedKts: 65, maxAltitudeFt: 14000, maxClimbRateFpm: 700, maxDescentRateFpm: -500, standardTurnRateDegPerSec: 3, fuelCapacityKg: 160, cruiseBurnKgPerHour: 30, minSpeedKts: 55 }
};
