"use client";

import { useEffect, useState } from "react";
import { api, errorLine } from "@/lib/api";
import { isRecord, type Bank } from "@/lib/types";
import { LoadingLines, Notice, EmptyState } from "@/components/ui";
import { OpsSection } from "./section";

const MODE_VALUES = [
  "ok",
  "reject",
  "timeout_before",
  "timeout_after",
  "unavailable",
] as const;

const MODE_LABELS: Record<(typeof MODE_VALUES)[number], string> = {
  ok: "ok",
  reject: "reject",
  timeout_before: "timeout before",
  timeout_after: "timeout after",
  unavailable: "unavailable",
};

interface Draft {
  mode: string;
  delay: string;
}

const inputClass =
  "mt-1 h-10 w-full rounded-[6px] border border-fog-100/15 bg-graphite-950 px-3 text-[13px] text-fog-100 transition-colors placeholder:text-fog-500 hover:border-fog-100/25 focus:border-fog-200 disabled:opacity-60";

function mergeSavedBank(
  raw: unknown,
  fallback: Bank,
  patch: { sim_mode: string; sim_delay_ms: number },
): Bank {
  const source = isRecord(raw) && isRecord(raw.bank) ? raw.bank : raw;
  if (!isRecord(source) || typeof source.id !== "string") {
    // The server answered 2xx with no bank body. The acknowledged request is
    // the only saved state; nothing is guessed beyond it.
    return { ...fallback, ...patch };
  }
  return {
    ...fallback,
    code: typeof source.code === "string" ? source.code : fallback.code,
    display_name:
      typeof source.display_name === "string"
        ? source.display_name
        : fallback.display_name,
    enabled:
      typeof source.enabled === "boolean" ? source.enabled : fallback.enabled,
    sim_mode:
      typeof source.sim_mode === "string"
        ? source.sim_mode
        : typeof source.mode === "string"
          ? source.mode
          : patch.sim_mode,
    sim_delay_ms:
      typeof source.sim_delay_ms === "number"
        ? source.sim_delay_ms
        : typeof source.delay_ms === "number"
          ? source.delay_ms
          : patch.sim_delay_ms,
  };
}

export function SimControls({
  banks,
  loading,
  error,
  onReload,
  onBankUpdated,
}: {
  banks: Bank[] | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onBankUpdated: (bank: Bank) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string | null>>({});
  const [saved, setSaved] = useState<Record<string, string | null>>({});

  useEffect(() => {
    if (!banks) return;
    setDrafts((previous) => {
      const next = { ...previous };
      for (const bank of banks) {
        if (next[bank.id]) continue;
        const mode = MODE_VALUES.includes(
          (bank.sim_mode ?? "") as (typeof MODE_VALUES)[number],
        )
          ? (bank.sim_mode as string)
          : "ok";
        next[bank.id] = {
          mode,
          delay: String(
            typeof bank.sim_delay_ms === "number" ? bank.sim_delay_ms : 0,
          ),
        };
      }
      return next;
    });
  }, [banks]);

  function updateDraft(id: string, patch: Partial<Draft>) {
    setDrafts((previous) => ({
      ...previous,
      [id]: { ...(previous[id] ?? { mode: "ok", delay: "0" }), ...patch },
    }));
    setSaved((previous) => ({ ...previous, [id]: null }));
    setRowErrors((previous) => ({ ...previous, [id]: null }));
  }

  async function save(bank: Bank) {
    if (!bank.id) {
      setRowErrors((previous) => ({
        ...previous,
        [bank.id]: "This bank row has no id, so it cannot be saved.",
      }));
      return;
    }
    if (saving[bank.id]) return;
    const draft = drafts[bank.id] ?? { mode: "ok", delay: "0" };
    if (!/^\d+$/.test(draft.delay.trim())) {
      setRowErrors((previous) => ({
        ...previous,
        [bank.id]: "Delay must be a whole number of milliseconds.",
      }));
      return;
    }
    const delayMs = Number(draft.delay);
    if (delayMs < 0 || delayMs > 60000) {
      setRowErrors((previous) => ({
        ...previous,
        [bank.id]: "Delay must be between 0 and 60000 ms.",
      }));
      return;
    }

    setSaving((previous) => ({ ...previous, [bank.id]: true }));
    setRowErrors((previous) => ({ ...previous, [bank.id]: null }));
    setSaved((previous) => ({ ...previous, [bank.id]: null }));

    try {
      const raw = await api<unknown>(
        `/api/v1/admin/banks/${encodeURIComponent(bank.id)}/simulation-config`,
        {
          method: "POST",
          body: JSON.stringify({ delay_ms: delayMs, mode: draft.mode }),
        },
      );
      const next = mergeSavedBank(raw, bank, {
        sim_mode: draft.mode,
        sim_delay_ms: delayMs,
      });
      onBankUpdated(next);
      setDrafts((previous) => ({
        ...previous,
        [bank.id]: {
          mode: next.sim_mode ?? draft.mode,
          delay: String(next.sim_delay_ms ?? delayMs),
        },
      }));
      setSaved((previous) => ({ ...previous, [bank.id]: "Saved" }));
    } catch (caught) {
      setRowErrors((previous) => ({
        ...previous,
        [bank.id]: errorLine(caught),
      }));
    } finally {
      setSaving((previous) => ({ ...previous, [bank.id]: false }));
    }
  }

  return (
    <OpsSection
      id="ops-banks"
      title="Bank simulators"
      meta={
        banks
          ? `${banks.length} ${banks.length === 1 ? "bank" : "banks"}`
          : undefined
      }
    >
      <p className="text-[12px] leading-5 text-fog-500">
        Delay and mode apply to one simulated bank. Use whole milliseconds, 0
        to 60000.
      </p>

      {error ? (
        <div className="mt-4 space-y-3">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
          <button
            type="button"
            onClick={onReload}
            className="rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
          >
            Try again
          </button>
        </div>
      ) : null}

      {!banks && loading ? (
        <div className="mt-4">
          <LoadingLines label="Reading the bank simulators" />
        </div>
      ) : null}

      {banks && banks.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="No banks returned">
            The admin bank list is empty. Nothing can be configured here.
          </EmptyState>
        </div>
      ) : null}

      {banks && banks.length > 0 ? (
        <div className="divide-y divide-fog-100/10">
          {banks.map((bank, index) => {
            const draft = drafts[bank.id] ?? { mode: "ok", delay: "0" };
            const isSaving = Boolean(saving[bank.id]);
            const rowError = rowErrors[bank.id];
            const rowSaved = saved[bank.id];
            const modeId = `bank-mode-${index}`;
            const delayId = `bank-delay-${index}`;
            const reportedMode = bank.sim_mode ?? "not reported";
            const reportedDelay =
              typeof bank.sim_delay_ms === "number"
                ? `${bank.sim_delay_ms} ms`
                : "not reported";
            const enabledText =
              bank.enabled === true
                ? "enabled"
                : bank.enabled === false
                  ? "disabled"
                  : "enabled state not reported";

            return (
              <div
                key={bank.id || `${bank.code}-${index}`}
                className="py-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p className="text-[14px] text-fog-100">
                      {bank.display_name}
                    </p>
                    <span className="font-mono text-[11px] text-fog-500">
                      {bank.code || "no code"}
                    </span>
                    <span className="text-[11px] text-fog-500">
                      {enabledText}
                    </span>
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-fog-400">
                    mode {reportedMode}
                    <span aria-hidden="true" className="text-fog-500">
                      {" · "}
                    </span>
                    delay {reportedDelay}
                  </p>
                </div>

                <form
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    void save(bank);
                  }}
                  className="mt-3 min-w-0 sm:max-w-md"
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_112px_auto] sm:items-end">
                    <div className="col-span-2 sm:col-span-1">
                      <label
                        htmlFor={modeId}
                        className="block text-[11px] text-fog-500"
                      >
                        Mode
                      </label>
                      <select
                        id={modeId}
                        name="mode"
                        value={draft.mode}
                        disabled={isSaving}
                        onChange={(event) =>
                          updateDraft(bank.id, { mode: event.target.value })
                        }
                        className={`${inputClass} pay-select`}
                      >
                        {MODE_VALUES.map((value) => (
                          <option key={value} value={value}>
                            {MODE_LABELS[value]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor={delayId}
                        className="block text-[11px] text-fog-500"
                      >
                        Delay, ms
                      </label>
                      <input
                        id={delayId}
                        name="delay_ms"
                        type="number"
                        min={0}
                        max={60000}
                        step={1}
                        inputMode="numeric"
                        value={draft.delay}
                        disabled={isSaving}
                        onChange={(event) =>
                          updateDraft(bank.id, { delay: event.target.value })
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="h-10 self-end rounded-[6px] border border-fog-100/15 px-4 text-[13px] text-fog-200 transition-colors hover:border-fog-100/30 hover:bg-graphite-900 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSaving ? "Saving" : "Save"}
                    </button>
                  </div>

                  {rowError ? (
                    <p
                      role="alert"
                      className="mt-2 text-[12px] leading-5 text-stamp-light"
                    >
                      {rowError}
                    </p>
                  ) : rowSaved ? (
                    <p role="status" className="mt-2 text-[11px] text-fog-500">
                      {rowSaved}
                    </p>
                  ) : null}
                </form>
              </div>
            );
          })}
        </div>
      ) : null}
    </OpsSection>
  );
}
