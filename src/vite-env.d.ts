/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BUNDLED_APP?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
