import type { FlarebaseErrorCode } from "@flarebase/core";

/** Error thrown by every client API when the server returns `{ ok: false }`. */
export class FlarebaseClientError extends Error {
  readonly code: FlarebaseErrorCode | string;
  readonly details?: unknown;
  readonly status: number;

  constructor(init: { code: string; message: string; details?: unknown; status: number }) {
    super(init.message);
    this.name = "FlarebaseClientError";
    this.code = init.code;
    this.details = init.details;
    this.status = init.status;
  }

  /** zod issue list, present when `code === "VALIDATION"`. */
  get validationIssues(): { path: string; message: string }[] | undefined {
    const details = this.details as { issues?: { path: string; message: string }[] } | undefined;
    return details?.issues;
  }
}

export function isFlarebaseClientError(value: unknown): value is FlarebaseClientError {
  return value instanceof FlarebaseClientError;
}
