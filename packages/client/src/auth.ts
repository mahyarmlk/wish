import type { AuthSession } from "@flarebase/core";
import { FlarebaseClientError } from "./errors";
import type { HttpTransport } from "./http";

export interface SignUpInput {
  email: string;
  password: string;
  name?: string;
}

export interface SignInInput {
  email: string;
  password: string;
}

export interface AuthResult {
  user: AuthSession["user"];
  token: string;
}

/**
 * Email/password auth against the Better-Auth endpoints.
 * The bearer plugin returns the session token both in the `set-auth-token`
 * response header and the JSON body; we store it and send it as
 * `Authorization: Bearer <token>` on every subsequent call.
 */
export class AuthApi {
  constructor(private readonly transport: HttpTransport) {}

  async signUp(input: SignUpInput): Promise<AuthResult> {
    return this.tokenEndpoint("/api/auth/sign-up/email", {
      email: input.email,
      password: input.password,
      name: input.name ?? input.email.split("@")[0],
    });
  }

  async signIn(input: SignInInput): Promise<AuthResult> {
    return this.tokenEndpoint("/api/auth/sign-in/email", input);
  }

  async signOut(): Promise<void> {
    try {
      // Better Auth returns its own JSON shape, not the Flarebase envelope.
      await this.transport.raw("POST", "/api/auth/sign-out", "{}", {
        "content-type": "application/json",
      });
    } finally {
      this.transport.setToken(null);
    }
  }

  /** Current session, or null when the token is missing/expired. */
  async getSession(): Promise<AuthSession | null> {
    if (!this.transport.token) return null;
    const res = await this.transport.raw("GET", "/api/auth/get-session");
    if (!res.ok) return null;
    const body = (await res.json()) as AuthSession | null;
    return body && "user" in body ? body : null;
  }

  get token(): string | null {
    return this.transport.token;
  }

  setToken(token: string | null): void {
    this.transport.setToken(token);
  }

  private async tokenEndpoint(path: string, body: unknown): Promise<AuthResult> {
    const res = await this.transport.raw("POST", path, JSON.stringify(body), {
      "content-type": "application/json",
    });
    const json = (await res.json().catch(() => null)) as
      | ({ token?: string; user?: AuthSession["user"] } & Record<string, unknown>)
      | null;
    if (!res.ok) {
      throw new FlarebaseClientError({
        code: res.status === 401 ? "UNAUTHORIZED" : "BAD_REQUEST",
        message: (json as { message?: string } | null)?.message ?? `Auth failed (HTTP ${res.status})`,
        status: res.status,
      });
    }
    const token = res.headers.get("set-auth-token") ?? json?.token ?? null;
    if (!token) {
      throw new FlarebaseClientError({
        code: "INTERNAL",
        message: "Auth endpoint did not return a session token",
        status: res.status,
      });
    }
    this.transport.setToken(token);
    return { user: (json?.user ?? null) as AuthSession["user"], token };
  }
}
