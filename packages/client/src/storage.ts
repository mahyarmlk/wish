import { FlarebaseClientError } from "./errors";
import type { HttpTransport } from "./http";

export interface UploadInput {
  key?: string;
  contentType?: string;
}

export interface UploadedFile {
  key: string;
  url: string;
  size: number;
  contentType: string;
}

/** Two-step R2 upload flow (request upload URL -> PUT bytes), fully typed. */
export class StorageApi {
  constructor(private readonly transport: HttpTransport) {}

  async upload(data: Blob | ArrayBuffer | Uint8Array, input: UploadInput = {}): Promise<UploadedFile> {
    const contentType =
      input.contentType ?? (data instanceof Blob && data.type ? data.type : "application/octet-stream");
    const size = data instanceof Blob ? data.size : data.byteLength;

    const grant = await this.transport.call<{ key: string; uploadUrl: string; expiresIn: number }>(
      "POST",
      "/storage/uploads",
      { key: input.key, contentType, size },
    );

    const body: BodyInit = data instanceof Uint8Array ? (data.slice().buffer as ArrayBuffer) : data;
    const res = await this.transport.raw("PUT", grant.uploadUrl, body, {
      "content-type": contentType,
    });
    const json = (await res.json().catch(() => null)) as {
      ok: boolean;
      data?: { key: string; size: number; contentType: string };
      error?: { code: string; message: string };
    } | null;
    if (!res.ok || !json?.ok || !json.data) {
      throw new FlarebaseClientError({
        code: json?.error?.code ?? "INTERNAL",
        message: json?.error?.message ?? `Upload failed (HTTP ${res.status})`,
        status: res.status,
      });
    }
    return {
      key: json.data.key,
      url: this.fileUrl(json.data.key),
      size: json.data.size,
      contentType: json.data.contentType,
    };
  }

  fileUrl(key: string): string {
    return `${this.transport.baseUrl}/storage/files/${key}`;
  }

  async download(key: string): Promise<Blob> {
    const res = await this.transport.raw("GET", `/storage/files/${key}`);
    if (!res.ok) {
      throw new FlarebaseClientError({
        code: res.status === 404 ? "NOT_FOUND" : "INTERNAL",
        message: `Download failed for "${key}" (HTTP ${res.status})`,
        status: res.status,
      });
    }
    return res.blob();
  }

  async delete(key: string): Promise<void> {
    await this.transport.call("DELETE", `/storage/files/${key}`);
  }
}
