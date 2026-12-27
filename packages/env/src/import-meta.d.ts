interface ImportMetaEnv {
  readonly VITE_SERVER_URL: string;
  readonly [key: string]: string | boolean | number | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
