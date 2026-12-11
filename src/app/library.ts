// Saved DBC files and recent analyses for the landing page (F05) and the empty DBC slot (F09).
import { useEffect, useState } from "react";
import { db } from "../core/db";
import type { AnalysisRecord } from "../core/model";

export interface SavedDbcInfo {
  sha256: string;
  fileName: string;
  vehicle?: string;
}

export function useSavedDbcs(): SavedDbcInfo[] {
  const [list, setList] = useState<SavedDbcInfo[]>([]);
  useEffect(() => {
    void (async () => {
      const d = await db();
      const [dbcs, vehicles] = await Promise.all([d.getAll("dbcs"), d.getAll("vehicles")]);
      setList(
        dbcs
          .sort((a, b) => b.savedAt - a.savedAt)
          .slice(0, 4)
          .map((x) => ({ sha256: x.sha256, fileName: x.fileName, vehicle: vehicles.find((v) => v.dbcSha === x.sha256)?.name })),
      );
    })();
  }, []);
  return list;
}

export function useRecentAnalyses(n = 3): AnalysisRecord[] {
  const [list, setList] = useState<AnalysisRecord[]>([]);
  useEffect(() => {
    void db()
      .then((d) => d.getAll("analyses"))
      .then((l) => setList(l.filter((a) => a.status !== "running").sort((a, b) => b.createdAt - a.createdAt).slice(0, n)));
  }, [n]);
  return list;
}
