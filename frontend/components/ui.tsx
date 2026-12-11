import Link from "next/link";
import type { ReactNode } from "react";

export function PageFrame({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page-enter mx-auto w-full max-w-6xl px-6 py-6 md:py-10">
      <div className="flex flex-col gap-4 pb-6 sm:flex-row sm:items-end sm:justify-between md:pb-8">
        <div className="max-w-2xl">
          <h1 className="text-[24px] font-medium tracking-[-0.01em] text-fog-100">
            {title}
          </h1>
          {description ? (
            <div className="mt-2 text-[14px] leading-6 text-fog-300">
              {description}
            </div>
          ) : null}
        </div>
        {actions ? <div className="flex items-center gap-3">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function Notice({
  children,
  tone = "error",
  role,
}: {
  children: ReactNode;
  tone?: "error" | "info";
  role?: "alert" | "status";
}) {
  const border = tone === "error" ? "border-stamp" : "border-graphite-600";
  return (
    <div
      role={role}
      className={`border-l-2 ${border} bg-graphite-900 py-3 pl-4 pr-4 text-[13px] leading-5 text-fog-200`}
    >
      {children}
    </div>
  );
}

export function LoadingLines({ label = "Loading" }: { label?: string }) {
  return (
    <div aria-busy="true" className="space-y-4">
      <p className="text-[13px] text-fog-400">{label}</p>
      <div className="h-4 w-2/5 rounded-[2px] bg-graphite-800" />
      <div className="h-4 w-3/5 rounded-[2px] bg-graphite-800" />
      <div className="h-4 w-1/3 rounded-[2px] bg-graphite-800" />
    </div>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="border border-dashed border-graphite-600 px-6 py-8">
      <p className="text-[14px] font-medium text-fog-200">{title}</p>
      {children ? (
        <div className="mt-2 text-[13px] leading-5 text-fog-400">{children}</div>
      ) : null}
    </div>
  );
}

export function SignInPrompt({ what }: { what: string }) {
  return (
    <div className="border border-fog-100/10 bg-graphite-900 p-6">
      <p className="text-[14px] font-medium text-fog-100">Sign in to continue</p>
      <p className="mt-2 text-[13px] leading-5 text-fog-400">
        {what} is available after you sign in.
      </p>
      <Link
        href="/"
        className="mt-4 inline-block rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
      >
        Sign in
      </Link>
    </div>
  );
}

export function AdminOnly() {
  return (
    <div className="border border-fog-100/10 bg-graphite-900 p-6">
      <p className="text-[14px] font-medium text-fog-100">
        Operations is restricted
      </p>
      <p className="mt-2 text-[13px] leading-5 text-fog-400">
        Only an operations account can read metrics or change bank settings.
      </p>
      <Link
        href="/home"
        className="mt-4 inline-block rounded-[4px] text-[13px] text-fog-200 underline decoration-fog-500/60 underline-offset-4 hover:text-fog-100"
      >
        Return to account
      </Link>
    </div>
  );
}
