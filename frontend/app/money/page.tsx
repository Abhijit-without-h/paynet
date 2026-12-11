"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, errorLine } from "@/lib/api";
import { formatDateTime, maskAccount, parseRupees } from "@/lib/format";
import {
  accountBankName,
  asAccounts,
  asBanks,
  asPayments,
  asVpas,
  isRecord,
  type Account,
  type Bank,
  type Payment,
  type Vpa,
} from "@/lib/types";
import { useSession } from "@/components/session-provider";
import { Money } from "@/components/money";
import { MoneyCount } from "@/components/money-count";
import { PaymentStatus } from "@/components/payment-status";
import { ArriveRow } from "@/components/transfer-motion";
import { EmptyState, LoadingLines, Notice, PageFrame, SignInPrompt } from "@/components/ui";

interface Row {
  account: Account;
  balancePaise: number | null;
  address?: string;
}

function addressFor(account: Account, vpas: Vpa[]): string | undefined {
  if (account.vpa) return account.vpa;
  return vpas.find((vpa) => vpa.account_id === account.id)?.address;
}

export default function MoneyPage() {
  const { user, loading: sessionLoading } = useSession();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const seen = useRef<Set<string> | null>(null);

  const [bankCode, setBankCode] = useState("");
  const [depositDraft, setDepositDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const applyPayments = useCallback((next: Payment[]) => {
    const ids = next.map((payment) => payment.id);
    if (seen.current === null) {
      seen.current = new Set(ids);
    } else {
      const arrived = ids.filter((id) => !seen.current?.has(id));
      for (const id of ids) seen.current.add(id);
      if (arrived.length > 0) setFresh(new Set(arrived));
    }
    setPayments(next);
  }, []);

  const load = useCallback(async () => {
    const [accountsRaw, banksRaw, vpasRaw, paymentsRaw] = await Promise.all([
      api<unknown>("/api/v1/accounts"),
      api<unknown>("/api/v1/banks").catch(() => []),
      api<unknown>("/api/v1/vpas/me").catch(() => []),
      api<unknown>("/api/v1/payments").catch(() => []),
    ]);
    const accounts = asAccounts(accountsRaw);
    const vpas = asVpas(vpasRaw);
    const withBalances = await Promise.all(
      accounts.map(async (account) => {
        if (typeof account.balance_paise === "number") {
          return { account, balancePaise: account.balance_paise, address: addressFor(account, vpas) };
        }
        try {
          const balance = await api<unknown>(`/api/v1/accounts/${account.id}/balance`);
          const record = isRecord(balance) ? balance : {};
          const paise = typeof record.balance_paise === "number" ? record.balance_paise : null;
          return { account, balancePaise: paise, address: addressFor(account, vpas) };
        } catch {
          return { account, balancePaise: null, address: addressFor(account, vpas) };
        }
      }),
    );
    setBanks(asBanks(banksRaw));
    setRows(withBalances);
    applyPayments(
      asPayments(paymentsRaw)
        .slice()
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    );
  }, [applyPayments]);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let active = true;
    void (async () => {
      seen.current = null;
      try {
        if (active) await load();
      } catch (caught) {
        if (active) setError(errorLine(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, [user, load]);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let running = false;
    const timer = window.setInterval(() => {
      if (running || seen.current === null) return;
      running = true;
      void api<unknown>("/api/v1/payments")
        .then((raw) =>
          applyPayments(
            asPayments(raw)
              .slice()
              .sort((a, b) => b.created_at.localeCompare(a.created_at)),
          ),
        )
        .catch(() => {})
        .finally(() => {
          running = false;
        });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [user, applyPayments]);

  async function openBank(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bankCode || busy) return;
    setBusy("bank");
    setActionError(null);
    try {
      await api("/api/v1/accounts", {
        method: "POST",
        body: JSON.stringify({ bank_code: bankCode }),
      });
      setBankCode("");
      await load();
    } catch (caught) {
      setActionError(errorLine(caught));
    } finally {
      setBusy(null);
    }
  }

  async function addRupees(accountId: string) {
    const parsed = parseRupees(depositDraft[accountId] ?? "");
    if (!parsed.ok) {
      setActionError(parsed.error);
      return;
    }
    setBusy(accountId);
    setActionError(null);
    try {
      await api(`/api/v1/accounts/${accountId}/deposit`, {
        method: "POST",
        body: JSON.stringify({ amount_paise: parsed.paise }),
      });
      setDepositDraft((current) => ({ ...current, [accountId]: "" }));
      await load();
    } catch (caught) {
      setActionError(errorLine(caught));
    } finally {
      setBusy(null);
    }
  }

  if (sessionLoading) {
    return (
      <PageFrame title="Money">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="Money">
        <SignInPrompt what="Balances" />
      </PageFrame>
    );
  }

  if (user.role === "admin") {
    return (
      <PageFrame title="Money" description="Operations cannot hold a balance or send money.">
        <Link href="/ops" className="text-[13px] text-fog-200 underline underline-offset-4">
          Open operations
        </Link>
      </PageFrame>
    );
  }

  const ownAddresses = new Set(
    (rows ?? []).map((row) => row.address?.toLowerCase()).filter((value): value is string => Boolean(value)),
  );

  return (
    <div className="page-enter mx-auto w-full max-w-5xl px-6 py-8 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12 lg:py-12">
      <div>
        <h1 className="font-serif text-[32px] font-medium leading-[1.12]">Money</h1>
        <p className="mt-2 text-[14px] leading-6 text-fog-300">Balances for every bank on this sign-in</p>
        {error ? (
          <div className="mt-4">
            <Notice tone="error" role="alert">
              {error}
            </Notice>
          </div>
        ) : null}
        {actionError ? (
          <div className="mt-4">
            <Notice tone="error" role="alert">
              {actionError}
            </Notice>
          </div>
        ) : null}
        {!rows ? <div className="mt-6"><LoadingLines label="Loading balances" /></div> : null}
        {rows && rows.length === 0 ? (
          <div className="mt-6">
            <EmptyState title="No account yet">Open a bank below to start a balance at zero.</EmptyState>
          </div>
        ) : null}
        <div className="mt-8 space-y-4">
          {rows?.map((row) => (
            <article key={row.account.id} className="rounded-[16px] border border-fog-100/10 bg-graphite-900 p-6">
              <p className="text-[13px] text-fog-300">{accountBankName(row.account, banks)}</p>
              <p className="mt-4 font-serif text-[32px] leading-none">
                {row.balancePaise === null ? (
                  <span className="text-fog-400">Unavailable</span>
                ) : (
                  <MoneyCount paise={row.balancePaise} />
                )}
              </p>
              <p className="mt-4 font-mono text-[12px] leading-4 text-fog-300">
                {maskAccount(row.account)}
                {row.address ? ` · ${row.address}` : ""}
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void addRupees(row.account.id);
                }}
                className="mt-4 flex gap-3"
              >
                <label htmlFor={`deposit-${row.account.id}`} className="sr-only">
                  Add rupees to {accountBankName(row.account, banks)}
                </label>
                <input
                  id={`deposit-${row.account.id}`}
                  value={depositDraft[row.account.id] ?? ""}
                  onChange={(event) =>
                    setDepositDraft((current) => ({ ...current, [row.account.id]: event.target.value }))
                  }
                  inputMode="decimal"
                  placeholder="500.00"
                  className="h-11 min-w-0 flex-1 rounded-[10px] border border-fog-100/10 bg-graphite-950 px-4 font-mono text-[13px] outline-none focus:border-fog-200"
                />
                <button
                  type="submit"
                  disabled={busy === row.account.id}
                  className="h-11 rounded-[10px] border border-fog-100/15 px-4 text-[13px] disabled:opacity-50"
                >
                  {busy === row.account.id ? "Adding" : "Add"}
                </button>
              </form>
            </article>
          ))}
        </div>

        <form onSubmit={openBank} className="mt-4 flex gap-3">
          <label htmlFor="bank" className="sr-only">
            Bank
          </label>
          <select
            id="bank"
            value={bankCode}
            onChange={(event) => setBankCode(event.target.value)}
            className="pay-select h-11 min-w-0 flex-1 rounded-[10px] border border-fog-100/10 bg-graphite-900 pl-4 text-[13px] outline-none"
          >
            <option value="">Open another bank</option>
            {banks
              .filter((bank) => !rows?.some((row) => row.account.bank_code === bank.code))
              .map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.display_name}
                </option>
              ))}
          </select>
          <button
            type="submit"
            disabled={!bankCode || busy === "bank"}
            className="h-11 rounded-[10px] border border-fog-100/15 px-4 text-[13px] disabled:opacity-50"
          >
            {busy === "bank" ? "Opening" : "Open"}
          </button>
        </form>
      </div>

      <section id="activity" className="mt-12 lg:mt-0">
        <h2 className="text-[16px] font-medium">Activity</h2>
        <p className="mt-2 text-[14px] leading-6 text-fog-300">The list updates while this page stays open</p>
        <p className="sr-only" aria-live="polite">
          {fresh.size > 0 ? "A transfer just arrived." : ""}
        </p>
        {payments.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No transfers yet">Pay someone from Home.</EmptyState>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-fog-100/10 rounded-[16px] border border-fog-100/10 px-4 lg:max-h-[70vh] lg:overflow-y-auto lg:overscroll-contain">
            {payments.map((payment) => {
              const incoming = ownAddresses.has(payment.recipient_vpa.toLowerCase());
              const who = incoming ? payment.sender_vpa : payment.recipient_vpa;
              return (
                <li key={payment.id}>
                  <ArriveRow play={fresh.has(payment.id)} incoming={incoming}>
                    <Link
                      href={`/payments?id=${encodeURIComponent(payment.id)}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-4"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-mono text-[13px]">
                          {incoming ? "From" : "To"} {who || "Unknown address"}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-fog-300">
                          <span>{formatDateTime(payment.created_at)}</span>
                          <PaymentStatus status={payment.status} />
                        </span>
                      </span>
                      <Money paise={payment.amount_paise} />
                    </Link>
                  </ArriveRow>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
