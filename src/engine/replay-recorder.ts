import type { StateUpdateEvent } from './worker-protocol.ts';

export class ReplayRecorder {
  private buffer: StateUpdateEvent[];
  private head = 0;
  private count = 0;
  private maxFrames: number;
  private snapshotFrequencyHz: number;

  constructor(maxFrames = 1800, snapshotFrequencyHz = 1) {
    this.maxFrames = maxFrames;
    this.snapshotFrequencyHz = snapshotFrequencyHz;
    this.buffer = new Array(maxFrames);
  }

  /** Record a snapshot frame into the ring buffer */
  record(snapshot: StateUpdateEvent): void {
    this.buffer[this.head] = snapshot;
    this.head = (this.head + 1) % this.maxFrames;
    this.count = Math.min(this.count + 1, this.maxFrames);
  }

  /** Returns all recorded frames in proper chronological order */
  getChronologicalFrames(): StateUpdateEvent[] {
    const frames: StateUpdateEvent[] = [];
    if (this.count < this.maxFrames) {
      for (let i = 0; i < this.count; i++) {
        frames.push(this.buffer[i]!);
      }
    } else {
      for (let i = 0; i < this.maxFrames; i++) {
        const idx = (this.head + i) % this.maxFrames;
        frames.push(this.buffer[idx]!);
      }
    }
    return frames;
  }

  /** Find the frame closest to a specific simulation time in milliseconds */
  getFrameAt(simTimeMs: number): StateUpdateEvent | null {
    const frames = this.getChronologicalFrames();
    if (frames.length === 0) return null;

    let bestFrame = frames[0]!;
    let minDiff = Math.abs(bestFrame.timestamp - simTimeMs);

    for (const frame of frames) {
      const diff = Math.abs(frame.timestamp - simTimeMs);
      if (diff < minDiff) {
        minDiff = diff;
        bestFrame = frame;
      }
    }

    return bestFrame;
  }

  /** Reset recorder buffer state */
  clear(): void {
    this.head = 0;
    this.count = 0;
    this.buffer = new Array(this.maxFrames);
  }

  getMaxFrames(): number {
    return this.maxFrames;
  }

  getSnapshotFrequencyHz(): number {
    return this.snapshotFrequencyHz;
  }
}
