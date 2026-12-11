"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useSession } from "@/components/session-provider";

const tabs = [
  { href: "/home", label: "Home", match: "home" },
  { href: "/money", label: "Money", match: "money" },
  { href: "/you", label: "You", match: "you" },
] as const;

type TabMatch = (typeof tabs)[number]["match"];

function currentTab(pathname: string): TabMatch | null {
  if (pathname.startsWith("/money") || pathname.startsWith("/payments")) return "money";
  if (pathname.startsWith("/you")) return "you";
  if (
    pathname.startsWith("/home") ||
    pathname.startsWith("/send") ||
    pathname.startsWith("/transfer") ||
    pathname.startsWith("/ops")
  ) {
    return "home";
  }
  return null;
}

export function GlassNav() {
  const { user } = useSession();
  const pathname = usePathname();
  if (!user) return null;
  const active = currentTab(pathname);

  return (
    <nav
      aria-label="Primary"
      className="liquid-glass fixed inset-x-4 bottom-4 z-40 flex items-center gap-1 rounded-[24px] px-2 py-2 md:inset-x-auto md:top-4 md:bottom-4 md:left-4 md:w-60 md:flex-col md:items-stretch md:gap-1 md:rounded-[20px] md:px-3 md:py-4"
    >
      {tabs.map((tab) => {
        const on = active === tab.match;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={on ? "page" : undefined}
            className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-[12px] text-[14px] transition-colors md:flex-none md:justify-start md:px-3 ${
              on ? "bg-fog-100/15 text-fog-100" : "text-fog-300 hover:bg-fog-100/10 hover:text-fog-100"
            }`}
          >
            <TabIcon name={tab.match} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function TabIcon({ name }: { name: TabMatch }) {
  const common = "size-[22px] shrink-0";
  if (name === "home") {
    return (
      <svg viewBox="0 0 24 24" className={common} aria-hidden="true">
        <path
          d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "money") {
    return (
      <svg viewBox="0 0 24 24" className={common} aria-hidden="true">
        <rect
          x="3"
          y="6"
          width="18"
          height="12"
          rx="2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <circle cx="12" cy="12" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className={common} aria-hidden="true">
      <circle cx="12" cy="8" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M5.5 19.5c1.2-3 3.4-4.5 6.5-4.5s5.3 1.5 6.5 4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ShellInset({ children }: { children: ReactNode }) {
  const { user } = useSession();
  return (
    <div className={user ? "flex flex-1 flex-col pb-24 md:pb-8 md:pl-64" : "flex flex-1 flex-col"}>
      {children}
    </div>
  );
}
