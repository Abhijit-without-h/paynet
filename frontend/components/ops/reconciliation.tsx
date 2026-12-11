"use client";

import Link from "next/link";
import { isRecord } from "@/lib/types";
import { LoadingLines, Notice } from "@/components/ui";
import { Money } from "@/components/money";
import { OpsSection } from "./section";

interface ReconciliationAmount {
  key: string;
  paise: number;
}

interface ReconciliationIssue {
  kind: string;
  bankSchema: string | null;
  accountId: string | null;
  paymentId: string | null;
  amounts: ReconciliationAmount[];
}

interface ReconciliationView {
  ok: boolean | null;
  issues: ReconciliationIssue[];
}

function asIssue(row: Record<string, unknown>): ReconciliationIssue {
  const amounts: ReconciliationAmount[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (key.endsWith("_paise") && typeof value === "number") {
      amounts.push({ key, paise: value });
    }
  }
  return {
    kind: typeof row.kind === "string" ? row.kind : "unknown_issue",
    bankSchema:
      typeof row.bank_schema === "string" ? row.bank_schema : null,
    accountId: typeof row.account_id === "string" ? row.account_id : null,
    paymentId: typeof row.payment_id === "string" ? row.payment_id : null,
    amounts,
  };
}

function asReconciliation(raw: unknown): ReconciliationView {
  const outer = isRecord(raw) ? raw : {};
  const row = isRecord(outer.reconciliation) ? outer.reconciliation : outer;
  const issues = Array.isArray(row.issues)
    ? row.issues.filter(isRecord).map(asIssue)
    : [];
  return {
    ok: typeof row.ok === "boolean" ? row.ok : null,
    issues,
  };
}

export function Reconciliation({
  raw,
  loading,
  error,
  onReload,
}: {
  raw: unknown;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}) {
  const data = raw === null ? null : asReconciliation(raw);
  const issues = data?.issues ?? [];

  return (
    <OpsSection
      id="ops-reconciliation"
      title="Reconciliation"
      meta={
        data
          ? issues.length === 0
            ? "no issues"
            : `${issues.length} ${issues.length === 1 ? "issue" : "issues"}`
          : undefined
      }
    >
      {error ? (
        <div className="space-y-3">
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

      {!data && loading ? (
        <LoadingLines label="Checking the ledger" />
      ) : null}

      {data && issues.length === 0 && data.ok === true ? (
        <div className="border border-fog-100/10 bg-graphite-900 px-5 py-4">
          <p className="text-[14px] text-fog-200">Ledger agrees with balances</p>
          <p className="mt-1 text-[12px] leading-5 text-fog-500">
            Reported by the backend. This page never repairs an imbalance.
          </p>
        </div>
      ) : null}

      {data && issues.length === 0 && data.ok === false ? (
        <Notice tone="error" role="alert">
          Reconciliation did not pass, and the backend sent no issue detail.
        </Notice>
      ) : null}

      {data && issues.length === 0 && data.ok === null ? (
        <p className="text-[13px] text-fog-400">
          The backend sent no reconciliation verdict.
        </p>
      ) : null}

      {!data && !loading && !error ? (
        <p className="text-[13px] text-fog-400">
          The backend returned no reconciliation data.
        </p>
      ) : null}

      {issues.length > 0 ? (
        <ul className="divide-y divide-fog-100/10">
          {issues.map((issue, index) => (
            <li
              key={`${issue.kind}-${issue.paymentId ?? issue.accountId ?? index}`}
              className="py-4"
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="break-words font-mono text-[12px] text-fog-100">
                  {issue.kind}
                </span>
                {issue.bankSchema ? (
                  <span className="font-mono text-[11px] text-fog-500">
                    {issue.bankSchema}
                  </span>
                ) : null}
              </div>

              <div className="mt-2 space-y-1">
                {issue.accountId ? (
                  <p className="text-[11px] leading-5 text-fog-500">
                    account{" "}
                    <span className="break-all font-mono text-[12px] text-fog-200">
                      {issue.accountId}
                    </span>
                  </p>
                ) : null}
                {issue.paymentId ? (
                  <p className="text-[11px] leading-5 text-fog-500">
                    payment{" "}
                    <Link
                      href={`/payments?id=${encodeURIComponent(issue.paymentId)}`}
                      className="break-all rounded-[2px] font-mono text-[12px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
                    >
                      {issue.paymentId}
                    </Link>
                  </p>
                ) : null}
                {issue.amounts.map((amount) => (
                  <p
                    key={amount.key}
                    className="flex flex-wrap items-baseline gap-x-2 text-[11px] leading-5 text-fog-500"
                  >
                    <span className="font-mono">{amount.key}</span>
                    <Money
                      paise={amount.paise}
                      className="font-mono text-[12px] text-fog-200 tabular-nums"
                    />
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </OpsSection>
  );
}
