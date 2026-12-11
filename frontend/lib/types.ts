export type Role = "customer" | "admin";

export interface User {
  id: string;
  username: string;
  display_name: string;
  role: Role;
}

export interface Bank {
  id: string;
  code: string;
  display_name: string;
  vpa_suffix?: string;
  enabled?: boolean;
  sim_delay_ms?: number;
  sim_mode?: string;
}

export interface BankRef {
  id?: string;
  code?: string;
  display_name?: string;
}

export interface Account {
  id: string;
  status?: string;
  bank_id?: string;
  bank_code?: string;
  bank_name?: string;
  bank?: BankRef;
  balance_paise?: number;
  masked_account?: string;
  account_number?: string;
  vpa?: string;
}

export interface Vpa {
  id: string;
  address: string;
  status?: string;
  account_id?: string;
  bank_id?: string;
  bank_name?: string;
}

export interface Friend {
  vpa: string;
  display_name: string;
  bank_display_name: string;
}

export interface VpaResolution {
  vpa: string;
  display_name: string;
  bank_display_name: string;
  status: string;
}

export interface Payment {
  id: string;
  status: string;
  amount_paise: number;
  sender_vpa: string;
  recipient_vpa: string;
  sender_bank: string;
  recipient_bank: string;
  created_at: string;
  updated_at: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function unwrap(raw: unknown, key: string): Record<string, unknown> {
  if (isRecord(raw) && isRecord(raw[key])) return raw[key];
  return isRecord(raw) ? raw : {};
}

export function collection<T>(raw: unknown, ...keys: string[]): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (isRecord(raw)) {
    for (const key of [...keys, "items", "results", "data"]) {
      const value = raw[key];
      if (Array.isArray(value)) return value as T[];
    }
  }
  return [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function asUser(raw: unknown): User {
  const row = unwrap(raw, "user");
  return {
    id: text(row.id),
    username: text(row.username),
    display_name: text(row.display_name, text(row.username, "User")),
    role: row.role === "admin" ? "admin" : "customer",
  };
}

export function asAccounts(raw: unknown): Account[] {
  return collection<Record<string, unknown>>(raw, "accounts").map((row) => ({
    id: text(row.id),
    status: optionalText(row.status),
    bank_id: optionalText(row.bank_id),
    bank_code: optionalText(row.bank_code),
    bank_name: optionalText(row.bank_name),
    bank: isRecord(row.bank) ? (row.bank as BankRef) : undefined,
    balance_paise:
      typeof row.balance_paise === "number" ? row.balance_paise : undefined,
    masked_account: optionalText(row.masked_account),
    account_number: optionalText(row.account_number),
    vpa: optionalText(row.vpa),
  }));
}

export function asBanks(raw: unknown): Bank[] {
  return collection<Record<string, unknown>>(raw, "banks").map((row) => ({
    id: text(row.id),
    code: text(row.code),
    display_name: text(row.display_name, text(row.code, "Bank")),
    vpa_suffix: optionalText(row.vpa_suffix),
    enabled: typeof row.enabled === "boolean" ? row.enabled : undefined,
    sim_delay_ms:
      typeof row.sim_delay_ms === "number" ? row.sim_delay_ms : undefined,
    sim_mode: optionalText(row.sim_mode),
  }));
}

export function asVpas(raw: unknown): Vpa[] {
  return collection<Record<string, unknown>>(raw, "vpas").map((row) => ({
    id: text(row.id),
    address: text(row.address, text(row.vpa)),
    status: optionalText(row.status),
    account_id: optionalText(row.account_id),
    bank_id: optionalText(row.bank_id),
    bank_name: optionalText(row.bank_name),
  }));
}

export function asPayment(raw: unknown): Payment {
  const row = unwrap(raw, "payment");
  return {
    id: text(row.id),
    status: text(row.status, "UNKNOWN"),
    amount_paise:
      typeof row.amount_paise === "number" ? row.amount_paise : 0,
    sender_vpa: text(row.sender_vpa),
    recipient_vpa: text(row.recipient_vpa),
    sender_bank: text(row.sender_bank),
    recipient_bank: text(row.recipient_bank),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function asPayments(raw: unknown): Payment[] {
  return collection<Record<string, unknown>>(raw, "payments").map(asPayment);
}

export function asFriends(raw: unknown): Friend[] {
  return collection<Record<string, unknown>>(raw, "friends").map((row) => ({
    vpa: text(row.vpa, text(row.address)),
    display_name: text(row.display_name, text(row.vpa, "Friend")),
    bank_display_name: text(row.bank_display_name, text(row.bank_name, "Bank")),
  }));
}

export function asPeople(raw: unknown): VpaResolution[] {
  return collection<Record<string, unknown>>(raw, "results").map((row) => asVpaResolution(row));
}

export function asVpaResolution(raw: unknown): VpaResolution {
  const row = unwrap(raw, "vpa");
  return {
    vpa: text(row.vpa, text(row.address)),
    display_name: text(row.display_name, text(row.name)),
    bank_display_name: text(row.bank_display_name, text(row.bank_name)),
    status: text(row.status, "ACTIVE"),
  };
}

export function accountBankName(account: Account, banks: Bank[]): string {
  if (account.bank?.display_name) return account.bank.display_name;
  if (account.bank_name) return account.bank_name;
  const match = banks.find(
    (bank) =>
      bank.id === account.bank_id || bank.code === account.bank_code,
  );
  return match?.display_name ?? account.bank_code ?? "Bank";
}

export function accountVpa(account: Account, vpas: Vpa[]): string | undefined {
  return (
    vpas.find((vpa) => vpa.account_id === account.id)?.address ?? vpas[0]?.address
  );
}
