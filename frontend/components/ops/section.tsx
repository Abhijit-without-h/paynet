import type { ReactNode } from "react";

/**
 * Quiet ledger heading: one hairline, a sentence-case label, optional meta.
 */
export function OpsSection({
  id,
  title,
  meta,
  children,
}: {
  id: string;
  title: string;
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-fog-100/10 pb-2">
        <h2 id={id} className="text-[12px] text-fog-400">
          {title}
        </h2>
        {meta ? (
          <span className="font-mono text-[11px] text-fog-500">{meta}</span>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}
