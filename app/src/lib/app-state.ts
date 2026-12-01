import type { AppData, OperationContext } from "@/types/domain";
import { assertValidAppData } from "@/lib/validation";

export type HydrationSource = "sample" | "saved";

export interface AppState {
  hydration: "loading" | "ready" | "error";
  source: HydrationSource | null;
  data: AppData | null;
  hydrationError: string | null;
  persistenceError: string | null;
  operationError: string | null;
}

export type AppDataOperation = (
  data: AppData,
  context: OperationContext,
) => AppData;

export type AppStateAction =
  | { type: "hydrate"; data: AppData; source: HydrationSource }
  | { type: "hydrationFailed"; error: string }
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
        };
      }
      return {
        hydration: "ready",
        source: action.source,
        data: action.data,
        hydrationError: null,
        persistenceError: null,
        operationError: null,
      };
    case "hydrationFailed":
      return {
        ...state,
        hydration: "error",
        hydrationError: action.error,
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
