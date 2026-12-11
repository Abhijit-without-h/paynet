"use client";

import { EmptyState, LoadingLines, Notice } from "@/components/ui";
import type { MetricsView, StatusCount } from "@/lib/metrics";
import { OpsSection } from "./section";

const msFormat = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 1,
});

const rateFormat = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

const ppsFormat = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 2,
});

/** Backend states that clear as an exception, not as a normal count. */
const EXCEPTION_STATES = new Set(["FAILED", "REVERSED", "UNKNOWN"]);

function formatMs(value: number): string {
  return msFormat.format(value);
}

function formatFailureRate(value: number): string {
  // The contract does not pin the scale. A value at or below 1 reads as a
  // fraction; anything above it is already a percentage.
  const percent = value <= 1 ? value * 100 : value;
  return `${rateFormat.format(percent)}%`;
}

function StatusCounts({ metrics }: { metrics: MetricsView | null }) {
  if (!metrics) {
    return (
      <p className="text-[13px] text-fog-400">
        Status counts are unavailable right now.
      </p>
    );
  }

  if (metrics.counts.length === 0) {
    return (
      <EmptyState title="No payments counted yet">
        Counts appear here after the first simulated transfer.
      </EmptyState>
    );
  }

  const largest = Math.max(...metrics.counts.map((entry) => entry.count));

  return (
    <div>
      <ul
        aria-label="Payments by backend state"
        className="divide-y divide-fog-100/10"
      >
        {metrics.counts.map((entry: StatusCount) => (
          <li key={entry.status} className="py-2">
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words font-mono text-[12px] text-fog-300">
                {entry.status}
              </span>
              <span className="shrink-0 font-mono text-[12px] text-fog-200 tabular-nums">
                {entry.count}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1.5 h-1 w-full overflow-hidden bg-graphite-800"
            >
              <div
                className={
                  EXCEPTION_STATES.has(entry.status)
                    ? "h-full bg-stamp/70"
                    : "h-full bg-fog-100/20"
                }
                style={{
                  width: `${largest > 0 ? (entry.count / largest) * 100 : 0}%`,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-baseline justify-between border-t border-fog-100/10 pt-3">
        <span className="text-[12px] text-fog-400">Total</span>
        <span className="font-mono text-[13px] text-fog-100 tabular-nums">
          {metrics.total}
        </span>
      </div>
    </div>
  );
}

function LatencyFigure({
  label,
  value,
  lead = false,
  className = "",
}: {
  label: string;
  value: number | null;
  lead?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="font-mono text-[11px] text-fog-500">{label}</p>
      <p
        className={`mt-1 font-serif font-medium leading-none tabular-nums ${
          lead
            ? "text-[28px] text-fog-100 sm:text-[34px]"
            : "text-[18px] text-fog-300 sm:text-[24px]"
        }`}
      >
        {value === null ? "—" : formatMs(value)}
        <span className="ml-1 font-sans text-[11px] font-normal text-fog-500">
          ms
        </span>
      </p>
    </div>
  );
}

function Latency({ metrics }: { metrics: MetricsView | null }) {
  if (!metrics) {
    return (
      <p className="text-[13px] text-fog-400">
        Latency figures are unavailable right now.
      </p>
    );
  }

  const hasWindow = metrics.latency !== null && metrics.sampleCount !== null;

  return (
    <div>
      {hasWindow ? (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 sm:items-end">
            <LatencyFigure
              label="p50"
              value={metrics.latency?.p50 ?? null}
              className="order-2 sm:order-1"
            />
            <LatencyFigure
              label="p95"
              value={metrics.latency?.p95 ?? null}
              lead
              className="order-1 col-span-2 sm:order-2 sm:col-span-1"
            />
            <LatencyFigure
              label="p99"
              value={metrics.latency?.p99 ?? null}
              className="order-3"
            />
          </div>
          <p className="mt-4 font-mono text-[11px] text-fog-500">
            n = {metrics.sampleCount},{" "}
            {metrics.sampleLabel ?? "completed payments"}
          </p>
        </>
      ) : (
        <>
          <p className="text-[14px] text-fog-300">No sample window yet</p>
          <p className="mt-1 text-[12px] leading-5 text-fog-500">
            {metrics.latencyNote ?? "No latency figures were reported."}
          </p>
          {metrics.completedDurationMs !== null ? (
            <p className="mt-3 font-mono text-[11px] leading-5 text-fog-400">
              Completed payment duration{" "}
              <span className="text-fog-200 tabular-nums">
                {formatMs(metrics.completedDurationMs)} ms.
              </span>{" "}
              That is one reported duration, not a percentile.
            </p>
          ) : null}
        </>
      )}

      {metrics.failureRate !== null ||
      metrics.paymentsPerSecond !== null ? (
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-fog-100/10 pt-3">
          {metrics.failureRate !== null ? (
            <div>
              <dt className="text-[11px] text-fog-500">Failure rate</dt>
              <dd className="mt-1 font-mono text-[13px] text-fog-200 tabular-nums">
                {formatFailureRate(metrics.failureRate)}
              </dd>
            </div>
          ) : null}
          {metrics.paymentsPerSecond !== null ? (
            <div>
              <dt className="text-[11px] text-fog-500">Payments per second</dt>
              <dd className="mt-1 font-mono text-[13px] text-fog-200 tabular-nums">
                {ppsFormat.format(metrics.paymentsPerSecond)}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}

export function ClearingFigures({
  metrics,
  loading,
  error,
  onReload,
  browserLine,
}: {
  metrics: MetricsView | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
  browserLine: string | null;
}) {
  return (
    <div className="space-y-8">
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

      <OpsSection id="ops-status-counts" title="Status counts">
        {!metrics && loading ? (
          <LoadingLines label="Reading status counts" />
        ) : (
          <StatusCounts metrics={metrics} />
        )}
      </OpsSection>

      <OpsSection id="ops-latency" title="Latency">
        {!metrics && loading ? (
          <LoadingLines label="Reading latency figures" />
        ) : (
          <Latency metrics={metrics} />
        )}
        {browserLine ? (
          <p className="mt-4 border-t border-fog-100/10 pt-3 font-mono text-[11px] leading-5 text-fog-500">
            {browserLine}
          </p>
        ) : null}
      </OpsSection>
    </div>
  );
}
