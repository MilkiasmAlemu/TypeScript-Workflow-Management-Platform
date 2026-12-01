export type AppearanceMode = "system" | "light" | "dark";
export type ResolvedAppearance = "light" | "dark";

export const APPEARANCE_KEY = "service-desk.appearance";

export function parseAppearance(value: string | null): AppearanceMode {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveAppearance(
  mode: AppearanceMode,
  prefersDark: boolean,
): ResolvedAppearance {
  return mode === "system" ? (prefersDark ? "dark" : "light") : mode;
}
