import { paymentPhase, phaseCopy, type PaymentPhase } from "@/lib/status";

function dotClass(phase: PaymentPhase, tone: "dark" | "paper"): string {
  const accent = tone === "paper" ? "border-stamp bg-stamp" : "border-stamp bg-stamp";
  const neutral =
    tone === "paper" ? "border-ink-700 bg-ink-700" : "border-fog-200 bg-fog-200";
  switch (phase) {
    case "success":
      return neutral;
    case "failed":
      return accent;
    case "processing":
      return tone === "paper"
        ? "border-ink-500 bg-ink-500"
        : "border-fog-400 bg-fog-400";
    case "pending":
      return tone === "paper"
        ? "border-ink-700 bg-transparent"
        : "border-fog-300 bg-transparent";
    case "unknown":
      return tone === "paper"
        ? "border-ink-700 border-dashed bg-transparent"
        : "border-fog-300 border-dashed bg-transparent";
  }
}

export function PaymentStatus({
  status,
  tone = "dark",
  withState = false,
}: {
  status: string;
  tone?: "dark" | "paper";
  withState?: boolean;
}) {
  const phase = paymentPhase(status);
  const copy = phaseCopy[phase];
  const stateColor = tone === "paper" ? "text-ink-500" : "text-fog-500";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="inline-flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`inline-block size-2 rounded-full border ${dotClass(phase, tone)}`}
        />
        <span className="text-[13px] font-medium">{copy.label}</span>
      </span>
      {withState ? (
        <span className={`font-mono text-[11px] ${stateColor}`}>{status}</span>
      ) : null}
    </span>
  );
}
