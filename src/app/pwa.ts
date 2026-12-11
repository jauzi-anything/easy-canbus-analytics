// Offline support: register the service worker and offer a reload when a new version is ready.
// Never reloads by itself while an analysis or export runs.
import { registerSW } from "virtual:pwa-register";
import { pushToast } from "./exportClient";

export function initPwa(): void {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
  const update = registerSW({
    onNeedRefresh() {
      pushToast({ id: "sw-update", kind: "info", text: "A new version is available. Reload the page when no analysis is running." });
      void update;
    },
    onOfflineReady() {
      pushToast({ id: "sw-ready", kind: "ok", text: "Ready to work offline." });
      setTimeout(() => import("./exportClient").then((m) => m.dropToast("sw-ready")), 5000);
    },
  });
}
