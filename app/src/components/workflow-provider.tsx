"use client";

import { useEffect, useReducer, useRef } from "react";
import type { ReactNode } from "react";
import { WorkflowContext } from "@/hooks/use-workflow";
import { appStateReducer, initialAppState } from "@/lib/app-state";
import {
  loadAppData,
  saveAppData,
  type StorageAdapter,
} from "@/lib/storage";
import { restoreBackupData } from "@/lib/backup";
import type { AppData } from "@/types/domain";

interface WorkflowProviderProps {
  children: ReactNode;
}

function browserStorage(): StorageAdapter {
  return window.localStorage;
}

export function WorkflowProvider({ children }: WorkflowProviderProps) {
  const [state, dispatch] = useReducer(appStateReducer, initialAppState);
  const storageRef = useRef<StorageAdapter | null>(null);

  useEffect(() => {
    let active = true;
    try {
      const storage = browserStorage();
      storageRef.current = storage;
      const result = loadAppData(storage);
      if (!active) return;
      if (result.kind === "error") {
        dispatch({ type: "hydrationFailed", error: result.error });
      } else {
        dispatch({
          type: "hydrate",
          data: result.data,
          source: result.kind,
        });
      }
    } catch (error) {
      if (active) {
        dispatch({
          type: "hydrationFailed",
          error:
            error instanceof Error
              ? `Could not access browser storage: ${error.message}`
              : "Could not access browser storage.",
        });
      }
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (state.hydration !== "ready" || state.data === null) return;
    const storage = storageRef.current;
    if (storage === null) {
      dispatch({
        type: "persistenceFailed",
        error: "Browser storage is not available; changes are not persisted.",
      });
      return;
    }

    try {
      saveAppData(storage, state.data);
      dispatch({ type: "persistenceSucceeded" });
    } catch (error) {
      dispatch({
        type: "persistenceFailed",
        error:
          error instanceof Error ? error.message : "Could not save application data.",
      });
    }
  }, [state.data, state.hydration]);

  const restoreData = (data: AppData): { ok: boolean; error?: string } => {
    try {
      if (state.hydration !== "ready" || state.data === null) {
        throw new Error("Application data is not ready to restore.");
      }
      const storage = storageRef.current;
      if (storage === null) {
        throw new Error("Browser storage is not available.");
      }
      restoreBackupData(data, storage);
      dispatch({ type: "restoreData", data });
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not restore backup.";
      dispatch({ type: "restoreFailed", error: message });
      return { ok: false, error: message };
    }
  };

  return (
    <WorkflowContext.Provider value={{ state, dispatch, restoreData }}>
      {state.hydrationError !== null && (
        <p role="alert" className="border-b border-destructive/30 bg-destructive/5 px-6 py-3 text-sm text-destructive">
          Saved data could not be loaded. Existing browser data was left
          unchanged. {state.hydrationError}
        </p>
      )}
      {children}
      {state.persistenceError !== null && (
        <p role="alert" className="border-t border-destructive/30 bg-destructive/5 px-6 py-3 text-sm text-destructive">
          Changes could not be saved to this browser. {state.persistenceError}
        </p>
      )}
    </WorkflowContext.Provider>
  );
}
