import { NM_TO_KM, NM_TO_FT, KTS_TO_MS } from './constants.ts';

export function nmToKm(nm: number): number { return nm * NM_TO_KM; }
export function kmToNm(km: number): number { return km / NM_TO_KM; }
export function nmToFt(nm: number): number { return nm * NM_TO_FT; }
export function ftToNm(ft: number): number { return ft / NM_TO_FT; }
export function ktsToMs(kts: number): number { return kts * KTS_TO_MS; }
export function msToKts(ms: number): number { return ms / KTS_TO_MS; }
export function ftToMeters(ft: number): number { return ft * 0.3048; }
export function metersToFt(m: number): number { return m / 0.3048; }
