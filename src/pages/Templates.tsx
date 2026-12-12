// Signal templates & briefing templates workspace page (F33, CBW-FR-59).
import { Copy, Eye, Layers, Play, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { deleteDashboardTemplate, listDashboardTemplates } from "../app/briefing";
import { loadLibrary, patchSetup, useSetup } from "../app/setupStore";
import { db } from "../core/db";
import type { DashboardTemplate, Template } from "../core/model";
import { loadDbc } from "../engine/dbc";
import { AppShell } from "../ui/appShell";
import { Badge, Modal, btn, btnPrimary, card } from "../ui/kit";

interface DbcSigSet {
  fileName: string;
  names: Set<string>;
}

export default function Templates() {
  const templates = useSetup((s) => s.templates);
  const navigate = useNavigate();
  const [dbcs, setDbcs] = useState<DbcSigSet[]>([]);
  const [dashboards, setDashboards] = useState<DashboardTemplate[]>([]);
  const [preview, setPreview] = useState<Template | null>(null);

  const reloadDashboards = () => void listDashboardTemplates().then(setDashboards);

  useEffect(() => {
    void loadLibrary();
    reloadDashboards();
    void (async () => {
      const saved = await (await db()).getAll("dbcs");
      const parsed: DbcSigSet[] = [];
      for (const s of saved) {
        try {
          const d = loadDbc(new Uint8Array(s.bytes), s.fileName);
          parsed.push({ fileName: s.fileName, names: new Set([...d.sigs.values()].filter((x) => !x.problem).map((x) => x.name)) });
        } catch {
          // ignore unreadable cached DBC
        }
      }
      setDbcs(parsed);
    })();
  }, []);

  const duplicate = async (t: Template) => {
    const copy: Template = {
      id: crypto.randomUUID(),
      name: `${t.name} (copy)`,
      builtIn: false,
      description: t.description,
      signals: [...t.signals],
      createdAt: Date.now(),
    };
    await (await db()).put("templates", copy);
    await loadLibrary();
  };

  const remove = async (id: string) => {
    await (await db()).delete("templates", id);
    await loadLibrary();
  };

  const applyForNew = (t: Template) => {
    patchSetup({ templateId: t.id });
    navigate("/");
  };

  return (
    <AppShell crumbs={[{ label: "Signal templates" }]}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.4px]">Signal templates</h1>
            <p className="text-sm text-ink-2">Built-in presets and saved signal lists. Templates match by signal name across DBC files.</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => {
            const matches = t.id === "builtin-all"
              ? dbcs.map((d) => `${d.fileName}: all`)
              : dbcs.map((d) => {
                  const hits = t.signals.filter((n) => d.names.has(n)).length;
                  return `${d.fileName}: ${hits}/${t.signals.length}`;
                });
            return (
              <section key={t.id} className={card}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-semibold">
                      <Layers size={16} className="text-accent" aria-hidden="true" />
                      {t.name}
                      {t.builtIn && <Badge tone="neutral">Built-in</Badge>}
                    </h2>
                    <p className="mt-1 text-sm text-ink-2">
                      {t.id === "builtin-all" ? "Every decodable signal in the DBC" : `${t.signals.length} signals`}
                      {t.description ? ` · ${t.description}` : ""}
                    </p>
                  </div>
                </div>
                {matches.length > 0 && (
                  <p className="mt-3 text-xs text-ink-2">
                    Saved DBC match: {matches.slice(0, 3).join(" · ")}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" className={btnPrimary} onClick={() => applyForNew(t)}>
                    <Play size={13} aria-hidden="true" /> Use in new analysis
                  </button>
                  {t.id !== "builtin-all" && (
                    <button type="button" className={btn} onClick={() => setPreview(t)}>
                      <Eye size={13} aria-hidden="true" /> Preview
                    </button>
                  )}
                  <button type="button" className={btn} onClick={() => void duplicate(t)}>
                    <Copy size={13} aria-hidden="true" /> Duplicate
                  </button>
                  {!t.builtIn && (
                    <button type="button" className={`${btn} text-danger`} onClick={() => void remove(t.id)} aria-label={`Delete ${t.name}`}>
                      <Trash2 size={13} aria-hidden="true" /> Delete
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-semibold">Briefing dashboard templates</h2>
            <p className="text-sm text-ink-2">Saved layouts available in the Briefing tab of every report.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {dashboards.map((d) => (
              <div key={d.id} className={card}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold">{d.name}</h3>
                    <p className="text-xs text-ink-2">{d.widgets.length} widgets · {d.description}</p>
                  </div>
                  {d.builtIn && <Badge tone="neutral">Built-in</Badge>}
                </div>
                {!d.builtIn && (
                  <button
                    type="button"
                    className={`${btn} mt-3 text-danger`}
                    onClick={async () => {
                      await deleteDashboardTemplate(d.id);
                      reloadDashboards();
                    }}
                  >
                    <Trash2 size={13} aria-hidden="true" /> Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {preview && (
          <Modal title={preview.name} sub={`${preview.signals.length} signals`} onClose={() => setPreview(null)}>
            <ul className="grid gap-1 font-mono text-xs sm:grid-cols-2">
              {preview.signals.map((s) => (
                <li key={s} className="rounded bg-page px-2 py-1">{s}</li>
              ))}
            </ul>
          </Modal>
        )}
      </div>
    </AppShell>
  );
}
