"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { ReactNode } from "react";
import { WorkflowContext, type StorageMode } from "@/hooks/use-workflow";
import { appStateReducer, initialAppState } from "@/lib/app-state";
import {
  loadAppData,
  saveAppData,
  type StorageAdapter,
} from "@/lib/storage";
import { exportBackup, restoreBackupData } from "@/lib/backup";
import { createApiClient, ApiClientError } from "@/lib/api-client";
import {
  executeOperationCommand,
  validateOperationCommand,
  type OperationCommand,
} from "@/lib/api-operations";
import type { AppData, OperationContext } from "@/types/domain";

interface WorkflowProviderProps {
  children: ReactNode;
  mode: StorageMode;
}

function browserStorage(): StorageAdapter {
  return window.localStorage;
}

function operationContext(): OperationContext {
  return {
    now: () => new Date().toISOString(),
    createId: () => {
      if (!globalThis.crypto?.randomUUID) {
        throw new Error("A secure UUID generator is not available.");
      }
      return globalThis.crypto.randomUUID();
    },
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown application error.";
}

export function WorkflowProvider({ children, mode }: WorkflowProviderProps) {
  const [state, dispatch] = useReducer(appStateReducer, initialAppState);
  const storageRef = useRef<StorageAdapter | null>(null);
  const stateRef = useRef(state);
  const busyRef = useRef(false);
  const apiRef = useRef(createApiClient());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let active = true;
    if (mode === "database") {
      void apiRef.current.getWorkspace().then((snapshot) => {
        if (active) {
          dispatch({
            type: "hydrate",
            data: snapshot.data,
            source: "database",
            revision: snapshot.revision,
          });
        }
      }).catch((error: unknown) => {
        if (active) dispatch({ type: "hydrationFailed", error: errorText(error) });
      });
    } else {
      try {
        const storage = browserStorage();
        storageRef.current = storage;
        const result = loadAppData(storage);
        if (!active) return;
        if (result.kind === "error") {
          dispatch({ type: "hydrationFailed", error: result.error });
        } else {
          dispatch({ type: "hydrate", data: result.data, source: result.kind });
        }
      } catch (error) {
        if (active) {
          dispatch({
            type: "hydrationFailed",
            error: `Could not access browser storage: ${errorText(error)}`,
          });
        }
      }
    }
    return () => {
      active = false;
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== "browser" || state.hydration !== "ready" || state.data === null) return;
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
      dispatch({ type: "persistenceFailed", error: errorText(error) });
    }
  }, [mode, state.data, state.hydration]);

  const run = useCallback(async (input: OperationCommand): Promise<boolean> => {
    if (busyRef.current) return false;
    const current = stateRef.current;
    if (current.hydration !== "ready" || current.data === null) {
      dispatch({ type: "operationFailed", error: "Application data is not ready yet.", conflict: false });
      return false;
    }
    busyRef.current = true;
    dispatch({ type: "operationStarted" });
    try {
      const command = validateOperationCommand(input);
      if (mode === "database") {
        if (current.revision === null) throw new Error("The database workspace revision is unavailable. Reload the workspace.");
        const snapshot = await apiRef.current.runOperation(current.revision, command);
        dispatch({ type: "operationSucceeded", data: snapshot.data, revision: snapshot.revision });
      } else {
        const nextData = executeOperationCommand(current.data, command, operationContext());
        const storage = storageRef.current;
        if (!storage) throw new Error("Browser storage is not available.");
        saveAppData(storage, nextData);
        dispatch({ type: "localOperationSucceeded", data: nextData });
        dispatch({ type: "persistenceSucceeded" });
      }
      return true;
    } catch (error) {
      if (mode === "browser" && error instanceof Error && error.message.startsWith("Could not save application data:")) {
        dispatch({ type: "persistenceFailed", error: error.message });
      }
      dispatch({
        type: "operationFailed",
        error: errorText(error),
        conflict: error instanceof ApiClientError && error.conflict,
      });
      return false;
    } finally {
      busyRef.current = false;
    }
  }, [mode]);

  const reload = useCallback(async (): Promise<boolean> => {
    if (busyRef.current) return false;
    busyRef.current = true;
    dispatch({ type: "operationStarted" });
    try {
      if (mode === "database") {
        const snapshot = await apiRef.current.getWorkspace();
        dispatch({
          type: "hydrate",
          data: snapshot.data,
          source: "database",
          revision: snapshot.revision,
        });
      } else {
        const storage = browserStorage();
        storageRef.current = storage;
        const result = loadAppData(storage);
        if (result.kind === "error") throw new Error(result.error);
        dispatch({ type: "hydrate", data: result.data, source: result.kind });
      }
      return true;
    } catch (error) {
      dispatch({ type: "reloadFailed", error: errorText(error) });
      return false;
    } finally {
      busyRef.current = false;
    }
  }, [mode]);

  const restoreData = useCallback(async (
    data: AppData,
    rawBackup?: string,
  ): Promise<boolean> => {
    if (busyRef.current) return false;
    const current = stateRef.current;
    if (current.hydration !== "ready" || current.data === null) {
      dispatch({ type: "restoreFailed", error: "Application data is not ready to restore." });
      return false;
    }
    busyRef.current = true;
    dispatch({ type: "operationStarted" });
    try {
      if (mode === "database") {
        if (!rawBackup) throw new Error("The original backup document is required for database restoration.");
        if (current.revision === null) throw new Error("The database workspace revision is unavailable. Reload the workspace.");
        const snapshot = await apiRef.current.restoreBackup(current.revision, rawBackup);
        dispatch({ type: "operationSucceeded", data: snapshot.data, revision: snapshot.revision });
      } else {
        const storage = storageRef.current;
        if (!storage) throw new Error("Browser storage is not available.");
        restoreBackupData(data, storage);
        dispatch({ type: "localOperationSucceeded", data });
      }
      return true;
    } catch (error) {
      dispatch({
        type: "operationFailed",
        error: errorText(error),
        conflict: error instanceof ApiClientError && error.conflict,
      });
      return false;
    } finally {
      busyRef.current = false;
    }
  }, [mode]);

  const getBackup = useCallback(async (): Promise<string> => {
    const data = stateRef.current.data;
    if (!data) throw new Error("Application data is not ready to export.");
    return mode === "database" ? apiRef.current.getBackup() : exportBackup(data);
  }, [mode]);

  return (
    <WorkflowContext.Provider value={{
      state,
      mode,
      dispatch,
      run,
      restoreData,
      exportBackup: getBackup,
      reload,
    }}>
      {state.hydrationError !== null && (
        <p role="alert" className="border-b border-destructive/30 bg-destructive/5 px-6 py-3 text-sm text-destructive">
          {mode === "database" ? "The database workspace could not be loaded." : "Saved browser data could not be loaded."} {state.hydrationError}
          <button type="button" className="ml-3 underline" onClick={() => void reload()} disabled={state.pending}>Retry</button>
        </p>
      )}
      {children}
      {mode === "browser" && state.persistenceError !== null && (
        <p role="alert" className="border-t border-destructive/30 bg-destructive/5 px-6 py-3 text-sm text-destructive">
          Changes could not be saved to this browser. {state.persistenceError}
        </p>
      )}
    </WorkflowContext.Provider>
  );
}
