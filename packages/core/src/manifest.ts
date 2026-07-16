/**
 * The Flarebase manifest: a language-neutral intermediate representation (IR)
 * of your app. `flarebase codegen` produces it from your zod schemas and
 * drizzle tables, and language emitters (Kotlin today, Swift next) consume it.
 *
 * It is emitted verbatim as `flarebase.manifest.json` next to generated code,
 * which makes codegen fully inspectable and debuggable.
 */
export type TypeNode =
  | { kind: "string" }
  | { kind: "number"; integer: boolean }
  | { kind: "boolean" }
  | { kind: "date" } // ISO-8601 string on the wire
  | { kind: "null" }
  | { kind: "any" } // untyped JSON (generated clients use JsonElement / AnyCodable)
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "enum"; values: string[] }
  | { kind: "array"; of: TypeNode }
  | { kind: "tuple"; of: TypeNode[] }
  | {
      kind: "object";
      fields: {
        name: string;
        type: TypeNode;
        /** may be absent from the JSON payload */
        optional: boolean;
        /** may be JSON null */
        nullable: boolean;
      }[];
    }
  | { kind: "record"; value: TypeNode }
  | {
      kind: "union";
      of: TypeNode[];
      /** discriminator property name for z.discriminatedUnion -> sealed class/enum */
      discriminator?: string;
    }
  | { kind: "nullable"; of: TypeNode }
  | { kind: "optional"; of: TypeNode };

export interface ActionManifestEntry {
  /** dotted RPC name, e.g. "notes.create" */
  name: string;
  auth: "required" | "public" | "optional";
  input: TypeNode;
  /** null when the action declares no output schema (generated clients fall back to untyped JSON) */
  output: TypeNode | null;
}

export interface TableManifestEntry {
  name: string;
  row: TypeNode;
  insert: TypeNode;
}

export interface JobManifestEntry {
  name: string;
  input: TypeNode;
}

export interface AppManifest {
  version: 1;
  generatedAt: string;
  actions: ActionManifestEntry[];
  tables: TableManifestEntry[];
  jobs: JobManifestEntry[];
  workflows: JobManifestEntry[];
}
