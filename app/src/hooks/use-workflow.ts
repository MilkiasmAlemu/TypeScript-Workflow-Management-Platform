"use client";

import {
  createContext,
  useContext,
  useMemo,
  type Dispatch,
} from "react";
import type { AppData, OperationContext } from "@/types/domain";
import type { AppDataOperation, AppState, AppStateAction } from "@/lib/app-state";

export interface Workflow {
  data: AppData | null;
  status: AppState["hydration"];
  source: AppState["source"];
  error: string | null;
  operationError: string | null;
  persistenceError: string | null;
  run: (operation: AppDataOperation) => void;
  dismissOperationError: () => void;
}

interface WorkflowContextValue {
  state: AppState;
  dispatch: Dispatch<AppStateAction>;
}

export const WorkflowContext = createContext<WorkflowContextValue | null>(null);

export function useWorkflow(): Workflow {
  const value = useContext(WorkflowContext);
  if (value === null) {
    throw new Error("useWorkflow must be used within a WorkflowProvider.");
  }

  const { state, dispatch } = value;
  return useMemo(
    () => ({
      data: state.data,
      status: state.hydration,
      source: state.source,
      error: state.hydrationError,
      operationError: state.operationError,
      persistenceError: state.persistenceError,
      run(operation: AppDataOperation) {
        const context: OperationContext = {
          now: () => new Date().toISOString(),
          createId: () => {
            if (!globalThis.crypto?.randomUUID) {
              throw new Error("A secure UUID generator is not available.");
            }
            return globalThis.crypto.randomUUID();
          },
        };
        dispatch({ type: "operate", operation, context });
      },
      dismissOperationError() {
        dispatch({ type: "dismissOperationError" });
      },
    }),
    [dispatch, state],
  );
}
