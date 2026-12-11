export type PaymentPhase =
  | "processing"
  | "success"
  | "failed"
  | "pending"
  | "unknown";

/**
 * Only the backend state decides the screen. Nothing is inferred from a click.
 */
export function paymentPhase(status: string): PaymentPhase {
  switch (status.toUpperCase()) {
    case "COMPLETED":
      return "success";
    case "FAILED":
    case "REVERSED":
      return "failed";
    case "PENDING":
      return "pending";
    case "UNKNOWN":
      return "unknown";
    default:
      return "processing";
  }
}

export const phaseCopy: Record<
  PaymentPhase,
  { label: string; line: string }
> = {
  processing: {
    label: "Processing",
    line: "PayNet has not reported a final state for this payment.",
  },
  success: {
    label: "Success",
    line: "PayNet reports this payment completed.",
  },
  failed: {
    label: "Failed",
    line: "PayNet reports this payment failed. No real money is transferred.",
  },
  pending: {
    label: "Pending",
    line: "The bank has not answered yet. Pending is not success.",
  },
  unknown: {
    label: "Unknown",
    line: "The outcome is unknown. PayNet will not assume success or failure.",
  },
};

export function canCheckStatus(status: string): boolean {
  const phase = paymentPhase(status);
  return phase === "pending" || phase === "unknown";
}
