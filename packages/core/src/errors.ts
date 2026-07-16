/**
 * Flarebase error model. Every API error is transported in the envelope
 * `{ ok: false, error: { code, message, details? } }` so generated clients
 * (TypeScript, Kotlin, Swift) can map it onto a native exception type.
 */
export type FlarebaseErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "RATE_LIMITED"
  | "INTERNAL";

const STATUS_BY_CODE: Record<FlarebaseErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VALIDATION: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class FlarebaseError extends Error {
  readonly code: FlarebaseErrorCode;
  readonly details?: unknown;

  constructor(code: FlarebaseErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "FlarebaseError";
    this.code = code;
    this.details = details;
  }

  get status(): number {
    return STATUS_BY_CODE[this.code];
  }

  toJSON(): { code: FlarebaseErrorCode; message: string; details?: unknown } {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

export function isFlarebaseError(value: unknown): value is FlarebaseError {
  return value instanceof FlarebaseError;
}

export function toFlarebaseError(value: unknown): FlarebaseError {
  if (value instanceof FlarebaseError) return value;
  if (value instanceof Error) return new FlarebaseError("INTERNAL", value.message);
  return new FlarebaseError("INTERNAL", String(value));
}
