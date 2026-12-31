export interface User {
  username: string;
  role: "office" | "department";
  dept: string | null;
  name: string;
  must_change: boolean;
  waiting: number;
}

export interface Term {
  year: string;
  start: number;
  name: string;
}

/** Something the portal says about what it has just done. */
export interface Message { kind: "success" | "info" | "warning" | "error"; text: string; }

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const TAB_TOKEN_KEY = "tlep_tab_token";

export function getTabToken(): string {
  try {
    return window.sessionStorage.getItem(TAB_TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setTabToken(token?: string | null) {
  try {
    if (token) window.sessionStorage.setItem(TAB_TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TAB_TOKEN_KEY);
  } catch { /* storage blocked */ }
}

/** Written when a tab signs out, so that the other tabs of the same login do too. */
export const SIGNED_OUT = "tlep_signed_out";

// "Another login" opens the sign-in page: never with the login of the tab it came from
if (window.location.pathname === "/login" && new URLSearchParams(window.location.search).has("another")) setTabToken(null);

export function clearTabToken() {
  setTabToken(null);
}

/** Which area of the portal this tab is showing: lets the server pick the matching role cookie. */
export function portalArea(): "office" | "department" | "" {
  const p = window.location.pathname || "";
  if (p.startsWith("/office")) return "office";
  if (p.startsWith("/department")) return "department";
  return "";
}

function authHeaders(base: Record<string, string> = {}): Record<string, string> {
  const h = { ...base };
  const tok = getTabToken();
  const area = portalArea();
  if (tok) h["Authorization"] = `Bearer ${tok}`;
  if (area) h["X-Portal-Area"] = area;
  return h;
}

export async function api<T = Record<string, unknown>>(
  url: string,
  options: { method?: string; body?: unknown; form?: FormData } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  const init: RequestInit = {
    method: options.method || (options.body !== undefined || options.form ? "POST" : "GET"),
    credentials: "same-origin",
  };
  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  init.headers = authHeaders(headers);
  const r = await fetch(url, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok === false) {
    if (r.status === 413 && !data.error) data.error = "This file is too large to upload here. The most is about 4 MB. Save it as Word, or with smaller pictures.";
    const isAuthCheck = url.startsWith("/api/login") || url.startsWith("/api/me") || url.startsWith("/api/logout");
    if (!isAuthCheck && (r.status === 401 || (r.status === 403 && data.error === "You cannot open this with your login."))) {
      window.dispatchEvent(new CustomEvent("tlep-auth-lost", { detail: { status: r.status, message: data.error } }));
    }
    throw new ApiError(data.error || `Request failed (${r.status})`, r.status, data);
  }
  return data as T;
}

/** Download a file using this tab's own Bearer token (falls back cleanly to role cookie on right-click). */
export async function downloadFile(url: string, fallbackName = "download"): Promise<void> {
  const r = await fetch(url, { credentials: "same-origin", headers: authHeaders() });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) {
      window.dispatchEvent(new CustomEvent("tlep-auth-lost", { detail: { status: r.status, message: data.error } }));
    }
    throw new ApiError(data.error || `Download failed (${r.status})`, r.status, data);
  }
  const cd = r.headers.get("Content-Disposition") || "";
  const m = cd.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
  const name = m ? decodeURIComponent(m[1] || m[2]) : fallbackName;
  const blob = await r.blob();
  const obj = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = obj;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(obj);
}

export function fmtWhen(iso?: string | null): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
