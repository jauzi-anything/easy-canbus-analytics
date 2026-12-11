import { create } from "zustand";
import { bus } from "../core/bus";
import { initialIntake, reduceIntake, type IntakeState } from "./intakeState";

interface AppState {
  intake: IntakeState;
}

export const useApp = create<AppState>(() => ({ intake: initialIntake }));

// Store subscribes to the bus once. Updates are batched per animation frame.
let pending: Parameters<typeof reduceIntake>[1][] = [];
let scheduled = false;

bus.onAny((e) => {
  pending.push(e);
  if (scheduled) return;
  scheduled = true;
  const flush = () => {
    scheduled = false;
    const batch = pending;
    pending = [];
    useApp.setState((s) => ({ intake: batch.reduce(reduceIntake, s.intake) }));
  };
  if (typeof requestAnimationFrame === "function" && document.visibilityState === "visible") requestAnimationFrame(flush);
  else setTimeout(flush, 0);
});
