"use client";

import Link from "next/link";
import { useSession } from "@/components/session-provider";

export function SiteHeader() {
  const { user, loading } = useSession();

  return (
    <header>
      <div
        className={`mx-auto flex h-14 w-full items-center px-5 ${
          user ? "md:pl-64" : "max-w-6xl"
        }`}
      >
        <Link href={user ? "/home" : "/"} className="rounded-[4px] font-serif text-xl font-medium tracking-[-0.01em]">
          PayNet
        </Link>
        {loading || user ? null : (
          <span className="ml-auto font-mono text-[11px] text-fog-400">Sign in</span>
        )}
      </div>
    </header>
  );
}
