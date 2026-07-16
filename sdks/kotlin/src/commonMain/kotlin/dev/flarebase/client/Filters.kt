package dev.flarebase.client

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject

/**
 * Builders for the auto-CRUD filter DSL, mirroring the TypeScript `Where<T>`:
 *
 * ```kotlin
 * client.api.db.notes.list(
 *     where = and(
 *         eq("isPublic", true),
 *         like("title", "%edge%"),
 *     ),
 *     limit = 20,
 * )
 * ```
 */
public fun eq(field: String, value: Any?): JsonObject = fieldFilter(field, "eq", value)
public fun ne(field: String, value: Any?): JsonObject = fieldFilter(field, "ne", value)
public fun gt(field: String, value: Any?): JsonObject = fieldFilter(field, "gt", value)
public fun gte(field: String, value: Any?): JsonObject = fieldFilter(field, "gte", value)
public fun lt(field: String, value: Any?): JsonObject = fieldFilter(field, "lt", value)
public fun lte(field: String, value: Any?): JsonObject = fieldFilter(field, "lte", value)
public fun like(field: String, pattern: String): JsonObject = fieldFilter(field, "like", pattern)
public fun isNull(field: String, value: Boolean = true): JsonObject = fieldFilter(field, "isNull", value)
public fun inList(field: String, values: List<Any?>): JsonObject =
    buildJsonObject {
        putJsonObject(field) {
            putJsonArray("in") { values.forEach { add(anyToJson(it)) } }
        }
    }

public fun and(vararg filters: JsonObject): JsonObject =
    buildJsonObject { putJsonArray("and") { filters.forEach { add(it) } } }

public fun or(vararg filters: JsonObject): JsonObject =
    buildJsonObject { putJsonArray("or") { filters.forEach { add(it) } } }

private fun fieldFilter(field: String, op: String, value: Any?): JsonObject =
    buildJsonObject {
        putJsonObject(field) { put(op, anyToJson(value)) }
    }
