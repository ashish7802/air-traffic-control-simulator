/**
 * Project Aegis ATC — Worker Bridge
 *
 * Main-thread interface to the simulation Web Worker.
 * Provides a typed API over postMessage, with event subscription.
 *
 * Usage:
 *   const bridge = new WorkerBridge();
 *   bridge.on('state-update', (event) => { ... });
 *   bridge.send({ type: 'init', config });
 *   bridge.send({ type: 'start' });
 */

import type { WorkerCommand, WorkerEvent } from './worker-protocol.ts';

type EventCallback<T extends WorkerEvent['type']> = (
  event: Extract<WorkerEvent, { type: T }>
) => void;

export class WorkerBridge {
  private worker: Worker;
  private listeners = new Map<string, Set<EventCallback<WorkerEvent['type']>>>();
  private _ready = false;

  constructor() {
    this.worker = new Worker(
      new URL('./worker.ts', import.meta.url),
      { type: 'module' }
    );

    this.worker.onmessage = (e: MessageEvent<WorkerEvent>) => {
      this.handleEvent(e.data);
    };

    this.worker.onerror = (e) => {
      console.error('[WorkerBridge] Worker error:', e.message);
    };
  }

  /** Whether the worker has signaled ready */
  get ready(): boolean {
    return this._ready;
  }

  /** Send a command to the simulation worker */
  send(command: WorkerCommand): void {
    this.worker.postMessage(command);
  }

  /** Subscribe to a specific event type from the worker */
  on<T extends WorkerEvent['type']>(
    type: T,
    callback: EventCallback<T>
  ): () => void {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    const set = this.listeners.get(type)!;
    // Safe cast: we guarantee type-correct dispatch in handleEvent
    const cb = callback as unknown as EventCallback<WorkerEvent['type']>;
    set.add(cb);

    // Return unsubscribe function
    return () => {
      set.delete(cb);
    };
  }

  /** Terminate the worker */
  destroy(): void {
    this.worker.terminate();
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.listeners.clear();
  }

  private handleEvent(event: WorkerEvent): void {
    if (event.type === 'ready') {
      this._ready = true;
    }

    const callbacks = this.listeners.get(event.type);
    if (callbacks) {
      for (const cb of callbacks) {
        try {
          cb(event as never);
        } catch (err) {
          console.error(`[WorkerBridge] Error in ${event.type} handler:`, err);
        }
      }
    }
  }
}
