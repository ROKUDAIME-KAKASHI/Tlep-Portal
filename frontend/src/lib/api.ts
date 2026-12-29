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

export async function api<T = Record<string, unknown>>(
  url: string,
  options: { method?: string; body?: unknown; form?: FormData } = {}
): Promise<T> {
  const init: RequestInit = {
    method: options.method || (options.body !== undefined || options.form ? "POST" : "GET"),
    credentials: "same-origin",
  };
  if (options.form) {
    init.body = options.form;
  } else if (options.body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(options.body);
  }
  const r = await fetch(url, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok === false) {
    if (r.status === 413 && !data.error) data.error = "This file is too large to upload here. The most is about 4 MB. Save it as Word, or with smaller pictures.";
    throw new ApiError(data.error || `Request failed (${r.status})`, r.status, data);
  }
  return data as T;
}

export function fmtWhen(iso?: string | null): string {
  if (!iso) return "–";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}
