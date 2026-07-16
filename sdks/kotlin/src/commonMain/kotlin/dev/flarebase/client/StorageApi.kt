package dev.flarebase.client

import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

@Serializable
public data class UploadGrant(
    val key: String,
    val uploadUrl: String,
    val expiresIn: Int,
)

public data class UploadedFile(
    val key: String,
    val url: String,
    val size: Long,
    val contentType: String,
)

/** Two-step R2 upload flow: request a one-time upload URL, then PUT the bytes. */
public class StorageApi internal constructor(private val transport: Transport) {

    public suspend fun upload(
        data: ByteArray,
        contentType: String = "application/octet-stream",
        key: String? = null,
    ): UploadedFile {
        val grant = transport.call<UploadGrant>(
            "POST",
            "/storage/uploads",
            bodyOf("key" to key, "contentType" to contentType, "size" to data.size),
        )

        val response = transport.rawBytes("PUT", grant.uploadUrl, data, ContentType.parse(contentType))
        val text = response.bodyAsText()
        val json = runCatching { FlarebaseJson.parseToJsonElement(text).jsonObject }.getOrNull()
        val ok = json?.get("ok")?.jsonPrimitive?.content == "true"
        if (!ok) {
            val error = json?.get("error")?.jsonObject
            throw FlarebaseException(
                code = error?.get("code")?.jsonPrimitive?.content ?: "INTERNAL",
                message = error?.get("message")?.jsonPrimitive?.content ?: "Upload failed",
                status = response.status.value,
            )
        }
        val dataObj = json!!["data"]!!.jsonObject
        return UploadedFile(
            key = dataObj["key"]!!.jsonPrimitive.content,
            url = fileUrl(dataObj["key"]!!.jsonPrimitive.content),
            size = dataObj["size"]!!.jsonPrimitive.content.toLong(),
            contentType = dataObj["contentType"]!!.jsonPrimitive.content,
        )
    }

    public fun fileUrl(key: String): String = "${transport.baseUrl}/storage/files/$key"

    public suspend fun download(key: String): ByteArray {
        val response = transport.rawBytes("GET", "/storage/files/$key", null, null)
        if (response.status.value != 200) {
            throw FlarebaseException(
                code = if (response.status.value == 404) "NOT_FOUND" else "INTERNAL",
                message = "Download failed for \"$key\" (HTTP ${response.status.value})",
                status = response.status.value,
            )
        }
        return response.readBytes()
    }

    public suspend fun delete(key: String) {
        transport.call<kotlinx.serialization.json.JsonObject>("DELETE", "/storage/files/$key")
    }
}
