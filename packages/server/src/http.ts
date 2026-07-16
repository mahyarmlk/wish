import { serialize, toFlarebaseError } from "@flarebase/core";

/**
 * The Flarebase wire envelope. Every endpoint (actions, CRUD, storage) speaks it:
 *   success: { ok: true,  data: T }
 *   failure: { ok: false, error: { code, message, details? } }
 * Generated clients unwrap it into native return values / exceptions.
 */
export function jsonOk<T>(data: T, init?: ResponseInit): Response {
  return Response.json({ ok: true, data: serialize(data) }, init);
}

export function jsonError(err: unknown): Response {
  const e = toFlarebaseError(err);
  if (e.code === "INTERNAL") console.error("[flarebase] internal error:", e.message);
  return Response.json({ ok: false, error: e.toJSON() }, { status: e.status });
}

export async function readJsonBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON"), { __badJson: true });
  }
}
