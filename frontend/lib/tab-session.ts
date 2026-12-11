const KEY = "paynet_tab_token";

export function tabToken(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(KEY);
}

export function setTabToken(token: string) {
  sessionStorage.setItem(KEY, token);
}

export function clearTabToken() {
  sessionStorage.removeItem(KEY);
}
