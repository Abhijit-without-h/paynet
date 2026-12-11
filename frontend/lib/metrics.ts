import { isRecord } from "@/lib/types";

export interface StatusCount {
  status: string;
  count: number;
}

export interface LatencyFigures {
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export interface MetricsView {
  counts: StatusCount[];
  total: number;
  /** Shown only when both percentiles and a sample count are present. */
  latency: LatencyFigures | null;
  sampleCount: number | null;
  sampleLabel: string | null;
  /** Why percentiles are absent, when they are. */
  latencyNote: string | null;
  completedDurationMs: number | null;
  failureRate: number | null;
  paymentsPerSecond: number | null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const COUNT_KEYS = [
  "counts_by_status",
  "status_counts",
  "by_status",
  "counts",
] as const;

function readCounts(root: Record<string, unknown>): StatusCount[] {
  const counts: StatusCount[] = [];

  for (const key of COUNT_KEYS) {
    const value = root[key];

    if (isRecord(value)) {
      for (const [status, raw] of Object.entries(value)) {
        const nested = isRecord(raw) ? asNumber(raw.count) : null;
        const count = asNumber(raw) ?? nested;
        if (count !== null) counts.push({ status, count });
      }
      if (counts.length > 0) break;
    }

    if (Array.isArray(value)) {
      for (const entry of value) {
        if (!isRecord(entry)) continue;
        const status =
          typeof entry.status === "string"
            ? entry.status
            : typeof entry.state === "string"
              ? entry.state
              : null;
        const count = asNumber(entry.count);
        if (status && count !== null) counts.push({ status, count });
      }
      if (counts.length > 0) break;
    }
  }

  return counts.sort(
    (a, b) => b.count - a.count || a.status.localeCompare(b.status),
  );
}

function readSampleCount(root: Record<string, unknown>): number | null {
  const direct = asNumber(root.sample_count);
  if (direct !== null) return direct;

  const samples = root.samples;
  if (Array.isArray(samples)) return samples.length;
  const sampleNumber = asNumber(samples);
  if (sampleNumber !== null) return sampleNumber;

  const count = asNumber(root.count);
  if (count !== null) return count;

  if (isRecord(root.window)) {
    const nested =
      asNumber(root.window.sample_count) ??
      (Array.isArray(root.window.samples)
        ? root.window.samples.length
        : asNumber(root.window.samples)) ??
      asNumber(root.window.count);
    if (nested !== null) return nested;
  }

  return null;
}

function readSampleLabel(root: Record<string, unknown>): string | null {
  if (!isRecord(root.window)) return null;
  for (const key of ["label", "description", "scope", "kind"]) {
    const value = root.window[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim().replace(/_/g, " ");
    }
  }
  return null;
}

function percentileValue(
  source: Record<string, unknown>,
  base: "p50" | "p95" | "p99",
): number | null {
  for (const key of [base, `${base}_ms`]) {
    const value = source[key];
    const direct = asNumber(value);
    if (direct !== null) return direct;
    if (isRecord(value)) {
      const nested = asNumber(value.ms) ?? asNumber(value.value);
      if (nested !== null) return nested;
    }
  }
  return null;
}

const LATENCY_KEYS = ["latency_ms", "latency", "percentiles", "durations"];

function readLatency(root: Record<string, unknown>): LatencyFigures | null {
  const sources: Array<Record<string, unknown>> = [];
  for (const key of LATENCY_KEYS) {
    const value = root[key];
    if (isRecord(value)) sources.push(value);
  }
  // Last resort: the payload puts p50_ms/p95_ms/p99_ms at the top level.
  sources.push(root);

  for (const source of sources) {
    const figures: LatencyFigures = {
      p50: percentileValue(source, "p50"),
      p95: percentileValue(source, "p95"),
      p99: percentileValue(source, "p99"),
    };
    if (figures.p50 !== null || figures.p95 !== null || figures.p99 !== null) {
      return figures;
    }
  }
  return null;
}

/**
 * Tolerant reader for the admin metrics payload. The contract does not pin the
 * JSON yet, so keys are read from the names the backend may use. Nothing is
 * derived: absent percentiles or samples stay absent.
 */
export function normalizeMetrics(raw: unknown): MetricsView {
  const outer = isRecord(raw) ? raw : {};
  const root = isRecord(outer.metrics) ? outer.metrics : outer;
  const counts = readCounts(root);
  const sampleCount = readSampleCount(root);
  const sampleLabel = readSampleLabel(root);
  const figures = readLatency(root);

  // A percentile without a sample count is not shown at all.
  const latency = figures && sampleCount !== null ? figures : null;

  let latencyNote: string | null = null;
  if (!figures) {
    latencyNote = "The metrics endpoint has no latency percentiles yet.";
  } else if (sampleCount === null) {
    latencyNote =
      "Percentiles arrived without a sample count, so they are not shown.";
  }

  return {
    counts,
    total: counts.reduce((sum, entry) => sum + entry.count, 0),
    latency,
    sampleCount,
    sampleLabel,
    latencyNote,
    completedDurationMs: asNumber(root.completed_duration_ms),
    failureRate: asNumber(root.failure_rate),
    paymentsPerSecond: asNumber(root.payments_per_second),
  };
}
