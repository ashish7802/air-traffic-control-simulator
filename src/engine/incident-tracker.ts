export interface IncidentEntry {
  readonly id: string;
  readonly timestamp: number; // Sim time in ms
  readonly type: 'emergency' | 'conflict' | 'runway' | 'weather' | 'ATC command' | 'system event';
  readonly severity: 'info' | 'warning' | 'critical';
  readonly description: string;
  readonly relatedAircraftIds: readonly string[];
}

export class IncidentTracker {
  private incidents: IncidentEntry[] = [];

  /** Log a new operational incident */
  addIncident(
    type: IncidentEntry['type'],
    severity: IncidentEntry['severity'],
    description: string,
    relatedAircraftIds: readonly string[],
    timestamp: number
  ): void {
    // Check if we already logged this exact incident type/description in the same second to prevent duplication
    const duplicate = this.incidents.find(inc => 
      inc.type === type && 
      inc.description === description && 
      Math.abs(inc.timestamp - timestamp) < 1000
    );
    if (duplicate) return;

    const entry: IncidentEntry = {
      id: `inc-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      timestamp,
      type,
      severity,
      description,
      relatedAircraftIds
    };
    this.incidents.push(entry);
  }

  /** Retrieve all recorded incidents */
  getIncidents(): IncidentEntry[] {
    return this.incidents;
  }

  /** Reset/clear the tracker state */
  clear(): void {
    this.incidents = [];
  }

  /** Bulk set incidents (used when restoring saved state) */
  setIncidents(incidents: IncidentEntry[]): void {
    this.incidents = [...incidents];
  }
}
