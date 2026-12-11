// Engine coordinator worker. Receives commands, publishes events. No shared state with the UI thread.
import type { Command, EngineEvent } from "../core/events";
import { env } from "../core/events";
import { IntakeService } from "./intakeService";
import { handleEstimate, runAnalysis } from "./run";

const port = self as unknown as {
  postMessage(e: EngineEvent): void;
  onmessage: ((ev: MessageEvent<Command>) => void) | null;
};

const emit = (e: EngineEvent) => port.postMessage(e);
const intake = new IntakeService(emit);
const cancelled = new Set<string>();

// Commands run one at a time, in arrival order. Cancel is handled at once so a running analysis can stop.
let queue: Promise<void> = Promise.resolve();

port.onmessage = (ev) => {
  const cmd = ev.data;
  if (cmd.type === "analysis.cancel") {
    cancelled.add(cmd.payload.analysisId);
    return;
  }
  queue = queue.then(async () => {
    try {
      switch (cmd.type) {
        case "estimate.request":
          return handleEstimate(intake, cmd.payload.setup, cmd.payload.budgetMb, emit);
        case "analysis.run": {
          const id = cmd.payload.analysisId;
          try {
            await runAnalysis(intake, id, cmd.payload.setup, cmd.payload.budgetMb, emit, { cancelled: () => cancelled.has(id) });
          } catch (e) {
            emit(env("analysis.failed", { analysisId: id, message: e instanceof Error ? e.message : String(e) }));
          }
          return;
        }
        default:
          return await intake.handle(cmd);
      }
    } catch (e) {
      emit(env("command.rejected", { command: cmd.type, reason: e instanceof Error ? e.message : String(e) }));
    }
  });
};
