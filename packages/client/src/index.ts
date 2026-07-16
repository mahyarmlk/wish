export { createClient } from "./client";
export type { ClientOptions, FlarebaseClient } from "./client";

export { AuthApi } from "./auth";
export type { AuthResult, SignInInput, SignUpInput } from "./auth";

export { StorageApi } from "./storage";
export type { UploadedFile, UploadInput } from "./storage";

export { RealtimeApi, RealtimeSocket } from "./realtime";
export type { RealtimeEvent } from "./realtime";

export { FlarebaseClientError, isFlarebaseClientError } from "./errors";

export { localStorageTokenStore, memoryTokenStore } from "./http";
export type { TokenStore } from "./http";

export type {
  ActionClient,
  ActionInput,
  ActionResult,
  ClientApp,
  DbClient,
  TableApi,
} from "./types";

// Re-export the shared filter/list types so client apps rarely need @flarebase/core.
export type { ListQuery, OrderBy, ScalarFilter, Serialized, Where } from "@flarebase/core";
