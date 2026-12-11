// Step 3 · Settings: F13 default, F14 energy breakdown not available (FR-23 to FR-27).
import { Bus, CheckCircle2, ChevronDown, Info, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { applyVehicle, patchSetup, saveVehicle, useSetup } from "../app/setupStore";
import { useApp } from "../app/store";
import { db } from "../core/db";
import type { SavedDbc, Vehicle } from "../core/model";
import { EFF_ROLE_LABEL, EFF_ROLES, EFF_COUNTERS, RESAMPLE_STEPS_MS, type EffRole } from "../engine/config";
import { loadDbc } from "../engine/dbc";
import { estimate, fmtDuration, fmtMb, fmtMs } from "../engine/estimate";
import { mapRoles, type RoleMapping } from "../engine/roles";
import { fmtDateRange } from "../ui/format";
import { Badge, FlowLayout, Modal, btn, btnPrimary, card, input } from "../ui/kit";

export function defaultName(folder: string | undefined, first?: string, last?: string): string {
  const range = first && last ? fmtDateRange(first, last) : "";
  const top = folder && folder !== "(files)" ? folder.split("/").filter(Boolean)[0] : "";
  return [top || "Analysis", range].filter(Boolean).join(" · ");
}

export default function Settings() {
  const { setup, vehicles, dbc, estimate: est, catalog } = useSetup();
  const logs = useApp((s) => s.intake.logs);
  const navigate = useNavigate();
  const [newVehicle, setNewVehicle] = useState(false);
  const [editCap, setEditCap] = useState(false);
  const [advanced, setAdvanced] = useState(false);

  useEffect(() => {
    if (!setup.name && logs) patchSetup({ name: defaultName(logs.folders[0]?.folder, logs.days[0]?.date, logs.days.at(-1)?.date) });
  }, [logs, setup.name]);

  if (!catalog.length) return <Navigate to="/new/files" replace />;

  const capOk = Number.isFinite(setup.vehicle.capacityKwh) && setup.vehicle.capacityKwh > 0;
  const nameOk = setup.name.trim().length > 0;
  const cost = (ms: number) => (est ? estimate({ ...est.input, resampleMs: ms }) : null);
  const days = logs?.days.length ?? 0;
  const detail = setup.resampleMs === 0 ? "standard" : setup.resampleMs === 100 ? "high" : "custom";

  const options = [
    { id: "standard", title: "Standard · 1 s", ms: 0, note: "Recommended", path: "M2 16 C 20 14, 40 10, 60 11 S 100 6, 118 8" },
    { id: "high", title: "High detail · 100 ms", ms: 100, note: "", path: "M2 14 L 14 6 L 22 15 L 34 4 L 46 13 L 58 5 L 70 14 L 84 3 L 96 12 L 106 6 L 118 10" },
  ];

  return (
    <FlowLayout
      step={3}
      back="/new/signals"
      action="Continue"
      blocker={!nameOk ? "Enter an analysis name" : !capOk ? "Enter a battery capacity above 0" : null}
      onAction={() => navigate("/new/review")}
      main={
        <div className="mx-auto flex max-w-[860px] flex-col gap-8">
          <h1 className="text-2xl font-bold tracking-[-0.4px]">Settings</h1>
          <label className="block max-w-md">
            <span className="text-sm font-medium">Analysis name</span>
            <input className={`${input} mt-1`} value={setup.name} onChange={(e) => patchSetup({ name: e.target.value })} />
            {!nameOk && <span className="mt-1 block text-xs text-danger">The name is required.</span>}
          </label>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Vehicle</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
              {vehicles.map((v) => {
                const on = setup.vehicle.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => applyVehicle(v)}
                    className={`rounded-card border p-4 text-left ${on ? "border-accent bg-tint" : "border-line bg-surface hover:bg-subtle"}`}
                  >
                    <span className="flex justify-between text-accent">
                      <Bus size={18} aria-hidden="true" />
                      {on && <CheckCircle2 size={16} aria-hidden="true" />}
                    </span>
                    <span className="mt-2 block font-medium">{v.name}</span>
                    <span className="text-sm text-ink-2">{v.capacityKwh} kWh</span>
                  </button>
                );
              })}
              <button type="button" onClick={() => setNewVehicle(true)} className="grid min-h-[104px] place-items-center rounded-card border border-dashed border-line text-sm text-ink-2 hover:bg-subtle">
                <span className="flex flex-col items-center gap-1">
                  <Plus size={18} aria-hidden="true" /> New vehicle
                </span>
              </button>
            </div>
            <p className="mt-2 flex items-center gap-2 text-sm text-ink-2">
              Battery capacity{" "}
              {editCap || !setup.vehicle.id ? (
                <input
                  type="number"
                  min={0}
                  step="any"
                  aria-label="Battery capacity in kWh"
                  className={`${input} w-28`}
                  value={Number.isFinite(setup.vehicle.capacityKwh) ? setup.vehicle.capacityKwh : ""}
                  onChange={(e) => patchSetup({ vehicle: { ...setup.vehicle, capacityKwh: e.target.value === "" ? NaN : Number(e.target.value) } })}
                />
              ) : (
                <strong className="font-medium text-ink">{setup.vehicle.capacityKwh}</strong>
              )}{" "}
              kWh
              {setup.vehicle.id && !editCap && (
                <button type="button" className="text-primary hover:underline" onClick={() => setEditCap(true)}>
                  Edit
                </button>
              )}
            </p>
            {!capOk && <p className="mt-1 text-xs text-danger">Enter a number above 0. It is used for SOC-based energy.</p>}
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Detail level</h2>
            <div className="grid grid-cols-3 gap-3">
              {options.map((o) => {
                const c = cost(o.ms);
                const on = detail === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => patchSetup({ resampleMs: o.ms, maxDays: null })}
                    className={`rounded-card border p-4 text-left ${on ? "border-accent bg-tint" : "border-line bg-surface hover:bg-subtle"}`}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-medium">
                      {o.title} {o.note && <Badge tone="info">{o.note}</Badge>}
                    </span>
                    <svg viewBox="0 0 120 18" className="my-3 h-5 w-full" aria-hidden="true">
                      <path d={o.path} fill="none" stroke="#2F6BFF" strokeWidth="1.5" />
                    </svg>
                    {c && (
                      <span className={`text-xs ${c.level === "bad" ? "text-danger" : "text-ink-2"}`}>
                        ≈ {fmtMb(c.memMb)} · {c.level === "bad" ? `too large for ${days} day${days > 1 ? "s" : ""}` : `≈ ${fmtDuration(c.secs)}`}
                      </span>
                    )}
                  </button>
                );
              })}
              <div className={`rounded-card border p-4 ${detail === "custom" ? "border-accent bg-tint" : "border-line bg-surface"}`}>
                <span className="text-sm font-medium">Custom</span>
                <select
                  aria-label="Custom time resolution"
                  className={`${input} mt-3`}
                  value={detail === "custom" ? setup.resampleMs : ""}
                  onChange={(e) => patchSetup({ resampleMs: Number(e.target.value), maxDays: null })}
                >
                  <option value="" disabled>
                    Choose…
                  </option>
                  <optgroup label="Sub-second (more rows, memory, and file size)">
                    {RESAMPLE_STEPS_MS.filter((x) => x < 1000).map((x) => (
                      <option key={x} value={x}>
                        {fmtMs(x)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Seconds">
                    {RESAMPLE_STEPS_MS.filter((x) => x >= 1000).map((x) => (
                      <option key={x} value={x}>
                        {fmtMs(x)}
                      </option>
                    ))}
                  </optgroup>
                </select>
                {detail === "custom" && cost(setup.resampleMs) && (
                  <span className={`mt-2 block text-xs ${cost(setup.resampleMs)!.level === "bad" ? "text-danger" : "text-ink-2"}`}>
                    ≈ {fmtMb(cost(setup.resampleMs)!.memMb)}
                  </span>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs text-ink-2">Summary values and efficiency always use every frame. Detail level only changes time-series charts and exports.</p>
          </section>

          <section className={card}>
            <Switch
              label="Calculate efficiency (km/kWh)"
              checked={setup.doEff}
              disabled={!dbc?.efficiencyReady}
              reason={dbc?.efficiencyReady ? "" : "Not available: the DBC is missing a speed, SOC, voltage, or current signal."}
              onChange={(v) => patchSetup({ doEff: v, doBreakdown: v && setup.doBreakdown })}
            />
            <Switch
              label="Energy breakdown (motor vs accessories, running hours)"
              checked={setup.doBreakdown && setup.doEff}
              disabled={!dbc?.breakdownAvailable || !setup.doEff}
              reason={!dbc?.breakdownAvailable ? `Not available: ${dbc?.breakdownReason || "missing signals."}` : !setup.doEff ? "Turn on efficiency first." : ""}
              onChange={(v) => patchSetup({ doBreakdown: v })}
            />
            <Switch
              label="Split report by day"
              hint={days > 1 ? `Your data covers ${days} days: ${days} daily reports and 1 all-days summary.` : "Your data covers 1 day."}
              checked={setup.splitByDay}
              onChange={(v) => patchSetup({ splitByDay: v })}
            />
          </section>

          <section className={card}>
            <button type="button" className="flex w-full items-center justify-between font-medium" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
              Advanced <ChevronDown size={18} className={advanced ? "rotate-180" : ""} aria-hidden="true" />
            </button>
            {advanced && (
              <div className="mt-4">
                <Switch
                  label="Keep raw frames for raw data export"
                  hint={`Every frame at its original timestamp. Uses browser storage (≈ ${est ? fmtMb((est.input.framesPerFile * est.files * (est.nsig + 2) * 8) / 2 ** 20) : "?"}).`}
                  checked={setup.keepRaw}
                  onChange={(v) => patchSetup({ keepRaw: v })}
                />
                <Switch label="Skip charts for constant signals" checked={setup.skipConstCharts} onChange={(v) => patchSetup({ skipConstCharts: v })} />
              </div>
            )}
          </section>
          {newVehicle && <NewVehicle onClose={() => setNewVehicle(false)} dbcSha={dbc?.sha256} dbcName={dbc?.fileName} />}
        </div>
      }
      panel={
        <div className="flex flex-col gap-4 text-sm">
          <h2 className="text-lg font-semibold">Summary</h2>
          <dl className="flex flex-col gap-2">
            {[
              ["Vehicle", `${setup.vehicle.name} · ${capOk ? setup.vehicle.capacityKwh : "?"} kWh`],
              ["Detail", setup.resampleMs ? fmtMs(setup.resampleMs) : "Standard · 1 s"],
              ["Report", setup.splitByDay ? "Split by day" : "One report"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="text-ink-2">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          {est && (
            <p className={`flex items-center gap-2 rounded-lg px-3 py-2 ${est.level === "bad" ? "bg-danger-tint text-danger" : "bg-success-tint text-success-text"}`}>
              <Info size={15} aria-hidden="true" /> ≈ {fmtMb(est.memMb)} · ≈ {fmtDuration(est.secs)}
            </p>
          )}
        </div>
      }
    />
  );
}

export function Switch(p: { label: string; hint?: string; reason?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="border-b border-line py-3 last:border-0">
      <label className={`flex items-center justify-between gap-4 ${p.disabled ? "opacity-60" : "cursor-pointer"}`}>
        <span className="text-sm">{p.label}</span>
        <input
          type="checkbox"
          role="switch"
          checked={p.checked && !p.disabled}
          disabled={p.disabled}
          onChange={(e) => p.onChange(e.target.checked)}
          className="h-5 w-9 accent-[var(--color-primary)]"
        />
      </label>
      {p.hint && <p className="mt-1 text-xs text-ink-2">{p.hint}</p>}
      {p.reason && (
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-2">
          <Info size={12} aria-hidden="true" /> {p.reason}
        </p>
      )}
    </div>
  );
}

const ROLE_KEYS = [...Object.keys(EFF_ROLES), ...Object.keys(EFF_COUNTERS)] as EffRole[];

export function NewVehicle({ onClose, dbcSha, dbcName, edit, onDelete }: { onClose: () => void; dbcSha?: string; dbcName?: string; edit?: Vehicle; onDelete?: () => void }) {
  const { templates, dbc: activeDbc, catalog } = useSetup();
  const [name, setName] = useState(edit?.name ?? "");
  const [type, setType] = useState(edit?.type ?? "City bus");
  const [notes, setNotes] = useState(edit?.notes ?? "");
  const [cap, setCap] = useState(edit ? String(edit.capacityKwh) : "");
  const [sign, setSign] = useState<1 | -1>(edit?.currentSign ?? 1);
  const [selDbcSha, setSelDbcSha] = useState(edit?.dbcSha ?? dbcSha ?? "");
  const [templateId, setTemplateId] = useState(edit?.templateId ?? "");
  const [overrides, setOverrides] = useState<Partial<Record<EffRole, string>>>(edit?.roleOverrides ?? {});
  const [savedDbcs, setSavedDbcs] = useState<SavedDbc[]>([]);

  useEffect(() => {
    void (async () => {
      const all = await (await db()).getAll("dbcs");
      setSavedDbcs(all.sort((a, b) => b.savedAt - a.savedAt));
    })();
  }, []);

  const dbcInfo = useMemo<{ sigNames: string[]; roles: RoleMapping } | null>(() => {
    if (!selDbcSha) return null;
    if (activeDbc && activeDbc.sha256 === selDbcSha && catalog.length) {
      return {
        sigNames: catalog.filter((s) => !s.problem).map((s) => s.name),
        roles: {
          roles: activeDbc.roles,
          efficiencyReady: activeDbc.efficiencyReady,
          missing: activeDbc.missingRoles,
          vxiAvailable: activeDbc.vxiAvailable,
          breakdownAvailable: activeDbc.breakdownAvailable,
          breakdownReason: activeDbc.breakdownReason,
        },
      };
    }
    const found = savedDbcs.find((x) => x.sha256 === selDbcSha);
    if (!found) return null;
    try {
      const parsed = loadDbc(new Uint8Array(found.bytes), found.fileName);
      return {
        sigNames: [...parsed.sigs.values()].filter((s) => !s.problem).map((s) => s.name).sort(),
        roles: mapRoles(parsed),
      };
    } catch {
      return null;
    }
  }, [selDbcSha, savedDbcs, activeDbc, catalog]);

  const selDbcName = savedDbcs.find((x) => x.sha256 === selDbcSha)?.fileName ?? (selDbcSha && selDbcSha === (edit?.dbcSha ?? dbcSha) ? (edit?.dbcName ?? dbcName) : undefined);
  const capN = Number(cap);
  const ok = name.trim() && Number.isFinite(capN) && capN > 0;
  return (
    <Modal
      title={edit ? "Edit vehicle" : "New vehicle"}
      sub="Saved in this browser."
      width={640}
      onClose={onClose}
      footer={
        <>
          {onDelete && (
            <button type="button" className="mr-auto text-sm text-danger hover:underline" onClick={onDelete}>
              Delete vehicle
            </button>
          )}
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btnPrimary}
            disabled={!ok}
            onClick={async () => {
              const cleanOverrides = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v && v.trim())) as Partial<Record<EffRole, string>>;
              const v: Vehicle = {
                id: edit?.id ?? crypto.randomUUID(),
                name: name.trim(),
                type,
                notes: notes.trim(),
                capacityKwh: capN,
                dbcSha: selDbcSha || undefined,
                dbcName: selDbcName,
                templateId: templateId || undefined,
                currentSign: sign,
                roleOverrides: cleanOverrides,
                createdAt: edit?.createdAt ?? Date.now(),
              };
              await saveVehicle(v);
              if (!edit) applyVehicle(v);
              onClose();
            }}
          >
            Save vehicle
          </button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="text-sm font-medium">Vehicle name</span>
            <input className={`${input} mt-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 8 m e-bus" />
          </label>
          <label>
            <span className="text-sm font-medium">Vehicle type</span>
            <input className={`${input} mt-1`} value={type} onChange={(e) => setType(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="text-sm font-medium">Battery capacity (kWh)</span>
            <input type="number" min={0} step="any" className={`${input} mt-1`} value={cap} onChange={(e) => setCap(e.target.value)} />
            <span className="mt-1 block text-xs text-ink-2">Used for SOC-based energy.</span>
            {cap !== "" && !(capN > 0) && <span className="mt-1 block text-xs text-danger">Enter a number above 0.</span>}
          </label>
          <fieldset>
            <legend className="text-sm font-medium">Current sign</legend>
            <div className="mt-1 flex gap-2">
              {([[1, "Positive = discharge"], [-1, "Positive = charge"]] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={sign === v} onClick={() => setSign(v)} className={`${btn} flex-1 ${sign === v ? "border-accent bg-tint text-primary" : ""}`}>
                  {l}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="text-sm font-medium">Default DBC</span>
            <select className={`${input} mt-1`} value={selDbcSha} onChange={(e) => setSelDbcSha(e.target.value)}>
              <option value="">None</option>
              {savedDbcs.map((d) => (
                <option key={d.sha256} value={d.sha256}>{d.fileName}</option>
              ))}
              {selDbcSha && !savedDbcs.some((d) => d.sha256 === selDbcSha) && selDbcName && (
                <option value={selDbcSha}>{selDbcName}</option>
              )}
            </select>
          </label>
          <label>
            <span className="text-sm font-medium">Default signal template</span>
            <select className={`${input} mt-1`} value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Default (Efficiency report)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span className="text-sm font-medium">Notes</span>
          <textarea rows={2} className={`${input} mt-1`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional vehicle notes" />
        </label>
        <div className="rounded-lg border border-line p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-medium">Efficiency signal mapping</span>
            {dbcInfo && (
              <span className={`text-xs ${dbcInfo.roles.breakdownAvailable ? "text-success-text" : "text-ink-2"}`}>
                {dbcInfo.roles.breakdownAvailable ? "Energy breakdown: available" : `Energy breakdown: ${dbcInfo.roles.breakdownReason || "not available"}`}
              </span>
            )}
          </div>
          <div className="grid gap-2">
            {ROLE_KEYS.map((role) => {
              const autoName = dbcInfo?.roles.roles[role];
              const cur = overrides[role] ?? "";
              return (
                <label key={role} className="grid grid-cols-[130px_1fr] items-center gap-2 text-xs">
                  <span className="text-ink-2">{EFF_ROLE_LABEL[role]}</span>
                  {dbcInfo ? (
                    <select
                      className={`${input} py-1 text-xs`}
                      value={cur}
                      onChange={(e) => setOverrides({ ...overrides, [role]: e.target.value || undefined })}
                    >
                      <option value="">{autoName ? `Auto (${autoName})` : "Auto (not found)"}</option>
                      {dbcInfo.sigNames.map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={`${input} py-1 font-mono text-xs`}
                      value={cur}
                      placeholder="Auto-detect from DBC"
                      onChange={(e) => setOverrides({ ...overrides, [role]: e.target.value || undefined })}
                    />
                  )}
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
