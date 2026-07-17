/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FLAREBASE_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
