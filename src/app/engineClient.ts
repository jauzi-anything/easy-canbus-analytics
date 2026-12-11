// Command bus to the engine worker. The worker is created on the first command (lazy loading).
import { bus } from "../core/bus";
import type { Command, EngineEvent } from "../core/events";

let worker: Worker | null = null;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("../engine/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent<EngineEvent>) => bus.publish(ev.data);
  }
  return worker;
}

export function send(cmd: Command): void {
  getWorker().postMessage(cmd);
}

/** Stop the worker and free its memory, e.g. when the user leaves the new-analysis flow. */
export function releaseEngine(): void {
  worker?.terminate();
  worker = null;
}
