"use client";

import Link from "next/link";
import { useSession } from "@/components/session-provider";
import { LoadingLines, PageFrame, SignInPrompt } from "@/components/ui";

export default function HomePage() {
  const { user, loading } = useSession();

  if (loading) {
    return (
      <PageFrame title="Home">
        <LoadingLines label="Checking who is signed in" />
      </PageFrame>
    );
  }

  if (!user) {
    return (
      <PageFrame title="Home">
        <SignInPrompt what="Home" />
      </PageFrame>
    );
  }

  if (user.role === "admin") {
    return (
      <PageFrame title="Operations" description="This account watches the banks. It cannot send money.">
        <Link
          href="/ops"
          className="inline-flex h-11 items-center rounded-full bg-stamp px-5 text-[14px] font-medium text-paper-50 hover:bg-stamp-deep"
        >
          Open operations
        </Link>
      </PageFrame>
    );
  }

  return (
    <div className="page-enter mx-auto flex min-h-[calc(100dvh-12.75rem)] w-full max-w-5xl flex-col px-6 py-8 md:min-h-[calc(100dvh-10rem)] lg:py-12">
      <div className="flex flex-1 flex-col items-center justify-center text-center md:flex-none md:items-stretch md:justify-start md:text-left">
        <p className="text-[13px] text-fog-300">{user.display_name}</p>
        <h1 className="mt-2 max-w-sm font-serif text-[32px] font-medium leading-[1.12] tracking-[-0.02em] sm:text-[40px]">
          Pay or move rupees
        </h1>

        <div className="mt-8 grid w-full max-w-md gap-4 md:mx-auto">
          <Link
            href="/send"
            className="relative flex h-16 items-center justify-center rounded-[12px] bg-stamp px-12 text-center text-paper-50 transition-colors hover:bg-stamp-deep"
          >
            <span>
              <span className="block text-[16px] font-medium">Pay anyone</span>
              <span className="mt-1 block text-[12px] leading-4 text-paper-50/80">By payment address</span>
            </span>
            <Arrow />
          </Link>
          <Link
            href="/transfer"
            className="relative flex h-16 items-center justify-center rounded-[12px] border border-fog-100/10 bg-graphite-900 px-12 text-center text-fog-100 transition-colors hover:border-fog-100/25"
          >
            <span>
              <span className="block text-[16px] font-medium">Bank transfer</span>
              <span className="mt-1 block text-[12px] leading-4 text-fog-300">From one of your banks</span>
            </span>
            <Arrow />
          </Link>
        </div>
      </div>

      <div className="mt-8 flex justify-center gap-3 md:justify-start">
        <Link
          href="/money"
          className="inline-flex h-11 items-center rounded-full border border-fog-100/15 px-4 text-[13px] text-fog-100"
        >
          Balance
        </Link>
        <Link
          href="/money#activity"
          className="inline-flex h-11 items-center rounded-full border border-fog-100/15 px-4 text-[13px] text-fog-100"
        >
          Activity
        </Link>
      </div>
      <p className="mx-auto mt-6 max-w-sm text-center text-[14px] leading-6 text-fog-300 md:mx-0 md:mt-auto md:pt-8 md:text-left">
        Balance and activity open on Money.
      </p>
    </div>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 24 24" className="absolute right-5 size-5 shrink-0" aria-hidden="true">
      <path
        d="M5 12h14M13 6l6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
