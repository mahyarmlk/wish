/**
 * Serialization rules for the Flarebase wire protocol.
 *
 * Everything crossing the wire is JSON. Non-JSON-native values map as follows:
 *   Date          -> ISO-8601 string
 *   bigint        -> decimal string
 *   Uint8Array    -> base64 string
 *   Map<K,V>      -> plain object
 *   functions     -> dropped (type-level: `never`)
 *
 * `Serialized<T>` mirrors those rules at the type level so the TypeScript
 * client knows that e.g. a `Date` returned from an action arrives as `string`.
 */
export type Serialized<T> = T extends Date
  ? string
  : T extends bigint
    ? string
    : T extends Uint8Array | ArrayBuffer
      ? string
      : T extends string | number | boolean | null | undefined
        ? T
        : T extends (...args: never[]) => unknown
          ? never
          : T extends ReadonlyMap<infer K, infer V>
            ? Record<string & K, Serialized<V>>
            : T extends ReadonlyArray<infer U>
              ? Serialized<U>[]
              : T extends object
                ? {
                    [K in keyof T as T[K] extends (...args: never[]) => unknown
                      ? never
                      : K]: Serialized<T[K]>;
                  }
                : T;

/** Runtime counterpart of {@link Serialized}. Safe on already-plain JSON. */
export function serialize<T>(value: T): Serialized<T> {
  return serializeValue(value) as Serialized<T>;
}

function serializeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return base64Encode(value);
  if (Array.isArray(value)) return value.map(serializeValue);
  if (value instanceof Map) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of value) out[String(k)] = serializeValue(v);
    return out;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v !== "function") out[k] = serializeValue(v);
    }
    return out;
  }
  return value;
}

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
