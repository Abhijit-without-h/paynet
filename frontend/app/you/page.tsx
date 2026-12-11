"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { asAccounts, asVpas, type Account, type Vpa } from "@/lib/types";
import { useSession } from "@/components/session-provider";
import { LoadingLines, PageFrame, SignInPrompt } from "@/components/ui";

export default function YouPage() {
  const { user, loading, signOut } = useSession();
  const router = useRouter();
  const [addresses, setAddresses] = useState<string[]>([]);

  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let active = true;
    void (async () => {
      const [vpaRaw, accountRaw] = await Promise.all([
        api<unknown>("/api/v1/vpas/me").catch(() => []),
        api<unknown>("/api/v1/accounts").catch(() => []),
      ]);
      if (!active) return;
      const fromVpas = asVpas(vpaRaw).map((vpa: Vpa) => vpa.address).filter(Boolean);
      const fromAccounts = asAccounts(accountRaw)
        .map((account: Account) => account.vpa)
        .filter((value): value is string => Boolean(value));
      setAddresses([...new Set([...fromVpas, ...fromAccounts])]);
    })();
    return () => {
      active = false;
    };
  }, [user]);

  function leave() {
    signOut();
    router.push("/");
  }

  if (loading) {
    return (
      <PageFrame title="You">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="You">
        <SignInPrompt what="Your details" />
      </PageFrame>
    );
  }

  const initials = user.display_name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="page-enter mx-auto w-full max-w-xl px-6 py-8 lg:max-w-3xl lg:py-12">
      <section className="rounded-[16px] border border-fog-100/10 bg-graphite-900 p-6">
        <div className="flex items-center gap-4">
          <svg viewBox="0 0 72 72" className="size-16 shrink-0" role="img" aria-label={user.display_name}>
            <circle cx="36" cy="36" r="34" fill="#1d1e22" stroke="#ece7dc" strokeOpacity="0.35" />
            <text
              x="36"
              y="42"
              textAnchor="middle"
              fill="#ece7dc"
              fontFamily="Newsreader, Georgia, serif"
              fontSize="22"
            >
              {initials || "P"}
            </text>
          </svg>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-[32px] leading-none">{user.display_name}</h1>
            <p className="mt-2 font-mono text-[13px] text-fog-300">@{user.username}</p>
          </div>
        </div>
        {addresses.length > 0 ? (
          <ul className="mt-6 space-y-2">
            {addresses.map((address) => (
              <li key={address} className="font-mono text-[13px] text-fog-200">
                {address}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="mt-8 rounded-[16px] border border-fog-100/10 p-6">
        <h2 className="text-[16px] font-medium">Settings</h2>
        <p className="mt-4 text-[14px] leading-6 text-fog-300">
          This browser tab keeps its own sign-in. Another tab can be a different person.
        </p>
        <p className="mt-2 text-[14px] leading-6 text-fog-300">
          Role: {user.role === "admin" ? "Operations" : "Customer"}
        </p>
        {user.role === "admin" ? (
          <Link href="/ops" className="mt-4 inline-flex h-11 items-center text-[14px] text-fog-100 underline underline-offset-4">
            Open operations
          </Link>
        ) : null}
      </section>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={leave}
          className="h-12 rounded-[10px] border border-fog-100/15 text-[14px] text-fog-100"
        >
          Switch account
        </button>
        <button
          type="button"
          onClick={leave}
          className="h-12 rounded-[10px] bg-stamp text-[14px] font-medium text-paper-50"
        >
          Log out
        </button>
      </div>
    </div>
  );
}
