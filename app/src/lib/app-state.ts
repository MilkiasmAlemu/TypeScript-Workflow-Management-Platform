import type { AppData, OperationContext } from "@/types/domain";
import { assertValidAppData } from "@/lib/validation";

export type HydrationSource = "sample" | "saved" | "database";

export interface AppState {
  hydration: "loading" | "ready" | "error";
  source: HydrationSource | null;
  data: AppData | null;
  hydrationError: string | null;
  persistenceError: string | null;
  operationError: string | null;
  revision: number | null;
  pending: boolean;
  conflict: boolean;
}

export type AppDataOperation = (
  data: AppData,
  context: OperationContext,
) => AppData;

export type AppStateAction =
  | { type: "hydrate"; data: AppData; source: HydrationSource; revision?: number }
  | { type: "hydrationFailed"; error: string }
  | { type: "reloadFailed"; error: string }
  | { type: "operationStarted" }
  | { type: "operationSucceeded"; data: AppData; revision: number }
  | { type: "localOperationSucceeded"; data: AppData }
  | { type: "operationFailed"; error: string; conflict: boolean }
  | { type: "restoreData"; data: AppData }
  | { type: "restoreFailed"; error: string }
  | { type: "operate"; operation: AppDataOperation; context: OperationContext }
  | { type: "persistenceFailed"; error: string }
  | { type: "persistenceSucceeded" }
  | { type: "dismissOperationError" };

export const initialAppState: AppState = {
  hydration: "loading",
  source: null,
  data: null,
  hydrationError: null,
  persistenceError: null,
  operationError: null,
  revision: null,
  pending: false,
  conflict: false,
};

export function appStateReducer(
  state: AppState,
  action: AppStateAction,
): AppState {
  switch (action.type) {
    case "hydrate":
      try {
        assertValidAppData(action.data);
      } catch (error) {
        return {
          ...state,
          hydration: "error",
          hydrationError: messageOf(error),
          pending: false,
        };
      }
      return {
        hydration: "ready",
        source: action.source,
        data: action.data,
        hydrationError: null,
        persistenceError: null,
        operationError: null,
        revision: action.revision ?? null,
        pending: false,
        conflict: false,
      };
    case "hydrationFailed":
      return {
        ...state,
        hydration: "error",
        hydrationError: action.error,
        pending: false,
      };
    case "reloadFailed":
      return { ...state, pending: false, operationError: action.error };
    case "operationStarted":
      return { ...state, pending: true, operationError: null, conflict: false };
    case "operationSucceeded":
      try {
        assertValidAppData(action.data);
      } catch (error) {
        return {
          ...state,
          pending: false,
          operationError: messageOf(error),
        };
      }
      return {
        ...state,
        data: action.data,
        revision: action.revision,
        pending: false,
        operationError: null,
        conflict: false,
        persistenceError: null,
      };
    case "localOperationSucceeded":
      try {
        assertValidAppData(action.data);
      } catch (error) {
        return {
          ...state,
          pending: false,
          operationError: messageOf(error),
        };
      }
      return {
        ...state,
        data: action.data,
        pending: false,
        operationError: null,
        conflict: false,
        persistenceError: null,
      };
    case "operationFailed":
      return {
        ...state,
        pending: false,
        operationError: action.error,
        conflict: action.conflict,
      };
    case "restoreData":
      if (state.hydration !== "ready" || state.data === null) {
        return { ...state, operationError: "Application data is not ready to restore." };
      }
      try {
        assertValidAppData(action.data);
      } catch (error) {
        return { ...state, operationError: messageOf(error) };
      }
      return {
        ...state,
        data: action.data,
        persistenceError: null,
        operationError: null,
      };
    case "restoreFailed":
      return { ...state, operationError: action.error };
    case "operate": {
      if (state.hydration !== "ready" || state.data === null) {
        return {
          ...state,
          operationError: "Application data is not ready yet.",
        };
      }
      try {
        const nextData = action.operation(state.data, action.context);
        assertValidAppData(nextData);
        return {
          ...state,
          data: nextData,
          persistenceError: null,
          operationError: null,
        };
      } catch (error) {
        return { ...state, operationError: messageOf(error) };
      }
    }
    case "persistenceFailed":
      return { ...state, persistenceError: action.error };
    case "persistenceSucceeded":
      return state.persistenceError === null
        ? state
        : { ...state, persistenceError: null };
    case "dismissOperationError":
      return state.operationError === null
        ? state
        : { ...state, operationError: null };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown application error.";
}
