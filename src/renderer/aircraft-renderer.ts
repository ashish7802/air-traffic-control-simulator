/**
 * Project Aegis ATC — Aircraft Renderer
 *
 * Renders aircraft blips, history trails, and data tags (labels)
 * onto the radar canvas.
 */
import type { SerializedAircraftState, SerializedTrails, SerializedConflict } from '../engine/worker-protocol.ts';
import { formatAltitude, formatSpeed } from '../utils/format.ts';

type CoordTransform = (nmX: number, nmY: number) => [number, number];

export class AircraftRenderer {
  private colors = {
    blip: '#00ff88',
    trail: 'rgba(0, 255, 136, 0.4)',
    text: '#e0e8f0',
    textMuted: '#8899aa',
    tagBg: 'rgba(5, 10, 15, 0.8)',
    tagBorder: 'rgba(0, 255, 136, 0.3)',
    selected: '#00ccff'
  };

  /**
   * Renders all aircraft on the radar
   */
  render(
    ctx: CanvasRenderingContext2D,
    aircraft: SerializedAircraftState[],
    trails: SerializedTrails,
    conflicts: SerializedConflict[],
    nmToPixel: CoordTransform,
    zoom: number
  ): void {
    const scale = Math.max(0.5, Math.min(2, zoom));
    
    // Draw trails first (underneath)
    this.drawTrails(ctx, trails, nmToPixel);

    // Pre-index conflicts for O(1) checks and zero allocations per aircraft
    const aircraftConflictMap = new Map<string, string>();
    for (let i = 0; i < conflicts.length; i++) {
      const c = conflicts[i]!;
      const sev = c.severity;
      
      // Update A
      const curA = aircraftConflictMap.get(c.aircraftIdA);
      if (!curA || (sev === 'critical') || (sev === 'warning' && curA === 'caution')) {
        aircraftConflictMap.set(c.aircraftIdA, sev);
      }
      
      // Update B
      const curB = aircraftConflictMap.get(c.aircraftIdB);
      if (!curB || (sev === 'critical') || (sev === 'warning' && curB === 'caution')) {
        aircraftConflictMap.set(c.aircraftIdB, sev);
      }
    }

    // Draw blips and tags
    for (let i = 0; i < aircraft.length; i++) {
      const ac = aircraft[i]!;
      if (ac.onGround) continue; // Skip ground traffic for now
      
      const highestSeverity = aircraftConflictMap.get(ac.id) || null;
      this.drawAircraft(ctx, ac, highestSeverity, nmToPixel, scale);
    }
  }

  private drawTrails(
    ctx: CanvasRenderingContext2D, 
    trails: SerializedTrails,
    nmToPixel: CoordTransform
  ): void {
    ctx.fillStyle = this.colors.trail;
    
    for (const id in trails) {
      if (!Object.prototype.hasOwnProperty.call(trails, id)) continue;
      const trail = trails[id]!;
      
      // Draw points, fading out as they get older
      for (let i = 0; i < trail.length; i++) {
        const pt = trail[i]!;
        const [px, py] = nmToPixel(pt.lng, pt.lat);
        
        const opacity = (i + 1) / trail.length;
        ctx.globalAlpha = opacity;
        
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1.0;
  }

  private drawAircraft(
    ctx: CanvasRenderingContext2D,
    ac: SerializedAircraftState,
    severity: string | null,
    nmToPixel: CoordTransform,
    scale: number
  ): void {
    const [px, py] = nmToPixel(ac.lng, ac.lat);
    const isSelected = ac.isSelected;
    
    // Determine color
    let color = this.colors.blip;
    const isEmergency = ac.emergency !== 'none';
    const flash = Math.floor(Date.now() / 500) % 2 === 0;

    if (isEmergency) color = flash ? '#ff0000' : '#ffffff'; // Flashing red/white
    else if (isSelected) color = this.colors.selected;
    else if (severity === 'critical') color = '#ff3355'; // Danger
    else if (severity === 'warning') color = '#ffaa00'; // Warning
    else if (severity === 'caution') color = '#eeee55'; // Caution

    // 1. Draw Blip
    ctx.fillStyle = color;
    ctx.beginPath();
    // A simple diamond or square blip
    const s = 2.5 * scale;
    ctx.rect(px - s, py - s, s * 2, s * 2);
    ctx.fill();

    // 2. Draw Heading Vector (velocity leader)
    // 1 minute predictor = speed / 60 nm
    const predictorNm = ac.groundSpeed / 60;
    // Calculate end point using simple trig since radar is local flat projection
    const hdgRad = (ac.track - 90) * Math.PI / 180;
    const endLng = ac.lng + (Math.cos(hdgRad) * predictorNm);
    const endLat = ac.lat - (Math.sin(hdgRad) * predictorNm); // Y inverted
    
    const [ex, ey] = nmToPixel(endLng, endLat);
    
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // 3. Draw Data Tag (Label)
    this.drawDataTag(ctx, ac, color, px, py, isSelected, severity !== null, isEmergency);
  }

  private drawDataTag(
    ctx: CanvasRenderingContext2D,
    ac: SerializedAircraftState,
    color: string,
    px: number,
    py: number,
    isSelected: boolean,
    isConflict: boolean,
    isEmergency: boolean
  ): void {
    const offsetX = 10;
    const offsetY = -20;
    
    const tx = px + offsetX;
    const ty = py + offsetY;

    const altStr = formatAltitude(ac.altitude);
    const spdStr = formatSpeed(ac.speed);
    
    // Leader line
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    ctx.font = isConflict ? 'bold 10px "JetBrains Mono", monospace' : '10px "JetBrains Mono", monospace';
    
    // Background for readability
    const boxHeight = isEmergency ? 34 : 24;
    ctx.fillStyle = isEmergency ? 'rgba(50, 0, 0, 0.9)' : this.colors.tagBg;
    ctx.fillRect(tx, ty - 10, 60, boxHeight);
    
    // Border if selected or in conflict or emergency
    if (isSelected || isConflict || isEmergency) {
      ctx.strokeStyle = color;
      ctx.strokeRect(tx, ty - 10, 60, boxHeight);
    }

    // Line 1: Callsign
    ctx.fillStyle = color;
    ctx.fillText(ac.callsignShort, tx + 4, ty);

    // Line 2: Altitude & Speed
    ctx.fillStyle = this.colors.textMuted;
    ctx.fillText(`${altStr} ${spdStr}`, tx + 4, ty + 11);
    
    // Trend indicator
    if (Math.abs(ac.verticalSpeed) > 500) {
      const char = ac.verticalSpeed > 0 ? '↑' : '↓';
      ctx.fillStyle = color;
      ctx.fillText(char, tx - 10, ty + 11);
    }

    // Line 3: Emergency / Squawk
    if (isEmergency) {
      ctx.fillStyle = '#ff3333';
      const typeStr = ac.emergency === 'radio-failure' ? '7600/RDO' : 
                      ac.emergency === 'pressurization' ? '7700/PRS' : 'EMG';
      ctx.fillText(typeStr, tx + 4, ty + 22);
    }
  }
}
