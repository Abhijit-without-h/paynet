import { tabToken } from "@/lib/tab-session";
import { isRecord } from "@/lib/types";

export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  requestId?: string;
  details?: unknown;

  constructor(
    status: number,
    message: string,
    code = "request_failed",
    requestId?: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

function messageFrom(payload: unknown): string | undefined {
  if (typeof payload === "string" && payload.trim()) return payload;
  if (!isRecord(payload)) return undefined;
  if (typeof payload.message === "string") return payload.message;
  if (typeof payload.detail === "string") return payload.detail;
  if (Array.isArray(payload.detail) && payload.detail.length > 0) {
    const first = payload.detail[0];
    if (isRecord(first) && typeof first.msg === "string") return first.msg;
  }
  return undefined;
}

async function parseBody(response: Response): Promise<unknown> {
  const body = await response.text();
  if (!body) return null;
  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

export interface TimedResult<T> {
  data: T;
  durationMs: number;
}

/**
 * The session cookie is the contract identity, so every call includes
 * credentials. When the backend also issues a tab token (the local demo
 * desk does), the tab sends it as a bearer token so two tabs can stay
 * signed in as different people. Responses are never cached.
 */
export async function apiTimed<T>(
  path: string,
  init: RequestInit = {},
): Promise<TimedResult<T>> {
  const started = performance.now();
  const token = tabToken();
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
      signal: init.signal ?? AbortSignal.timeout(20000),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ApiError(
        0,
        "The PayNet API did not answer in time.",
        "api_timeout",
      );
    }
    throw new ApiError(
      0,
      `The PayNet API is not reachable at ${API_BASE}.`,
      "network_error",
    );
  }

  const payload = await parseBody(response);
  const durationMs = Math.round(performance.now() - started);

  if (!response.ok) {
    const row = isRecord(payload) ? payload : {};
    throw new ApiError(
      response.status,
      messageFrom(payload) ?? `Request failed with status ${response.status}.`,
      typeof row.code === "string" ? row.code : "request_failed",
      typeof row.request_id === "string" ? row.request_id : undefined,
      row.details,
    );
  }

  return { data: payload as T, durationMs };
}

export async function api<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const result = await apiTimed<T>(path, init);
  return result.data;
}

export function postJson<T>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: "POST", body: JSON.stringify(body) });
}

export function errorLine(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Sign in to continue.";
    if (error.status === 403)
      return "That action is restricted to the operations identity.";
    if (error.status === 404)
      return "That record is not available.";
    return error.message;
  }
  return "Something went wrong. Try again.";
}
