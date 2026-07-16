import { z } from "zod";
import type { TypeNode } from "@flarebase/core";

/**
 * Walk a zod v4 schema into the language-neutral TypeNode IR.
 *
 * Supported: strings (+z.iso.datetime), numbers (+int), booleans, dates,
 * enums, literals, arrays, tuples, objects, records, unions, discriminated
 * unions, nullable/optional/default/prefault/catch, and transparent wrappers
 * (brand/readonly/pipe). Refinements (.refine/.check) are transparent.
 * Custom transforms degrade to `{ kind: "any" }` (JsonElement in Kotlin,
 * AnyCodable in Swift) with a warning.
 */
export function zodToIR(schema: z.ZodTypeAny, warnings?: string[], path = "schema"): TypeNode {
  const def = defOf(schema);
  if (!def) {
    warnings?.push(`${path}: not a zod v4 schema, emitting "any"`);
    return { kind: "any" };
  }

  switch (def.type) {
    case "string": {
      const format = def.format ?? checkFormat(def, "string_format");
      return format === "datetime" || format === "date-time" ? { kind: "date" } : { kind: "string" };
    }
    case "number": {
      const format = def.format ?? checkFormat(def, "number_format");
      return { kind: "number", integer: typeof format === "string" && format.includes("int") };
    }
    case "boolean":
      return { kind: "boolean" };
    case "date":
      return { kind: "date" };
    case "bigint":
      return { kind: "string" };
    case "null":
    case "undefined":
    case "void":
      return { kind: "null" };
    case "any":
    case "unknown":
      return { kind: "any" };
    case "nan":
      return { kind: "number", integer: false };
    case "literal": {
      const values = (def.values ?? []).filter(
        (v): v is string | number | boolean | null =>
          v === null || ["string", "number", "boolean"].includes(typeof v),
      );
      if (values.length === 1) return { kind: "literal", value: values[0]! };
      return { kind: "union", of: values.map((value) => ({ kind: "literal", value })) };
    }
    case "enum":
      return { kind: "enum", values: Object.values(def.entries ?? {}) };
    case "array":
      return { kind: "array", of: zodToIR(def.element!, warnings, `${path}[]`) };
    case "tuple":
      return {
        kind: "tuple",
        of: (def.items ?? []).map((item, i) => zodToIR(item, warnings, `${path}[${i}]`)),
      };
    case "object":
      return {
        kind: "object",
        fields: Object.entries(def.shape ?? {}).map(([name, fieldSchema]) => ({
          name,
          type: zodToIR(fieldSchema, warnings, `${path}.${name}`),
          optional: isOptionalSchema(fieldSchema),
          nullable: isNullableSchema(fieldSchema),
        })),
      };
    case "record":
      return { kind: "record", value: zodToIR(def.valueType!, warnings, `${path}{}`) };
    case "union": {
      const node: TypeNode = {
        kind: "union",
        of: (def.options ?? []).map((o, i) => zodToIR(o, warnings, `${path}|${i}`)),
      };
      if (def.discriminator) node.discriminator = def.discriminator;
      return node;
    }
    case "nullable":
      return { kind: "nullable", of: zodToIR(def.innerType!, warnings, path) };
    case "optional":
      return { kind: "optional", of: zodToIR(def.innerType!, warnings, path) };
    case "default":
    case "prefault":
    case "catch":
    case "readonly":
      return zodToIR(def.innerType!, warnings, path);
    case "pipe":
      // .pipe()/ .transform(): follow the output side; custom transforms land
      // on the "transform"/"custom" case below.
      return def.out ? zodToIR(def.out, warnings, path) : { kind: "any" };
    case "transform":
    case "custom":
      warnings?.push(`${path}: custom transform has no static shape, emitting "any"`);
      return { kind: "any" };
    default:
      warnings?.push(`${path}: unsupported zod type "${def.type}", emitting "any"`);
      return { kind: "any" };
  }
}

function isOptionalSchema(schema: z.ZodTypeAny): boolean {
  const type = defOf(schema)?.type;
  return type === "optional" || type === "default" || type === "prefault" || type === "catch";
}

function isNullableSchema(schema: z.ZodTypeAny): boolean {
  const def = defOf(schema);
  if (!def) return false;
  if (def.type === "nullable") return true;
  if (
    def.type === "optional" ||
    def.type === "default" ||
    def.type === "prefault" ||
    def.type === "catch"
  ) {
    return def.innerType ? isNullableSchema(def.innerType) : false;
  }
  return false;
}

function checkFormat(def: V4Def, checkName: string): string | undefined {
  for (const check of def.checks ?? []) {
    const checkDef = check._zod?.def;
    if (checkDef?.check === checkName && typeof checkDef.format === "string") {
      return checkDef.format;
    }
  }
  return undefined;
}

function defOf(schema: z.ZodTypeAny): V4Def | undefined {
  return (schema as unknown as { _zod?: { def?: V4Def } })._zod?.def;
}

/** Structural view of zod v4 internals that this walker reads. */
interface V4Def {
  type: string;
  format?: string;
  checks?: { _zod?: { def?: { check?: string; format?: string } } }[];
  values?: unknown[];
  entries?: Record<string, string>;
  element?: z.ZodTypeAny;
  items?: z.ZodTypeAny[];
  shape?: Record<string, z.ZodTypeAny>;
  keyType?: z.ZodTypeAny;
  valueType?: z.ZodTypeAny;
  options?: z.ZodTypeAny[];
  discriminator?: string;
  innerType?: z.ZodTypeAny;
  in?: z.ZodTypeAny;
  out?: z.ZodTypeAny;
}
