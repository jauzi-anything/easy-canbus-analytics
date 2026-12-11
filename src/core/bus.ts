// Typed event bus. Subscribers get events in publish order; no polling anywhere (CBW-NFR-16).
import type { EngineEvent, EventOf, EventType } from "./events";

type Handler<E> = (e: E) => void;

export class EventBus {
  private byType = new Map<string, Set<Handler<EngineEvent>>>();
  private all = new Set<Handler<EngineEvent>>();
  private lastSeq = new Map<string, number>();

  on<T extends EventType>(type: T, h: Handler<EventOf<T>>): () => void {
    let set = this.byType.get(type);
    if (!set) this.byType.set(type, (set = new Set()));
    set.add(h as Handler<EngineEvent>);
    return () => set.delete(h as Handler<EngineEvent>);
  }

  onAny(h: Handler<EngineEvent>): () => void {
    this.all.add(h);
    return () => this.all.delete(h);
  }

  publish(e: EngineEvent): void {
    // Idempotent: drop events already applied for the same correlation id.
    if (e.corr && e.seq !== undefined) {
      const last = this.lastSeq.get(e.corr) ?? 0;
      if (e.seq <= last) return;
      this.lastSeq.set(e.corr, e.seq);
    }
    this.byType.get(e.type)?.forEach((h) => h(e));
    this.all.forEach((h) => h(e));
  }
}

export const bus = new EventBus();
