import type {
  Activity,
  AppData,
  OperationContext,
  Request,
  Status,
} from "@/types/domain";
import {
  assertActiveActor,
  assertValidAppData,
  failDomain,
  requireText,
  requireTimestamp,
} from "@/lib/validation";

export function beginOperation(
  data: AppData,
  context: Partial<OperationContext> = {},
) {
  assertValidAppData(data);
  const at = requireTimestamp(
    (context.now ?? (() => new Date().toISOString()))(),
    "Operation timestamp",
  );
  const usedIds = new Set<string>();
  data.categories.forEach((item) => usedIds.add(item.id));
  data.subcategories.forEach((item) => usedIds.add(item.id));
  data.staff.forEach((item) => usedIds.add(item.id));
  data.requesters.forEach((item) => usedIds.add(item.id));
  data.requests.forEach((request) => {
    usedIds.add(request.id);
    request.activities.forEach((activity) => usedIds.add(activity.id));
  });
  const makeId =
    context.createId ??
    (() => {
      if (!globalThis.crypto?.randomUUID) {
        return failDomain("A secure UUID generator is not available.");
      }
      return globalThis.crypto.randomUUID();
    });

  return {
    at,
    createId(): string {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        const id = requireText(makeId(), "Generated ID");
        if (!usedIds.has(id)) {
          usedIds.add(id);
          return id;
        }
      }
      return failDomain("Could not generate a unique ID after 100 attempts.");
    },
  };
}

export function createActivity(
  data: AppData,
  operation: ReturnType<typeof beginOperation>,
  requestId: string,
  type: Activity["type"],
  message: string,
  actorStaffId?: string,
  statusChange?: { fromStatus: Status; toStatus: Status },
): Activity {
  assertActiveActor(data, actorStaffId);
  const base = {
    id: operation.createId(),
    requestId,
    createdAt: operation.at,
    ...(actorStaffId === undefined ? {} : { actorStaffId }),
    message: requireText(message, "Activity message"),
  };

  if (type === "status_changed") {
    if (!statusChange) failDomain("Status activity requires transition details.");
    return {
      ...base,
      type,
      fromStatus: statusChange.fromStatus,
      toStatus: statusChange.toStatus,
    };
  }
  if (type === "reopened") {
    if (
      statusChange?.fromStatus !== "Completed" ||
      statusChange.toStatus !== "In Progress"
    ) {
      failDomain("Reopening activity must record Completed to In Progress.");
    }
    return {
      ...base,
      type,
      fromStatus: "Completed",
      toStatus: "In Progress",
    };
  }
  return { ...base, type };
}

export function replaceRequest(
  data: AppData,
  current: Request,
  updated: Request,
): AppData {
  const next = {
    ...data,
    requests: data.requests.map((request) =>
      request.id === current.id ? updated : request,
    ),
  };
  assertValidAppData(next);
  return next;
}

export function assertUpdateTimestamp(request: Request, at: string): void {
  if (Date.parse(at) < Date.parse(request.createdAt)) {
    failDomain("Update timestamp cannot precede request creation.");
  }
}
