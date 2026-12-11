const rupeeGrouping = new Intl.NumberFormat("en-IN");

const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Display only. The wire value stays integer paise; no float maths.
 */
export function formatPaise(paise: number): string {
  const negative = paise < 0;
  const absolute = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(absolute / 100);
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${negative ? "−" : ""}₹${rupeeGrouping.format(rupees)}.${fraction}`;
}

export type ParsedAmount =
  | { ok: true; paise: number }
  | { ok: false; error: string };

/**
 * Rupees to integer paise without floating point. Splits on the dot.
 */
export function parseRupees(input: string): ParsedAmount {
  const cleaned = input.replace(/[,\s₹]/g, "");
  if (cleaned.length === 0) {
    return { ok: false, error: "Enter an amount in rupees" };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: "Use rupees and up to 2 decimal places" };
  }
  const [rupeesPart, paisePart = ""] = cleaned.split(".");
  if (rupeesPart.length > 12) {
    return { ok: false, error: "Amount is too large for the simulator" };
  }
  const rupees = Number(rupeesPart);
  const paise = rupees * 100 + Number(paisePart.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise)) {
    return { ok: false, error: "Amount is too large for the simulator" };
  }
  if (paise <= 0) {
    return { ok: false, error: "Amount must be more than zero" };
  }
  return { ok: true, paise };
}

export function formatDateTime(iso: string | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTime.format(date);
}

export function maskAccount(account: {
  id?: string;
  masked_account?: string;
  account_number?: string;
}): string {
  if (account.masked_account) return account.masked_account;
  const source = account.account_number ?? account.id ?? "";
  const tail = source.replace(/[^a-zA-Z0-9]/g, "").slice(-4);
  return tail ? `•••• ${tail}` : "••••";
}

export function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}
