export type StorageMode = "database" | "browser";

export function resolveStorageMode(
  configured: string | undefined,
  hasDatabaseConfiguration: boolean,
): StorageMode {
  if (configured === "database" || configured === "browser") return configured;
  if (configured) {
    throw new Error("APP_STORAGE_MODE must be either 'database' or 'browser'.");
  }
  return hasDatabaseConfiguration ? "database" : "browser";
}
