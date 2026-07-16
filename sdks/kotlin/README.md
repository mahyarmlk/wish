# Flarebase Kotlin SDK

First-class, fully type-safe Kotlin Multiplatform client for Flarebase backends.
Targets: **JVM, Android, iOS** (iOS is also the bridge for Swift consumption).

The SDK has two layers:

| Layer | Source | Contents |
|---|---|---|
| **Runtime** | hand-written (`src/commonMain/kotlin/dev/flarebase/client`) | transport, auth, storage, realtime, filter builders |
| **Generated** | `flarebase codegen --lang kotlin` (`.../generated`) | `@Serializable` models + typed action/db facades for *your* app |

## Regenerate the client for your app

From your Flarebase project (e.g. `examples/starter`):

```bash
pnpm codegen:kotlin
# = flarebase codegen --lang kotlin --app src/app.ts \
#     --out ../../sdks/kotlin/src/commonMain/kotlin/dev/flarebase/generated \
#     --package dev.flarebase.generated
```

This rewrites `FlarebaseGenerated.kt` and emits `flarebase.manifest.json`
(the language-neutral IR — inspect it to see exactly what codegen understood).

## Usage

```kotlin
import dev.flarebase.client.FlarebaseClient
import dev.flarebase.generated.api
import dev.flarebase.generated.NotesCreateInput
import dev.flarebase.generated.NotesUpdateInput

val client = FlarebaseClient("https://api.myapp.com")

// Auth (Better-Auth, bearer token stored on the transport)
client.auth.signUp("ada@example.com", "correct-horse-battery-staple", name = "Ada")
client.auth.signIn("ada@example.com", "correct-horse-battery-staple")

// Actions — inputs and outputs are generated data classes
val note = client.api.actions.notes.create(
    NotesCreateInput(title = "Hello from Kotlin", body = "typesafe!", isPublic = true)
)
println(note.id)          // NotesRow, straight from your drizzle table
val notes = client.api.actions.notes.list()

// Auto-CRUD with the filter DSL (row-level policies enforced server-side)
val public = client.api.db.notes.list(
    where = and(eq("isPublic", true), like("title", "%Kotlin%")),
    limit = 20,
)

// Storage (two-step upload via one-time URLs)
val uploaded = client.storage.upload(bytes, contentType = "image/png")

// Realtime (websocket via the RealtimeGateway Durable Object)
val rt = client.realtime.connect()
val off = rt.subscribe("notes") { event -> println(event.event) }

// Errors
try {
    client.api.actions.notes.get(NotesGetInput("missing"))
} catch (e: FlarebaseException) {
    if (e.isNotFound) println("no such note")
}
```

## Consuming from your own Gradle project

Copy this module (or publish it) and add the dependencies:

```kotlin
// settings.gradle.kts
include(":flarebase-sdk")
```

```kotlin
// build.gradle.kts (your app)
commonMain.dependencies {
    implementation(project(":flarebase-sdk"))
}
```

Then run `flarebase codegen --lang kotlin --out <your module>/src/commonMain/kotlin/<pkg>`
with `--package <your.pkg>` and use `client.api` as above.

## Type mapping (zod → Kotlin)

| zod | Kotlin |
|---|---|
| `z.string()` | `String` |
| `z.number().int()` | `Int` |
| `z.number()` | `Double` |
| `z.boolean()` | `Boolean` |
| `z.date()` / `z.iso.datetime()` | `kotlinx.datetime.Instant` |
| `z.enum([...])` | `enum class` |
| `z.literal(x)` | primitive type of `x` |
| `z.array(T)` | `List<T>` |
| `z.record(z.string(), T)` | `Map<String, T>` |
| `z.object({...})` | `@Serializable data class` |
| `z.discriminatedUnion(...)` | `sealed class` + `@JsonClassDiscriminator` |
| `T.nullable()` / `T.optional()` | `T?` / `T? = null` |
| action without `output` | `JsonElement` (add `output:` for precise types) |

Structurally identical schemas are emitted **once** and shared.

## Swift

The iOS targets of this module are consumable from Swift via KMP interop today.
A native Swift emitter (`flarebase codegen --lang swift`) currently emits
`Codable` models (experimental); the full Swift client is on the roadmap —
see `docs/roadmap.md`.
