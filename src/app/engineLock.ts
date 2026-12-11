// Single engine per browser across tabs using Web Locks + BroadcastChannel (NFR-15, D-20). No polling.
import { create } from "zustand";

const LOCK_NAME = "cbw-engine-run";
const CH_NAME = "cbw-engine-lock";

export const useEngineLock = create<{ busyInOtherTab: boolean }>(() => ({ busyInOtherTab: false }));

let holdingId: string | null = null;
let releaseFn: (() => void) | null = null;
const ch = typeof BroadcastChannel === "function" ? new BroadcastChannel(CH_NAME) : null;

async function refreshLockState(): Promise<void> {
  if (holdingId) {
    useEngineLock.setState({ busyInOtherTab: false });
    return;
  }
  if (typeof navigator === "undefined" || !navigator.locks?.query) return;
  try {
    const q = await navigator.locks.query();
    const busy = !!q.held?.some((l) => l.name === LOCK_NAME);
    useEngineLock.setState({ busyInOtherTab: busy });
  } catch {
    // ignore
  }
}

if (ch) {
  ch.onmessage = () => void refreshLockState();
}
if (typeof window !== "undefined") {
  window.addEventListener("focus", () => void refreshLockState());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshLockState();
  });
  void refreshLockState();
}

/** Acquire the browser-wide engine lock for `analysisId`. Returns false if another tab holds it. */
export async function acquireEngineLock(analysisId: string): Promise<boolean> {
  if (holdingId) return false;
  if (typeof navigator === "undefined" || !navigator.locks?.request) return true;
  return await new Promise<boolean>((resolve) => {
    void navigator.locks
      .request(LOCK_NAME, { ifAvailable: true }, (lock) => {
        if (!lock) {
          useEngineLock.setState({ busyInOtherTab: true });
          resolve(false);
          return;
        }
        holdingId = analysisId;
        useEngineLock.setState({ busyInOtherTab: false });
        ch?.postMessage({ type: "busy" });
        resolve(true);
        return new Promise<void>((done) => {
          releaseFn = done;
        });
      })
      .catch(() => resolve(true));
  });
}

export function releaseEngineLock(analysisId: string): void {
  if (holdingId !== analysisId) return;
  holdingId = null;
  const r = releaseFn;
  releaseFn = null;
  r?.();
  ch?.postMessage({ type: "free" });
}
