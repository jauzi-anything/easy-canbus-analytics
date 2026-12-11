// Local storage (IndexedDB). Used by the engine worker and the UI thread. Nothing leaves the device (CBW-BR-01).
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { AnalysisRecord, ExportRecord, SavedDbc, Settings, Template, Vehicle } from "./model";

interface CbwDb extends DBSchema {
  analyses: { key: string; value: AnalysisRecord; indexes: { byCreated: number } };
  blobs: { key: string; value: ArrayBuffer };
  vehicles: { key: string; value: Vehicle };
  templates: { key: string; value: Template };
  dbcs: { key: string; value: SavedDbc };
  exports: { key: string; value: ExportRecord; indexes: { byAnalysis: string } };
  settings: { key: string; value: Settings };
}

let dbp: Promise<IDBPDatabase<CbwDb>> | null = null;

export function db(): Promise<IDBPDatabase<CbwDb>> {
  if (!dbp) {
    dbp = openDB<CbwDb>("cbw", 1, {
      upgrade(d) {
        d.createObjectStore("analyses", { keyPath: "id" }).createIndex("byCreated", "createdAt");
        d.createObjectStore("blobs");
        d.createObjectStore("vehicles", { keyPath: "id" });
        d.createObjectStore("templates", { keyPath: "id" });
        d.createObjectStore("dbcs", { keyPath: "sha256" });
        d.createObjectStore("exports", { keyPath: "id" }).createIndex("byAnalysis", "analysisId");
        d.createObjectStore("settings");
      },
    });
  }
  return dbp;
}

export const DEFAULT_SETTINGS: Settings = { memoryBudgetMb: 1000, notify: false, numberFormat: "en" };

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
