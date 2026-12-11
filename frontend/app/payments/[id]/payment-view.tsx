"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ApiError, api, errorLine } from "@/lib/api";
import { formatDateTime, formatPaise } from "@/lib/format";
import { asPayment, type Payment } from "@/lib/types";
import { canCheckStatus, paymentPhase, phaseCopy } from "@/lib/status";
import { Money } from "@/components/money";
import { PaymentStatus } from "@/components/payment-status";
import { LoadingLines, Notice, PageFrame } from "@/components/ui";

export function PaymentView({ id }: { id: string }) {
  const [payment, setPayment] = useState<Payment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const raw = await api<unknown>(`/api/v1/payments/${encodeURIComponent(id)}`);
      setPayment(asPayment(raw));
      setError(null);
    } catch (caught) {
      setError(errorLine(caught));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const raw = await api<unknown>(
          `/api/v1/payments/${encodeURIComponent(id)}`,
        );
        if (!active) return;
        setPayment(asPayment(raw));
        setError(null);
      } catch (caught) {
        if (active) setError(errorLine(caught));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  async function checkStatus() {
    if (checking || !payment) return;
    setChecking(true);
    setCheckNote(null);
    try {
      const raw = await api<unknown>(
        `/api/v1/payments/${encodeURIComponent(payment.id)}/status-check`,
        { method: "POST" },
      );
      const next = asPayment(raw);
      if (next.id) {
        setPayment(next);
      } else {
        await load();
      }
      setCheckNote(
        "Status inquiry returned. The receipt shows the backend state only.",
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 405) {
        setError("Status check is not available yet. Refresh the receipt in a moment.");
      } else {
        setError(errorLine(caught));
      }
    } finally {
      setChecking(false);
    }
  }

  if (loading) {
    return (
      <PageFrame title="Receipt">
        <LoadingLines label="Opening the receipt" />
      </PageFrame>
    );
  }

  if (!payment) {
    return (
      <PageFrame title="Receipt">
        <div className="space-y-4">
          <Notice tone="error" role="alert">
            {error ?? "This payment is not available."}
          </Notice>
          <Link
            href="/home"
            className="inline-block rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4"
          >
            Return to account
          </Link>
        </div>
      </PageFrame>
    );
  }

  const phase = paymentPhase(payment.status);
  const copy = phaseCopy[phase];
  const checkable = canCheckStatus(payment.status);

  return (
    <PageFrame
      title="Receipt"
      description="The backend status is the only source for this receipt. No real money is transferred."
      actions={
        <Link
          href="/send"
          className="inline-flex h-9 items-center rounded-[6px] border border-fog-100/15 px-3 text-[12px] text-fog-200 transition-colors hover:border-fog-100/30 hover:bg-graphite-900"
        >
          Send another
        </Link>
      }
    >
      <div className="mx-auto max-w-[680px]">
        <article className="paper-grain border border-paper-300 text-ink-900">
          <header className="border-b border-ink-900/15 px-6 py-6 sm:px-8 sm:py-8">
            <div className="flex items-start justify-between gap-6">
              <div>
                <p className="font-serif text-[22px] font-medium leading-none">
                  PayNet
                </p>
                <p className="mt-2 font-mono text-[10px] text-ink-500">Receipt</p>
              </div>
            </div>

            <p className="mt-8 text-[12px] text-ink-500">Amount</p>
            <p className="mt-2">
              <Money
                paise={payment.amount_paise}
                tone="paper"
                stamp={false}
                className="font-serif text-[44px] font-medium leading-none tracking-[-0.01em] sm:text-[52px]"
              />
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <PaymentStatus
                status={payment.status}
                tone="paper"
                withState
              />
              <span className="font-mono text-[11px] text-ink-500">
                {payment.id}
              </span>
            </div>
            <p className="mt-3 max-w-lg text-[13px] leading-5 text-ink-700">
              {copy.line}
            </p>
          </header>

          <dl className="divide-y divide-ink-900/10 px-6 sm:px-8">
            <Row label="Status" value={copy.label} />
            <Row label="Server status" value={payment.status} mono />
            <Row
              label="From"
              value={`${payment.sender_vpa} · ${payment.sender_bank}`}
              mono
            />
            <Row
              label="To"
              value={`${payment.recipient_vpa} · ${payment.recipient_bank}`}
              mono
            />
            <Row label="Created" value={formatDateTime(payment.created_at)} />
            <Row label="Updated" value={formatDateTime(payment.updated_at)} />
          </dl>

          <footer className="border-t border-ink-900/15 px-6 py-5 sm:px-8">
            <p className="text-[12px] leading-5 text-ink-700">
              No real money moves. This is a practice receipt, not a bank transfer.
            </p>
            <p className="mt-2 font-mono text-[10px] text-ink-500">
              {formatPaise(payment.amount_paise)} · {payment.status}
            </p>
          </footer>
        </article>

        <div className="mt-6 flex flex-col gap-4">
          {checkNote ? (
            <Notice tone="info" role="status">
              {checkNote}
            </Notice>
          ) : null}
          {checkable ? (
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => void checkStatus()}
                disabled={checking}
                className="h-10 rounded-[6px] bg-stamp px-4 text-[13px] font-medium text-paper-50 transition-colors hover:bg-stamp-deep disabled:cursor-not-allowed disabled:opacity-60"
              >
                {checking ? "Checking" : "Check the outcome"}
              </button>
              <p className="max-w-sm text-[12px] leading-5 text-fog-400">
                {phase === "unknown"
                  ? "The outcome stays unknown until the server is asked again."
                  : "Still waiting is not paid. Ask the server for the result."}
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => void load()}
                className="h-10 rounded-[6px] border border-fog-100/15 px-4 text-[13px] text-fog-200 transition-colors hover:border-fog-100/30 hover:bg-graphite-900"
              >
                Refresh receipt
              </button>
              <p className="text-[12px] leading-5 text-fog-400">
                Refresh reads the receipt from the server again.
              </p>
            </div>
          )}
        </div>

        <div className="mt-8 flex flex-wrap gap-5 border-t border-fog-100/10 pt-5">
          <Link
            href="/home"
            className="rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
          >
            Account
          </Link>
          <Link
            href="/send"
            className="rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
          >
            Pay anyone
          </Link>
        </div>
      </div>
    </PageFrame>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-4 py-3">
      <dt className="text-[12px] text-ink-500">{label}</dt>
      <dd
        className={`min-w-0 break-words text-[13px] text-ink-900 ${
          mono ? "font-mono text-[12px]" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
