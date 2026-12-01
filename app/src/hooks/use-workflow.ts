"use client";

import {
  createContext,
  useContext,
  useMemo,
  type Dispatch,
} from "react";
import type { AppData } from "@/types/domain";
import type { AppState, AppStateAction } from "@/lib/app-state";
import type { OperationCommand } from "@/lib/api-operations";
import type { StorageMode } from "@/lib/storage-mode";

export type { StorageMode } from "@/lib/storage-mode";

export interface Workflow {
  data: AppData | null;
  status: AppState["hydration"];
  source: AppState["source"];
  error: string | null;
  operationError: string | null;
  persistenceError: string | null;
  mode: StorageMode;
  revision: number | null;
  pending: boolean;
  conflict: boolean;
  run: (command: OperationCommand) => Promise<boolean>;
  restoreData: (data: AppData, rawBackup?: string) => Promise<boolean>;
  exportBackup: () => Promise<string>;
  reload: () => Promise<boolean>;
  dismissOperationError: () => void;
}

interface WorkflowContextValue {
  state: AppState;
  mode: StorageMode;
  dispatch: Dispatch<AppStateAction>;
  run: Workflow["run"];
  restoreData: Workflow["restoreData"];
  exportBackup: Workflow["exportBackup"];
  reload: Workflow["reload"];
}

export const WorkflowContext = createContext<WorkflowContextValue | null>(null);

export function useWorkflow(): Workflow {
  const value = useContext(WorkflowContext);
  if (value === null) {
    throw new Error("useWorkflow must be used within a WorkflowProvider.");
  }

  const { state, mode, dispatch, run, restoreData, exportBackup, reload } = value;
  return useMemo(
    () => ({
      data: state.data,
      status: state.hydration,
      source: state.source,
      error: state.hydrationError,
      operationError: state.operationError,
      persistenceError: state.persistenceError,
      mode,
      revision: state.revision,
      pending: state.pending,
      conflict: state.conflict,
      run,
      restoreData,
      exportBackup,
      reload,
      dismissOperationError() {
        dispatch({ type: "dismissOperationError" });
      },
    }),
    [dispatch, exportBackup, mode, reload, restoreData, run, state],
  );
}
