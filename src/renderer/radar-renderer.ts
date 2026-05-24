/**
 * Project Aegis ATC — Radar Canvas Shell
 *
 * Manages the radar HTML5 Canvas: sizing, coordinate transforms,
 * and renders the base radar display (range rings, compass rose, grid).
 *
 * Phase 1: Renders the empty radar aesthetic.
 * Phase 2+: Aircraft blips, labels, trails, weather overlays.
 */

import { AircraftRenderer } from './aircraft-renderer.ts';
import type { SerializedAircraftState, SerializedTrails, SerializedConflict, SerializedWeather } from '../engine/worker-protocol.ts';
import { airports } from '../data/airports.ts';

export class RadarRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private container: HTMLElement;
  private aircraftRenderer = new AircraftRenderer();

  // State from Worker
  private aircraft: SerializedAircraftState[] = [];
  private trails: SerializedTrails = {};
  private conflicts: SerializedConflict[] = [];
  private weather: SerializedWeather | null = null;

  // Camera state
  private centerX = 0;     // nm offset from origin
  private centerY = 0;     // nm offset from origin
  private zoom = 1.0;
  private rangeNm = 60;    // visible range in nautical miles

  // Rendering
  private animFrameId = 0;
  private needsRender = true;
  private resizeObserver: ResizeObserver | null = null;

  // Interaction
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCenterX = 0;
  private dragCenterY = 0;

  // Colors
  private readonly colors = {
    background: '#050a0f',
    grid: 'rgba(0, 255, 136, 0.04)',
    ring: 'rgba(0, 255, 136, 0.1)',
    ringText: 'rgba(0, 255, 136, 0.35)',
    compass: 'rgba(0, 255, 136, 0.15)',
    compassText: 'rgba(0, 255, 136, 0.4)',
    crosshair: 'rgba(0, 255, 136, 0.08)',
    centerDot: 'rgba(0, 255, 136, 0.6)',
  };

  constructor(canvasId: string, containerId: string) {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;
    const container = document.getElementById(containerId) as HTMLElement | null;

    if (!canvas || !container) {
      throw new Error(`Radar: canvas (#${canvasId}) or container (#${containerId}) not found`);
    }

    this.canvas = canvas;
    this.container = container;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Radar: failed to get 2D context');
    this.ctx = ctx;

    this.setupResizeObserver();
    this.setupInteraction();
    this.resize();
  }

  /** Start the render loop */
  start(): void {
    this.needsRender = true;
    this.renderLoop();
  }

  /** Stop the render loop */
  stop(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = 0;
    }
  }

  /** Get current zoom level */
  getZoom(): number {
    return this.zoom;
  }

  /** Get current range in nm */
  getRange(): number {
    return this.rangeNm / this.zoom;
  }

  /** Request a re-render on next frame */
  invalidate(): void {
    this.needsRender = true;
  }

  /**
   * Hit detection: returns the ID of the aircraft clicked, or null if miss.
   * Coordinates should be clientX/clientY from MouseEvent.
   */
  getAircraftAtPixel(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    
    // Convert client coordinates to canvas rendering coordinates
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;

    // Iterate backwards to hit the top-most aircraft
    for (let i = this.aircraft.length - 1; i >= 0; i--) {
      const ac = this.aircraft[i];
      if (!ac || ac.onGround) continue;

      const [acPx, acPy] = this.nmToPixel(ac.lng, ac.lat);
      
      // 15px radius hit box (generous for UX)
      const hitRadius = 15 * dpr; 
      
      const dx = px - acPx;
      const dy = py - acPy;
      
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        return ac.id;
      }
    }
    
    return null;
  }

  /** Update state from simulation tick */
  updateState(aircraft: SerializedAircraftState[], trails: SerializedTrails, conflicts: SerializedConflict[], weather: SerializedWeather): void {
    this.aircraft = aircraft;
    this.trails = trails;
    this.conflicts = conflicts;
    this.weather = weather;
    this.invalidate();
  }

  // ============================================================
  //  Coordinate Transforms
  // ============================================================

  /** Convert nautical mile offset to canvas pixel position */
  nmToPixel(nmX: number, nmY: number): [number, number] {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = Math.min(w, h) / (this.rangeNm * 2) * this.zoom;

    const px = w / 2 + (nmX - this.centerX) * scale;
    const py = h / 2 - (nmY - this.centerY) * scale; // Y inverted

    return [px, py];
  }

  /** Convert canvas pixel to nautical mile offset */
  pixelToNm(px: number, py: number): [number, number] {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const scale = Math.min(w, h) / (this.rangeNm * 2) * this.zoom;

    const nmX = (px - w / 2) / scale + this.centerX;
    const nmY = -(py - h / 2) / scale + this.centerY;

    return [nmX, nmY];
  }

  /** Pixels per nautical mile at current zoom */
  private get pixelsPerNm(): number {
    return Math.min(this.canvas.width, this.canvas.height) / (this.rangeNm * 2) * this.zoom;
  }

  // ============================================================
  //  Rendering
  // ============================================================

  private renderLoop = (): void => {
    if (this.needsRender) {
      this.render();
      this.needsRender = false;
    }
    this.animFrameId = requestAnimationFrame(this.renderLoop);
  };

  private render(): void {
    const { ctx, canvas } = this;
    const w = canvas.width;
    const h = canvas.height;

    // Clear
    ctx.fillStyle = this.colors.background;
    ctx.fillRect(0, 0, w, h);

    // Draw layers
    this.drawGrid(w, h);
    this.drawRangeRings(w, h);
    this.drawCompassRose();
    this.drawAirports();
    this.drawWeather();
    this.drawCrosshair(w, h);
    this.drawCenterMark();

    // Draw Dynamic Entities
    this.aircraftRenderer.render(
      ctx,
      this.aircraft,
      this.trails,
      this.conflicts,
      (nmX: number, nmY: number) => this.nmToPixel(nmX, nmY),
      this.zoom
    );
  }

  private drawAirports(): void {
    const { ctx } = this;
    const ppnm = this.pixelsPerNm;
    
    // Only draw airports if zoomed in enough
    if (this.getRange() > 100) return;

    for (const apt of airports) {
      const [px, py] = this.nmToPixel(apt.position.lng, apt.position.lat);
      
      // Draw airport ID
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '10px monospace';
      ctx.fillText(apt.icao, px + 5, py - 5);
      
      // Draw runways
      for (const rw of apt.runways) {
        // Convert length to NM (1 NM = 6076 ft)
        const lengthNm = rw.lengthFt / 6076;
        // Make it visible even when zoomed out (min 0.5 NM)
        const renderLengthNm = Math.max(lengthNm, 0.5); 
        const lengthPx = renderLengthNm * ppnm;
        
        // Draw runway line (exaggerated for visibility)
        const rwAngle = rw.headings[0] * (Math.PI / 180);
        
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rwAngle);
        
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2, rw.widthFt / 100 * ppnm); // Scale width slightly
        ctx.beginPath();
        ctx.moveTo(0, -lengthPx / 2);
        ctx.lineTo(0, lengthPx / 2);
        ctx.stroke();
        
        ctx.restore();
      }
    }
  }

  private drawWeather(): void {
    if (!this.weather || this.weather.cells.length === 0) return;
    
    const { ctx } = this;
    const ppnm = this.pixelsPerNm;

    for (const cell of this.weather.cells) {
      const [px, py] = this.nmToPixel(cell.lng, cell.lat);
      const radiusPx = cell.radiusNm * ppnm;

      // Draw intensity band
      ctx.beginPath();
      ctx.arc(px, py, radiusPx, 0, Math.PI * 2);
      
      let fillColor = 'rgba(0, 0, 0, 0)';
      let strokeColor = 'rgba(0, 0, 0, 0)';
      
      switch (cell.intensity) {
        case 'light':
          fillColor = 'rgba(34, 197, 94, 0.15)'; // green-500
          strokeColor = 'rgba(34, 197, 94, 0.3)';
          break;
        case 'moderate':
          fillColor = 'rgba(234, 179, 8, 0.2)'; // yellow-500
          strokeColor = 'rgba(234, 179, 8, 0.4)';
          break;
        case 'severe':
          fillColor = 'rgba(249, 115, 22, 0.25)'; // orange-500
          strokeColor = 'rgba(249, 115, 22, 0.5)';
          break;
        case 'extreme':
          fillColor = 'rgba(239, 68, 68, 0.3)'; // red-500
          strokeColor = 'rgba(239, 68, 68, 0.6)';
          break;
      }
      
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  private drawGrid(w: number, h: number): void {
    const { ctx } = this;
    const ppnm = this.pixelsPerNm;
    const gridSpacingNm = this.getGridSpacing();
    const gridSpacingPx = gridSpacingNm * ppnm;

    if (gridSpacingPx < 20) return; // Too dense

    ctx.strokeStyle = this.colors.grid;
    ctx.lineWidth = 0.5;

    // Calculate grid origin in pixels
    const [originPx, originPy] = this.nmToPixel(0, 0);

    // Vertical lines
    const startNmX = Math.floor((this.centerX - this.rangeNm / this.zoom) / gridSpacingNm) * gridSpacingNm;
    for (let nmX = startNmX; nmX <= this.centerX + this.rangeNm / this.zoom; nmX += gridSpacingNm) {
      const [px] = this.nmToPixel(nmX, 0);
      if (px >= 0 && px <= w) {
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
        ctx.stroke();
      }
    }

    // Horizontal lines
    const startNmY = Math.floor((this.centerY - this.rangeNm / this.zoom) / gridSpacingNm) * gridSpacingNm;
    for (let nmY = startNmY; nmY <= this.centerY + this.rangeNm / this.zoom; nmY += gridSpacingNm) {
      const [, py] = this.nmToPixel(0, nmY);
      if (py >= 0 && py <= h) {
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();
      }
    }

    // Suppress unused variable warning — originPx/originPy reserved for Phase 2 airport overlay
    void originPx;
    void originPy;
  }

  private drawRangeRings(w: number, h: number): void {
    const { ctx } = this;
    const [cx, cy] = this.nmToPixel(0, 0);
    const ppnm = this.pixelsPerNm;
    const ringSpacingNm = this.getRingSpacing();

    const maxRingNm = this.rangeNm / this.zoom + ringSpacingNm;

    ctx.strokeStyle = this.colors.ring;
    ctx.lineWidth = 0.8;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = this.colors.ringText;
    ctx.textAlign = 'center';

    for (let r = ringSpacingNm; r <= maxRingNm; r += ringSpacingNm) {
      const radiusPx = r * ppnm;

      // Don't draw if ring is entirely off-screen
      if (cx + radiusPx < 0 || cx - radiusPx > w || cy + radiusPx < 0 || cy - radiusPx > h) {
        continue;
      }

      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.stroke();

      // Label at top of ring
      const labelY = cy - radiusPx - 4;
      if (labelY > 10 && labelY < h - 10) {
        ctx.fillText(`${r}nm`, cx, labelY);
      }
    }
  }

  private drawCompassRose(): void {
    const { ctx } = this;
    const [cx, cy] = this.nmToPixel(0, 0);
    const ppnm = this.pixelsPerNm;
    const outerRadius = (this.rangeNm / this.zoom) * ppnm * 0.95;

    ctx.strokeStyle = this.colors.compass;
    ctx.lineWidth = 0.5;
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillStyle = this.colors.compassText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cardinals = ['N', 'E', 'S', 'W'];
    const majorAngles = [0, 90, 180, 270];

    for (let deg = 0; deg < 360; deg += 10) {
      const rad = (deg - 90) * Math.PI / 180;
      const isMajor = deg % 30 === 0;
      const isCardinal = majorAngles.includes(deg);

      const innerFactor = isCardinal ? 0.88 : isMajor ? 0.92 : 0.95;
      const x1 = cx + Math.cos(rad) * outerRadius * innerFactor;
      const y1 = cy + Math.sin(rad) * outerRadius * innerFactor;
      const x2 = cx + Math.cos(rad) * outerRadius;
      const y2 = cy + Math.sin(rad) * outerRadius;

      ctx.lineWidth = isCardinal ? 1.2 : isMajor ? 0.8 : 0.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Labels for 30° increments
      if (isMajor) {
        const labelRadius = outerRadius * (isCardinal ? 0.84 : 0.88);
        const lx = cx + Math.cos(rad) * labelRadius;
        const ly = cy + Math.sin(rad) * labelRadius;

        const cardinalIndex = majorAngles.indexOf(deg);
        const label = cardinalIndex >= 0 ? cardinals[cardinalIndex]! : `${deg}`;

        ctx.fillStyle = isCardinal ? this.colors.compassText : this.colors.ringText;
        ctx.fillText(label, lx, ly);
      }
    }
  }

  private drawCrosshair(w: number, h: number): void {
    const { ctx } = this;
    const [cx, cy] = this.nmToPixel(0, 0);

    ctx.strokeStyle = this.colors.crosshair;
    ctx.lineWidth = 0.5;
    ctx.setLineDash([4, 8]);

    // Horizontal
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();

    // Vertical
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    ctx.setLineDash([]);
  }

  private drawCenterMark(): void {
    const { ctx } = this;
    const [cx, cy] = this.nmToPixel(0, 0);

    ctx.fillStyle = this.colors.centerDot;
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Small cross
    ctx.strokeStyle = this.colors.centerDot;
    ctx.lineWidth = 1;
    const s = 8;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy);
    ctx.lineTo(cx + s, cy);
    ctx.moveTo(cx, cy - s);
    ctx.lineTo(cx, cy + s);
    ctx.stroke();
  }

  // ============================================================
  //  Adaptive Spacing
  // ============================================================

  private getGridSpacing(): number {
    const visibleRange = this.rangeNm / this.zoom;
    if (visibleRange > 100) return 20;
    if (visibleRange > 50) return 10;
    if (visibleRange > 20) return 5;
    if (visibleRange > 10) return 2;
    return 1;
  }

  private getRingSpacing(): number {
    const visibleRange = this.rangeNm / this.zoom;
    if (visibleRange > 100) return 20;
    if (visibleRange > 50) return 10;
    if (visibleRange > 20) return 5;
    return 2;
  }

  // ============================================================
  //  Resize Handling
  // ============================================================

  private setupResizeObserver(): void {
    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(this.container);
  }

  private resize(): void {
    const rect = this.container.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.canvas.style.width = `${rect.width}px`;
    this.canvas.style.height = `${rect.height}px`;

    this.ctx.scale(dpr, dpr);
    this.needsRender = true;
  }

  // ============================================================
  //  Interaction (Pan + Zoom)
  // ============================================================

  private setupInteraction(): void {
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('mouseleave', this.handleMouseUp);
  }

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    this.zoom = Math.max(0.2, Math.min(10, this.zoom * zoomFactor));
    this.needsRender = true;
    this.updateInfoDisplay();
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 0) { // Left button for pan
      this.isDragging = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
      this.dragCenterX = this.centerX;
      this.dragCenterY = this.centerY;
      this.canvas.style.cursor = 'grabbing';
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.isDragging) return;

    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    const ppnm = this.pixelsPerNm;

    this.centerX = this.dragCenterX - dx / ppnm;
    this.centerY = this.dragCenterY + dy / ppnm; // Y inverted
    this.needsRender = true;
  };

  private handleMouseUp = (): void => {
    this.isDragging = false;
    this.canvas.style.cursor = 'crosshair';
  };

  private updateInfoDisplay(): void {
    const zoomEl = document.getElementById('radar-zoom');
    const rangeEl = document.getElementById('radar-range');
    if (zoomEl) zoomEl.textContent = `${this.zoom.toFixed(1)}×`;
    if (rangeEl) rangeEl.textContent = `${Math.round(this.rangeNm / this.zoom)}nm`;
  }

  /** Cleanup event listeners and observers to prevent memory leaks */
  destroy(): void {
    this.stop();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('mouseleave', this.handleMouseUp);
  }
}
