import { AuthApi } from "./auth";
import { HttpTransport, memoryTokenStore, type TokenStore } from "./http";
import { RealtimeApi } from "./realtime";
import { StorageApi } from "./storage";
import type { ActionClient, ClientApp, DbClient } from "./types";

export interface ClientOptions {
  /** Base URL of your deployed worker, e.g. "http://localhost:8787". */
  url: string;
  /**
   * Session token for `Authorization: Bearer` (native SDKs, or the token from
   * `auth.api.getSession()` / Better Auth cookie session when calling a separate API origin).
   */
  token?: string | null;
  /** Custom token persistence (default: in-memory). */
  tokenStore?: TokenStore;
  /** Observe token changes to persist them yourself. */
  onTokenChange?: (token: string | null) => void;
  /** Custom fetch implementation (React Native, tests, ...). */
  fetch?: typeof fetch;
  /** Passed to fetch. Use `"include"` for same-site cookie sessions. Default `"omit"`. */
  credentials?: RequestCredentials;
}

export interface FlarebaseClient<A extends ClientApp> {
  /** Your actions, fully typed: `client.actions.notes.create({ title: "..." })`. */
  readonly actions: ActionClient<A["actions"]>;
  /** Policy-guarded auto-CRUD over your tables: `client.db.notes.list({ where: ... })`. */
  readonly db: DbClient<A["schema"]["tables"]>;
  readonly auth: AuthApi;
  readonly storage: StorageApi;
  readonly realtime: RealtimeApi;
  setToken(token: string | null): void;
}

/**
 * Create a type-safe client for your app.
 *
 * ```ts
 * import { createClient } from "@flarebase/client";
 * import type { App } from "@my-app/server"; // `export type App = typeof app`
 *
 * const client = createClient<App>({ url: "https://api.myapp.com" });
 * await client.auth.signIn({ email, password });
 * const note = await client.actions.notes.create({ title: "Hello", body: "", isPublic: false });
 * //    ^? typed as the action's serialized return type — no codegen needed for TS
 * ```
 */
export function createClient<A extends ClientApp>(options: ClientOptions): FlarebaseClient<A> {
  const transport = new HttpTransport({
    baseUrl: options.url,
    tokenStore: options.tokenStore ?? memoryTokenStore(options.token ?? null),
    fetchImpl: options.fetch,
    credentials: options.credentials,
    onTokenChange: options.onTokenChange,
  });

  return {
    actions: createActionProxy(transport, []) as ActionClient<A["actions"]>,
    db: createDbProxy(transport) as DbClient<A["schema"]["tables"]>,
    auth: new AuthApi(transport),
    storage: new StorageApi(transport),
    realtime: new RealtimeApi(transport),
    setToken: (token) => transport.setToken(token),
  };
}

/** Builds the nested `client.actions.<group>.<name>()` call surface lazily. */
function createActionProxy(transport: HttpTransport, path: string[]): unknown {
  const callable = (input?: unknown) =>
    transport.call("POST", `/actions/${path.join(".")}`, input ?? {});
  return new Proxy(callable, {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      if (prop === "then") return undefined; // stay non-thenable under `await`
      return createActionProxy(transport, [...path, prop]);
    },
  });
}

/** Builds `client.db.<table>` facades lazily. */
function createDbProxy(transport: HttpTransport): unknown {
  return new Proxy(
    {},
    {
      get(_target, table) {
        if (typeof table !== "string") return undefined;
        const base = `/db/${table}`;
        return {
          list: (query?: unknown) => transport.call("POST", `${base}/list`, query ?? {}),
          first: async (query?: unknown) => {
            const rows = await transport.call<unknown[]>("POST", `${base}/list`, {
              ...(typeof query === "object" && query !== null ? query : {}),
              limit: 1,
            });
            return rows[0] ?? null;
          },
          insert: (values: unknown) => transport.call("POST", `${base}/insert`, { values }),
          insertMany: (values: unknown[]) => transport.call("POST", `${base}/insert`, { values }),
          update: (where: unknown, set: unknown) =>
            transport.call("POST", `${base}/update`, { where, set }),
          delete: (where: unknown) => transport.call("POST", `${base}/delete`, { where }),
        };
      },
    },
  );
}
