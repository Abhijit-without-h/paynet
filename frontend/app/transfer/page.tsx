"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, api, errorLine } from "@/lib/api";
import { parseRupees } from "@/lib/format";
import {
  accountBankName,
  asAccounts,
  asBanks,
  asFriends,
  asPayment,
  asVpaResolution,
  type Account,
  type Bank,
  type Friend,
} from "@/lib/types";
import { useSession } from "@/components/session-provider";
import { PeopleSearch } from "@/components/people-search";
import { leaveSlip } from "@/components/transfer-motion";
import { LoadingLines, Notice, PageFrame, SignInPrompt } from "@/components/ui";

export default function TransferPage() {
  const { user, loading } = useSession();
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [accountId, setAccountId] = useState("");
  const [address, setAddress] = useState("");
  const [recipient, setRecipient] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const slipRef = useRef<HTMLFormElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let active = true;
    void (async () => {
      const [accountRaw, bankRaw, friendRaw] = await Promise.all([
        api<unknown>("/api/v1/accounts").catch(() => []),
        api<unknown>("/api/v1/banks").catch(() => []),
        api<unknown>("/api/v1/friends").catch(() => []),
      ]);
      if (!active) return;
      const nextAccounts = asAccounts(accountRaw);
      setAccounts(nextAccounts);
      setBanks(asBanks(bankRaw));
      setFriends(asFriends(friendRaw));
      setAccountId(nextAccounts[0]?.id ?? "");
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const parsed = useMemo(() => parseRupees(amount), [amount]);

  async function lookup(nextAddress: string) {
    const value = nextAddress.trim();
    setAddress(value);
    setRecipient(null);
    setError(null);
    if (!value) return;
    try {
      const raw = await api<unknown>(`/api/v1/vpas/resolve/${encodeURIComponent(value)}`);
      const resolved = asVpaResolution(raw);
      if (resolved.status.toUpperCase() !== "ACTIVE") {
        setError("That address is not active.");
        return;
      }
      setRecipient(resolved.vpa);
    } catch (caught) {
      setError(errorLine(caught));
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (!recipient) {
      setError("Look up the recipient address first.");
      return;
    }
    if (confirmation !== "SIMULATE") {
      setError("Type SIMULATE to confirm. It is not a PIN.");
      return;
    }
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const raw = await api<unknown>("/api/v1/payments", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({
          recipient_vpa: recipient,
          amount_paise: parsed.paise,
          confirmation: "SIMULATE",
          ...(accountId ? { account_id: accountId } : {}),
        }),
      });
      const payment = asPayment(raw);
      if (!payment.id) {
        setError("The server did not return a payment. Nothing was marked paid.");
        setPending(false);
        return;
      }
      if (slipRef.current) await leaveSlip(slipRef.current);
      router.push(`/payments?id=${encodeURIComponent(payment.id)}`);
    } catch (caught) {
      if (caught instanceof ApiError) setError(errorLine(caught));
      else setError(errorLine(caught));
      setPending(false);
    } finally {
      inFlight.current = false;
    }
  }

  if (loading) {
    return (
      <PageFrame title="Bank transfer">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="Bank transfer">
        <SignInPrompt what="Bank transfer" />
      </PageFrame>
    );
  }

  if (user.role === "admin") {
    return (
      <PageFrame title="Bank transfer" description="Operations cannot send money.">
        <p className="text-[14px] text-fog-300">Use a customer account to transfer.</p>
      </PageFrame>
    );
  }

  return (
    <PageFrame title="Bank transfer" description="Choose the bank account the rupees leave, then the person who receives them.">
      <form ref={slipRef} onSubmit={(event) => void submit(event)} className="mx-auto max-w-xl space-y-5">
        <div>
          <label htmlFor="source" className="text-[12px] text-fog-300">
            From your bank
          </label>
          <select
            id="source"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            className="pay-select mt-2 h-12 w-full rounded-[10px] border border-fog-100/10 bg-graphite-900 pl-3 text-[14px]"
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {accountBankName(account, banks)}
              </option>
            ))}
          </select>
        </div>
        {friends.length > 0 ? (
          <div className="flex flex-wrap gap-3">
            {friends.map((friend) => (
              <button
                key={friend.vpa}
                type="button"
                onClick={() => void lookup(friend.vpa)}
                className="h-11 rounded-[10px] border border-fog-100/10 px-4 text-left text-[13px] hover:bg-graphite-900"
              >
                {friend.display_name}
                <span className="ml-2 font-mono text-[11px] text-fog-300">{friend.vpa}</span>
              </button>
            ))}
          </div>
        ) : null}
        <div>
          <label htmlFor="recipient" className="text-[12px] text-fog-300">
            Name or address
          </label>
          <div className="mt-2">
            <PeopleSearch
              id="recipient"
              value={address}
              onChange={(value) => {
                setAddress(value);
                setRecipient(null);
              }}
              onPick={(person) => {
                setAddress(person.vpa);
                setRecipient(person.vpa);
                setError(null);
              }}
            />
          </div>
          {recipient ? <p className="mt-2 text-[13px] text-fog-200">Paying {recipient}</p> : null}
        </div>
        <div>
          <label htmlFor="amount" className="text-[12px] text-fog-300">
            Amount in rupees
          </label>
          <input
            id="amount"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="100.00"
            className="mt-2 h-12 w-full rounded-[10px] border border-fog-100/10 bg-graphite-900 px-3 font-mono text-[13px] outline-none focus:border-fog-200"
          />
        </div>
        <div>
          <label htmlFor="confirm" className="text-[12px] text-fog-300">
            Confirmation word
          </label>
          <input
            id="confirm"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            placeholder="SIMULATE"
            autoComplete="off"
            spellCheck={false}
            className="mt-2 h-12 w-full rounded-[10px] border border-fog-100/10 bg-graphite-900 px-3 font-mono text-[13px] outline-none focus:border-fog-200"
          />
        </div>
        {error ? (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="h-12 w-full rounded-[10px] bg-stamp text-[14px] font-medium text-paper-50 disabled:opacity-50"
        >
          {pending ? "Sending" : "Transfer"}
        </button>
      </form>
    </PageFrame>
  );
}
