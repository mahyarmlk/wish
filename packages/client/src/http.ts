import { serialize } from "@flarebase/core";
import { FlarebaseClientError } from "./errors";

/** Pluggable token persistence. Default: in-memory. Browser apps usually pass localStorage. */
export interface TokenStore {
  get(): string | null;
  set(token: string | null): void;
}

export function memoryTokenStore(initial: string | null = null): TokenStore {
  let token = initial;
  return {
    get: () => token,
    set: (t) => {
      token = t;
    },
  };
}

/** localStorage-backed token store for browsers. */
export function localStorageTokenStore(key = "flarebase.token"): TokenStore {
  return {
    get: () => globalThis.localStorage?.getItem(key) ?? null,
    set: (token) => {
      if (token === null) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, token);
    },
  };
}

interface Envelope {
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string; details?: unknown };
}

export class HttpTransport {
  readonly baseUrl: string;
  private readonly tokenStore: TokenStore;
  private readonly fetchImpl: typeof fetch;
  private readonly onTokenChange?: (token: string | null) => void;

  constructor(init: {
    baseUrl: string;
    tokenStore: TokenStore;
    fetchImpl?: typeof fetch;
    onTokenChange?: (token: string | null) => void;
  }) {
    this.baseUrl = init.baseUrl.replace(/\/+$/, "");
    this.tokenStore = init.tokenStore;
    this.fetchImpl = init.fetchImpl ?? fetch;
    this.onTokenChange = init.onTokenChange;
  }

  get token(): string | null {
    return this.tokenStore.get();
  }

  setToken(token: string | null): void {
    this.tokenStore.set(token);
    this.onTokenChange?.(token);
  }

  /** WebSocket base URL derived from the HTTP base URL. */
  get wsBaseUrl(): string {
    return this.baseUrl.replace(/^http/, "ws");
  }

  private authHeaders(): Record<string, string> {
    const token = this.tokenStore.get();
    return token ? { authorization: `Bearer ${token}` } : {};
  }

  /** Call an envelope endpoint and unwrap `data` (throws FlarebaseClientError otherwise). */
  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.raw(method, path, body === undefined ? undefined : JSON.stringify(serialize(body)), {
      "content-type": "application/json",
    });
    const envelope = (await res.json().catch(() => null)) as Envelope | null;
    if (!envelope || typeof envelope.ok !== "boolean") {
      throw new FlarebaseClientError({
        code: "INTERNAL",
        message: `Malformed response from ${path} (HTTP ${res.status})`,
        status: res.status,
      });
    }
    if (!envelope.ok) {
      throw new FlarebaseClientError({
        code: envelope.error?.code ?? "INTERNAL",
        message: envelope.error?.message ?? `HTTP ${res.status}`,
        details: envelope.error?.details,
        status: res.status,
      });
    }
    return envelope.data as T;
  }

  /** Raw request with auth headers attached; caller handles the response. */
  raw(method: string, path: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
    return this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: {
        // Better Auth CSRF requires Origin on cookie/auth POSTs; browsers send it
        // automatically, Node/RN/native clients do not.
        origin: this.baseUrl,
        ...this.authHeaders(),
        ...headers,
      },
      body,
    });
  }
}
