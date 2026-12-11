"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, api, errorLine } from "@/lib/api";
import { parseRupees } from "@/lib/format";
import {
  asAccounts,
  asFriends,
  asPayment,
  asVpaResolution,
  type Account,
  type Friend,
  type VpaResolution,
} from "@/lib/types";
import { useSession } from "@/components/session-provider";
import { Money } from "@/components/money";
import { PeopleSearch } from "@/components/people-search";
import { leaveSlip } from "@/components/transfer-motion";
import {
  LoadingLines,
  Notice,
  PageFrame,
  SignInPrompt,
} from "@/components/ui";

export default function SendPage() {
  const { user, loading: sessionLoading } = useSession();
  const router = useRouter();

  const [vpa, setVpa] = useState("");
  const [resolution, setResolution] = useState<VpaResolution | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const [amount, setAmount] = useState("");
  const [amountTouched, setAmountTouched] = useState(false);
  const [confirmation, setConfirmation] = useState("");

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [accountId, setAccountId] = useState("");
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | undefined>();
  const [attemptKey, setAttemptKey] = useState<string | null>(null);

  const attemptRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const slipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    const params = new URLSearchParams(window.location.search);
    const to = params.get("to");
    const from = params.get("from");
    let active = true;
    void (async () => {
      if (to) setVpa(to);
      if (from) setAccountId(from);
      const [accountRaw, friendRaw] = await Promise.all([
        api<unknown>("/api/v1/accounts").catch(() => []),
        api<unknown>("/api/v1/friends").catch(() => []),
      ]);
      if (!active) return;
      const nextAccounts = asAccounts(accountRaw);
      setAccounts(nextAccounts);
      setFriends(asFriends(friendRaw));
      setAccountId((current) => {
        if (current && nextAccounts.some((account) => account.id === current)) return current;
        if (from && nextAccounts.some((account) => account.id === from)) return from;
        return nextAccounts[0]?.id ?? "";
      });
      if (to) {
        try {
          const raw = await api<unknown>(`/api/v1/vpas/resolve/${encodeURIComponent(to)}`);
          if (active) setResolution(asVpaResolution(raw));
        } catch {
          // The person can look the address up again.
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const parsed = useMemo(() => parseRupees(amount), [amount]);
  const amountError = amountTouched && !parsed.ok ? parsed.error : null;
  const resolvedActive =
    resolution !== null && resolution.status.toUpperCase() === "ACTIVE";
  const confirmed = confirmation === "SIMULATE";
  const canSubmit =
    resolvedActive && parsed.ok && confirmed && !pending;

  function resetAttempt() {
    attemptRef.current = null;
    setAttemptKey(null);
  }

  function changeVpa(value: string) {
    setVpa(value);
    setResolution(null);
    setResolveError(null);
    resetAttempt();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || !resolution || !parsed.ok || inFlightRef.current) return;
    inFlightRef.current = true;
    setPending(true);
    setSubmitError(null);
    setRequestId(undefined);

    const key = attemptRef.current ?? crypto.randomUUID();
    attemptRef.current = key;
    setAttemptKey(key);

    try {
      const raw = await api<unknown>("/api/v1/payments", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({
          recipient_vpa: resolution.vpa,
          amount_paise: parsed.paise,
          confirmation: "SIMULATE",
          ...(accountId ? { account_id: accountId } : {}),
        }),
      });
      const payment = asPayment(raw);
      if (!payment.id) {
        inFlightRef.current = false;
        setSubmitError("The server did not return a payment reference. Nothing was marked paid.");
        setPending(false);
        return;
      }
      inFlightRef.current = false;
      attemptRef.current = null;
      setAttemptKey(null);
      if (slipRef.current) await leaveSlip(slipRef.current);
      router.push(`/payments?id=${encodeURIComponent(payment.id)}`);
    } catch (caught) {
      inFlightRef.current = false;
      if (caught instanceof ApiError) {
        setRequestId(caught.requestId);
      }
      setSubmitError(errorLine(caught));
      setPending(false);
    }
  }

  if (sessionLoading) {
    return (
      <PageFrame title="Send">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="Send">
        <SignInPrompt what="the send form" />
      </PageFrame>
    );
  }

  if (user.role === "admin") {
    return (
      <PageFrame title="Send">
        <div className="border border-fog-100/10 bg-graphite-900 p-6">
          <p className="text-[14px] font-medium text-fog-100">
            Operations cannot send money
          </p>
          <p className="mt-2 text-[13px] leading-5 text-fog-400">
            Sign in with a customer account to pay someone.
          </p>
          <div className="mt-4 flex gap-4">
            <Link
              href="/ops"
              className="rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4"
            >
              Open operations
            </Link>
            <Link
              href="/"
              className="rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4"
            >
              Use another account
            </Link>
          </div>
        </div>
      </PageFrame>
    );
  }

  return (
    <PageFrame
      title="Pay anyone"
      description="Pick someone on this practice book, enter rupees, then type SIMULATE."
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <div className="space-y-10">
          <section aria-labelledby="recipient-heading">
            <h2
              id="recipient-heading"
              className="border-b border-fog-100/10 pb-2 text-[12px] text-fog-400"
            >
              Recipient
            </h2>
            {friends.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {friends.map((friend) => (
                  <button
                    key={friend.vpa}
                    type="button"
                    onClick={() => {
                      setVpa(friend.vpa);
                      setResolution({
                        vpa: friend.vpa,
                        display_name: friend.display_name,
                        bank_display_name: friend.bank_display_name,
                        status: "ACTIVE",
                      });
                      setResolveError(null);
                      resetAttempt();
                    }}
                    className="rounded-[6px] border border-fog-100/15 px-3 py-2 text-left transition-colors hover:border-fog-100/30 hover:bg-graphite-900"
                  >
                    <span className="block text-[13px] text-fog-100">{friend.display_name}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-fog-500">
                      {friend.vpa}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[13px] leading-5 text-fog-400">
                Add a friend from the account page with a practice address, like meera@icicisim.
              </p>
            )}
            {accounts.length > 1 ? (
              <div className="mt-4">
                <label htmlFor="pay-from" className="block text-[12px] text-fog-400">
                  Pay from
                </label>
                <select
                  id="pay-from"
                  value={accountId}
                  onChange={(event) => {
                    setAccountId(event.target.value);
                    resetAttempt();
                  }}
                  className="pay-select mt-1 h-10 w-full rounded-[6px] border border-fog-100/15 bg-graphite-900 pl-3 text-[13px] text-fog-100 outline-none focus:border-fog-200"
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.bank_name ?? account.bank_code} · {account.vpa ?? account.id}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="mt-4">
              <label htmlFor="recipient" className="mb-2 block text-[12px] text-fog-400">
                Name or address
              </label>
              <PeopleSearch
                id="recipient"
                value={vpa}
                onChange={changeVpa}
                onPick={(person) => {
                  setVpa(person.vpa);
                  setResolution(person);
                  setResolveError(null);
                  resetAttempt();
                }}
              />
            </div>

            {resolveError ? (
              <div className="mt-3">
                <Notice tone="error" role="alert">
                  {resolveError}
                </Notice>
              </div>
            ) : null}

            {resolution ? (
              <div className="mt-3 border-l-2 border-fog-200 bg-graphite-900 px-4 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[15px] font-medium text-fog-100">
                    {resolution.display_name || "Registered name unavailable"}
                  </p>
                  <p className="font-mono text-[11px] text-fog-500">
                    {resolution.status}
                  </p>
                </div>
                <p className="mt-1 text-[13px] text-fog-300">
                  {resolution.bank_display_name || "Bank"}
                </p>
                <p className="mt-1 font-mono text-[12px] text-fog-400">
                  {resolution.vpa || vpa.trim()}
                </p>
                {!resolvedActive ? (
                  <p className="mt-2 text-[12px] text-fog-300">
                    This address is not active, so the transfer will be refused.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section aria-labelledby="amount-heading">
            <h2
              id="amount-heading"
              className="border-b border-fog-100/10 pb-2 text-[12px] text-fog-400"
            >
              Amount
            </h2>
            <div className="mt-4">
              <label htmlFor="amount" className="block text-[12px] text-fog-400">
                Amount in rupees
              </label>
              <div className="mt-1 flex h-10 items-center rounded-[6px] border border-fog-100/15 bg-graphite-900 focus-within:border-fog-200">
                <span className="pl-3 font-mono text-[13px] text-fog-400">₹</span>
                <input
                  id="amount"
                  name="amount"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    setAmountTouched(true);
                    resetAttempt();
                  }}
                  onBlur={() => setAmountTouched(true)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="500.00"
                  className="h-10 w-full bg-transparent px-2 font-mono text-[13px] text-fog-100 outline-none placeholder:text-fog-500"
                />
                <span className="pr-3 font-mono text-[11px] text-fog-500">
                  INR
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-4 text-fog-500">
                Rupees, up to 2 decimal places. Example: 500.00
              </p>
              {amountError ? (
                <p className="mt-1.5 text-[12px] text-fog-200">{amountError}</p>
              ) : null}
            </div>
          </section>

          <section aria-labelledby="confirm-heading">
            <h2
              id="confirm-heading"
              className="border-b border-fog-100/10 pb-2 text-[12px] text-fog-400"
            >
              Confirmation
            </h2>
            <div className="mt-4">
              <label
                htmlFor="confirmation"
                className="block text-[12px] text-fog-400"
              >
                Type SIMULATE to confirm
              </label>
              <input
                id="confirmation"
                name="confirmation"
                value={confirmation}
                onChange={(event) => {
                  setConfirmation(event.target.value);
                  resetAttempt();
                }}
                placeholder="SIMULATE"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="mt-1 h-10 w-full rounded-[6px] border border-fog-100/15 bg-graphite-900 px-3 font-mono text-[13px] tracking-[0.06em] text-fog-100 outline-none transition-colors placeholder:text-fog-500 hover:border-fog-100/25 focus:border-fog-200"
              />
              <p className="mt-1.5 text-[11px] leading-4 text-fog-500">
                This confirms a practice transfer. It is not a bank PIN.
              </p>
            </div>

            {submitError ? (
              <div className="mt-4 space-y-2">
                <Notice tone="error" role="alert">
                  {submitError}
                </Notice>
                {requestId ? (
                  <p className="font-mono text-[11px] text-fog-500">
                    Reference {requestId}
                  </p>
                ) : null}
                {attemptKey && !pending ? (
                  <p className="font-mono text-[11px] text-fog-500">
                    Retry keeps this attempt, so it will not pay twice
                  </p>
                ) : null}
              </div>
            ) : null}

            <form onSubmit={submit} className="mt-6">
              <button
                type="submit"
                disabled={!canSubmit}
                className="h-10 w-full rounded-[6px] bg-stamp px-4 text-[13px] font-medium text-paper-50 transition-colors hover:bg-stamp-deep disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {pending ? "Sending" : "Pay"}
              </button>
              {!canSubmit && !pending ? (
                <p className="mt-2 text-[11px] leading-4 text-fog-500">
                  Look up an active address, enter an amount, and type SIMULATE.
                </p>
              ) : null}
            </form>
          </section>
        </div>

        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div ref={slipRef} className="border border-fog-100/10 bg-graphite-900 p-5">
            <h2 className="text-[12px] text-fog-400">Payment summary</h2>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-fog-400">Recipient</dt>
                <dd className="min-w-0 truncate font-mono text-[12px] text-fog-100">
                  {resolution?.display_name ?? "Not looked up"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-fog-400">Address</dt>
                <dd className="min-w-0 truncate font-mono text-[12px] text-fog-200">
                  {resolution?.vpa ?? "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-fog-400">Bank</dt>
                <dd className="text-right text-fog-200">
                  {resolution?.bank_display_name ?? "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-fog-100/10 pt-3">
                <dt className="text-fog-400">Amount</dt>
                <dd className="text-right font-mono text-[13px] text-fog-100">
                  {parsed.ok ? <Money paise={parsed.paise} /> : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-fog-400">Fee</dt>
                <dd className="text-fog-200">None</dd>
              </div>
            </dl>
            <p className="mt-5 border-t border-fog-100/10 pt-4 text-[11px] leading-4 text-fog-500">
              The receipt opens after the server accepts the transfer. This
              page does not change the balance.
            </p>
          </div>
        </aside>
      </div>
    </PageFrame>
  );
}
