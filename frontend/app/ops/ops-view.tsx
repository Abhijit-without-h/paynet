"use client";

import { useCallback, useEffect, useState } from "react";
import { apiTimed, errorLine } from "@/lib/api";
import {
  asBanks,
  asPayments,
  type Bank,
  type Payment,
} from "@/lib/types";
import { normalizeMetrics, type MetricsView } from "@/lib/metrics";
import { useSession } from "@/components/session-provider";
import {
  AdminOnly,
  LoadingLines,
  PageFrame,
  SignInPrompt,
} from "@/components/ui";
import { ClearingFigures } from "@/components/ops/clearing-figures";
import { PaymentSearch } from "@/components/ops/payment-search";
import { Reconciliation } from "@/components/ops/reconciliation";
import { SimControls } from "@/components/ops/sim-controls";

interface Remote<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

function useResource<T>(loader: () => Promise<T>, enabled: boolean) {
  const [state, setState] = useState<Remote<T>>({
    data: null,
    error: null,
    loading: true,
  });

  const reload = useCallback(async () => {
    setState((previous) => ({ ...previous, loading: true, error: null }));
    try {
      const data = await loader();
      setState({ data, error: null, loading: false });
    } catch (caught) {
      setState((previous) => ({
        ...previous,
        loading: false,
        error: errorLine(caught),
      }));
    }
  }, [loader]);

  useEffect(() => {
    if (!enabled) return;
    void reload();
  }, [enabled, reload]);

  const update = useCallback((updater: (previous: T) => T) => {
    setState((previous) =>
      previous.data === null
        ? previous
        : { ...previous, data: updater(previous.data) },
    );
  }, []);

  return { ...state, reload, update };
}

export function OpsView() {
  const { user, loading: sessionLoading } = useSession();
  const enabled = user?.role === "admin";

  const [metricsMs, setMetricsMs] = useState<number | null>(null);
  const [banksMs, setBanksMs] = useState<number | null>(null);
  const [paymentsMs, setPaymentsMs] = useState<number | null>(null);
  const [reconciliationMs, setReconciliationMs] = useState<number | null>(null);

  const loadMetrics = useCallback(async () => {
    try {
      const result = await apiTimed<unknown>("/api/v1/admin/metrics");
      setMetricsMs(result.durationMs);
      return normalizeMetrics(result.data);
    } catch (caught) {
      setMetricsMs(null);
      throw caught;
    }
  }, []);

  const loadBanks = useCallback(async () => {
    try {
      const result = await apiTimed<unknown>("/api/v1/admin/banks");
      setBanksMs(result.durationMs);
      return asBanks(result.data);
    } catch (caught) {
      setBanksMs(null);
      throw caught;
    }
  }, []);

  const loadPayments = useCallback(async () => {
    try {
      const result = await apiTimed<unknown>("/api/v1/admin/payments");
      setPaymentsMs(result.durationMs);
      return asPayments(result.data).sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      );
    } catch (caught) {
      setPaymentsMs(null);
      throw caught;
    }
  }, []);

  const loadReconciliation = useCallback(async () => {
    try {
      const result = await apiTimed<unknown>("/api/v1/admin/reconciliation");
      setReconciliationMs(result.durationMs);
      return result.data;
    } catch (caught) {
      setReconciliationMs(null);
      throw caught;
    }
  }, []);

  const metricData = useResource<MetricsView>(loadMetrics, enabled);
  const bankData = useResource<Bank[]>(loadBanks, enabled);
  const paymentData = useResource<Payment[]>(loadPayments, enabled);
  const reconData = useResource<unknown>(loadReconciliation, enabled);

  if (sessionLoading) {
    return (
      <PageFrame title="Operations">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="Operations">
        <SignInPrompt what="the operations desk" />
      </PageFrame>
    );
  }

  if (user.role !== "admin") {
    return (
      <PageFrame title="Operations">
        <AdminOnly />
      </PageFrame>
    );
  }

  const refreshing =
    metricData.loading ||
    bankData.loading ||
    paymentData.loading ||
    reconData.loading;

  const timingParts = [
    metricsMs !== null ? `last metrics request ${metricsMs} ms` : null,
    banksMs !== null ? `bank list ${banksMs} ms` : null,
    paymentsMs !== null ? `payment list ${paymentsMs} ms` : null,
    reconciliationMs !== null
      ? `reconciliation ${reconciliationMs} ms`
      : null,
  ].filter((part): part is string => part !== null);

  const browserLine =
    timingParts.length > 0 ? `This browser: ${timingParts.join(" · ")}` : null;

  function refreshAll() {
    void metricData.reload();
    void bankData.reload();
    void paymentData.reload();
    void reconData.reload();
  }

  return (
    <PageFrame
      title="Operations"
      description="Simulated balance checks, bank simulator controls, and clearing figures for the PayNet demo. No real money is transferred."
      actions={
        <button
          type="button"
          onClick={refreshAll}
          disabled={refreshing}
          className="h-10 rounded-[6px] border border-fog-100/15 px-4 text-[13px] text-fog-200 transition-colors hover:border-fog-100/30 hover:bg-graphite-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      }
    >
      <div className="space-y-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
          <SimControls
            banks={bankData.data}
            loading={bankData.loading}
            error={bankData.error}
            onReload={() => void bankData.reload()}
            onBankUpdated={(bank) =>
              bankData.update((previous) =>
                previous.map((item) => (item.id === bank.id ? bank : item)),
              )
            }
          />
          <ClearingFigures
            metrics={metricData.data}
            loading={metricData.loading}
            error={metricData.error}
            onReload={() => void metricData.reload()}
            browserLine={browserLine}
          />
        </div>

        <Reconciliation
          raw={reconData.data}
          loading={reconData.loading}
          error={reconData.error}
          onReload={() => void reconData.reload()}
        />

        <PaymentSearch
          payments={paymentData.data}
          loading={paymentData.loading}
          error={paymentData.error}
          onReload={() => void paymentData.reload()}
        />
      </div>
    </PageFrame>
  );
}
