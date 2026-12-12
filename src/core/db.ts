// Local storage (IndexedDB). Used by the engine worker and the UI thread. Nothing leaves the device (CBW-BR-01).
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AnalysisRecord, DashboardTemplate, ExportRecord, SavedDbc, Settings, Template, Vehicle } from "./model";

interface CbwDb extends DBSchema {
  analyses: { key: string; value: AnalysisRecord; indexes: { byCreated: number } };
  blobs: { key: string; value: ArrayBuffer };
  vehicles: { key: string; value: Vehicle };
  templates: { key: string; value: Template };
  dashboards: { key: string; value: DashboardTemplate };
  dbcs: { key: string; value: SavedDbc };
  exports: { key: string; value: ExportRecord; indexes: { byAnalysis: string } };
  settings: { key: string; value: Settings };
}

let dbp: Promise<IDBPDatabase<CbwDb>> | null = null;
let opened: IDBPDatabase<CbwDb> | null = null;
let dbStatus: { blocked: boolean; error: string | null } = { blocked: false, error: null };

function emitDbStatus() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("cbw:db-status"));
}

export function getDbStatus(): { blocked: boolean; error: string | null } {
  return dbStatus;
}

export function db(): Promise<IDBPDatabase<CbwDb>> {
  if (!dbp) {
    dbStatus = { blocked: false, error: null };
    let settled = false;
    const timer =
      typeof setTimeout !== "undefined"
        ? setTimeout(() => {
            if (!settled) {
              dbStatus = { ...dbStatus, blocked: true };
              emitDbStatus();
            }
          }, 2500)
        : null;
    dbp = openDB<CbwDb>("cbw", 2, {
      upgrade(d) {
        if (!d.objectStoreNames.contains("analyses")) d.createObjectStore("analyses", { keyPath: "id" }).createIndex("byCreated", "createdAt");
        if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs");
        if (!d.objectStoreNames.contains("vehicles")) d.createObjectStore("vehicles", { keyPath: "id" });
        if (!d.objectStoreNames.contains("templates")) d.createObjectStore("templates", { keyPath: "id" });
        if (!d.objectStoreNames.contains("dashboards")) d.createObjectStore("dashboards", { keyPath: "id" });
        if (!d.objectStoreNames.contains("dbcs")) d.createObjectStore("dbcs", { keyPath: "sha256" });
        if (!d.objectStoreNames.contains("exports")) d.createObjectStore("exports", { keyPath: "id" }).createIndex("byAnalysis", "analysisId");
        if (!d.objectStoreNames.contains("settings")) d.createObjectStore("settings");
      },
      blocked() {
        dbStatus = { ...dbStatus, blocked: true };
        emitDbStatus();
      },
      blocking() {
        opened?.close();
        opened = null;
        dbp = null;
      },
      terminated() {
        opened = null;
        dbp = null;
      },
    })
      .then((d) => {
        settled = true;
        if (timer) clearTimeout(timer);
        opened = d;
        dbStatus = { blocked: false, error: null };
        emitDbStatus();
        return d;
      })
      .catch((e: unknown) => {
        settled = true;
        if (timer) clearTimeout(timer);
        dbp = null;
        dbStatus = { ...dbStatus, error: e instanceof Error ? e.message : String(e) };
        emitDbStatus();
        throw e;
      });
  }
  return dbp;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    opened?.close();
    opened = null;
    dbp = null;
  });
}

export const DEFAULT_SETTINGS: Settings = {
  memoryBudgetMb: 1000,
  notify: false,
  numberFormat: "en",
  dateFormat: "dmy",
  theme: "light",
  defaultResampleMs: 0,
  defaultSplitByDay: true,
  defaultKeepRaw: false,
};

export async function getSettings(): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...((await (await db()).get("settings", "app")) ?? {}) };
}

export async function putSettings(s: Settings): Promise<void> {
  await (await db()).put("settings", s, "app");
}

/** Delete an analysis with its blobs and export records (FR-54). */
export async function deleteAnalysis(id: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(["analyses", "blobs", "exports"], "readwrite");
  await tx.objectStore("analyses").delete(id);
  const blobs = tx.objectStore("blobs");
  for (const k of await blobs.getAllKeys(IDBKeyRange.bound(`${id}/`, `${id}/￿`))) await blobs.delete(k);
  const ex = tx.objectStore("exports");
  for (const k of await ex.index("byAnalysis").getAllKeys(id)) await ex.delete(k);
  await tx.done;
}

/** Bytes used per analysis blob prefix. */
export async function blobBytes(prefix: string): Promise<number> {
  const d = await db();
  let n = 0;
  let cur = await d.transaction("blobs").store.openCursor(IDBKeyRange.bound(prefix, `${prefix}￿`));
  while (cur) {
    n += cur.value.byteLength;
    cur = await cur.continue();
  }
  return n;
}
