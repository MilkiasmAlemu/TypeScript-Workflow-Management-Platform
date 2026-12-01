"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import {
  APPEARANCE_KEY,
  parseAppearance,
  resolveAppearance,
  type AppearanceMode,
} from "@/lib/appearance";

export function AppearanceControl() {
  const [mode, setMode] = useState<AppearanceMode>("system");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = (nextMode: AppearanceMode) => {
      document.documentElement.classList.toggle(
        "dark",
        resolveAppearance(nextMode, media.matches) === "dark",
      );
    };
    try {
      const saved = parseAppearance(window.localStorage.getItem(APPEARANCE_KEY));
      apply(saved);
      queueMicrotask(() => {
        if (active) setMode(saved);
      });
    } catch {
      apply("system");
      queueMicrotask(() => {
        if (active) setError("Could not read the saved appearance preference.");
      });
    }
    const handlePreference = () => {
      if (mode === "system") apply("system");
    };
    media.addEventListener("change", handlePreference);
    return () => {
      active = false;
      media.removeEventListener("change", handlePreference);
    };
  }, [mode]);

  const update = (nextMode: AppearanceMode) => {
    setMode(nextMode);
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.classList.toggle(
      "dark",
      resolveAppearance(nextMode, prefersDark) === "dark",
    );
    try {
      window.localStorage.setItem(APPEARANCE_KEY, nextMode);
      setError("");
    } catch {
      setError("Appearance changed, but could not be saved in this browser.");
    }
  };

  return <div className="appearance-control">
    <span>Appearance</span>
    <div role="group" aria-label="Appearance mode">
      <button type="button" aria-label="System appearance" aria-pressed={mode === "system"} onClick={() => update("system")}><Monitor size={14} /></button>
      <button type="button" aria-label="Light appearance" aria-pressed={mode === "light"} onClick={() => update("light")}><Sun size={14} /></button>
      <button type="button" aria-label="Dark appearance" aria-pressed={mode === "dark"} onClick={() => update("dark")}><Moon size={14} /></button>
    </div>
    {error && <span role="alert">{error}</span>}
  </div>;
}
