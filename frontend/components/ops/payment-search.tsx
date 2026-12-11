"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDateTime } from "@/lib/format";
import type { Payment } from "@/lib/types";
import { EmptyState, LoadingLines, Notice } from "@/components/ui";
import { Money } from "@/components/money";
import { PaymentStatus } from "@/components/payment-status";
import { OpsSection } from "./section";

const rowClass =
  "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 py-3 transition-colors sm:min-h-12 sm:grid-cols-[minmax(0,1.7fr)_minmax(0,0.9fr)_minmax(0,0.6fr)_minmax(0,1fr)] sm:items-center sm:gap-4 sm:py-0";

export function PaymentSearch({
  payments,
  loading,
  error,
  onReload,
}: {
  payments: Payment[] | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!payments) return [];
    const needle = query.trim().toLowerCase();
    if (!needle) return payments;
    return payments.filter((payment) =>
      payment.id.toLowerCase().includes(needle),
    );
  }, [payments, query]);

  const meta = payments
    ? query.trim()
      ? `${filtered.length} of ${payments.length}`
      : `${payments.length} loaded`
    : undefined;

  return (
    <OpsSection id="ops-payments" title="Payment search" meta={meta}>
      <div className="max-w-md">
        <label
          htmlFor="payment-id-search"
          className="block text-[12px] text-fog-400"
        >
          Payment id
        </label>
        <input
          id="payment-id-search"
          name="payment_id"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Filter by id"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="mt-1 h-10 w-full rounded-[6px] border border-fog-100/15 bg-graphite-950 px-3 font-mono text-[13px] text-fog-100 transition-colors placeholder:text-fog-500 hover:border-fog-100/25 focus:border-fog-200"
        />
        <p className="mt-1.5 text-[11px] leading-4 text-fog-500">
          Filters the list already loaded in this browser. Payment ids match as
          substrings.
        </p>
      </div>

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

      {!payments && loading ? (
        <div className="mt-5">
          <LoadingLines label="Reading the payment list" />
        </div>
      ) : null}

      {payments && payments.length === 0 ? (
        <div className="mt-5">
          <EmptyState title="No payments yet">
            Simulated payments appear here after a customer sends one.
          </EmptyState>
        </div>
      ) : null}

      {payments && payments.length > 0 && filtered.length === 0 ? (
        <div className="mt-5">
          <EmptyState title="No payment matches that id">
            No loaded payment id contains{" "}
            <span className="font-mono text-fog-300">{query.trim()}</span>.
          </EmptyState>
        </div>
      ) : null}

      {filtered.length > 0 ? (
        <div className="mt-5">
          <div
            aria-hidden="true"
            className="hidden grid-cols-[minmax(0,1.7fr)_minmax(0,0.9fr)_minmax(0,0.6fr)_minmax(0,1fr)] gap-4 border-b border-fog-100/10 pb-2 sm:grid"
          >
            <span className="text-[11px] text-fog-500">Payment id</span>
            <span className="text-[11px] text-fog-500">Created</span>
            <span className="text-right text-[11px] text-fog-500">Amount</span>
            <span className="text-[11px] text-fog-500">Status</span>
          </div>
          <ul className="divide-y divide-fog-100/10">
            {filtered.map((payment, index) => {
              const content = (
                <>
                  <span className="min-w-0">
                    <span className="block break-all font-mono text-[12px] text-fog-100">
                      {payment.id || "No id"}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11px] text-fog-500 sm:hidden">
                      <span>{formatDateTime(payment.created_at)}</span>
                      <PaymentStatus status={payment.status} withState />
                    </span>
                  </span>
                  <span className="hidden truncate text-[12px] text-fog-400 sm:block">
                    {formatDateTime(payment.created_at)}
                  </span>
                  <span className="text-right font-mono text-[12px] text-fog-100 tabular-nums">
                    <Money paise={payment.amount_paise} />
                  </span>
                  <span className="hidden sm:block">
                    <PaymentStatus status={payment.status} withState />
                  </span>
                </>
              );

              return (
                <li key={payment.id || index}>
                  {payment.id ? (
                    <Link
                      href={`/payments?id=${encodeURIComponent(payment.id)}`}
                      className={`${rowClass} hover:bg-graphite-900`}
                    >
                      {content}
                    </Link>
                  ) : (
                    <div className={rowClass}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </OpsSection>
  );
}
