import { formatPaise } from "@/lib/format";

export function SimStamp({
  tone = "dark",
  label = "SIM",
  className = "",
}: {
  tone?: "dark" | "paper";
  label?: string;
  className?: string;
}) {
  const palette =
    tone === "paper"
      ? "border-stamp/70 text-stamp"
      : "border-stamp-light/60 text-stamp-light";
  return (
    <span
      aria-hidden="true"
      className={`inline-block -rotate-3 select-none rounded-[2px] border px-1 py-px font-mono text-[9px] leading-[12px] tracking-[0.08em] ${palette} ${className}`}
    >
      {label}
    </span>
  );
}

export function Money({
  paise,
  tone = "dark",
  stamp = true,
  className = "",
}: {
  paise: number;
  tone?: "dark" | "paper";
  stamp?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-baseline gap-2 ${className}`}>
      <span className="tabular-nums">{formatPaise(paise)}</span>
      {stamp ? <SimStamp tone={tone} /> : null}
    </span>
  );
}
