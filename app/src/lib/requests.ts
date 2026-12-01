import type {
  AppData,
  OperationContext,
  Request,
  Status,
} from "@/types/domain";
import {
  assertActiveActor,
  assertValidAppData,
  failDomain,
  findActiveStaff,
  findRequest,
  requireParentCategoryId,
  requireText,
  requireUrgencyScore,
} from "@/lib/validation";
import {
  assertUpdateTimestamp,
  beginOperation,
  createActivity,
  replaceRequest,
} from "@/lib/operation";

export interface CreateRequestInput {
  title: string;
  description: string;
  requesterId: string;
  categoryId: string;
  subcategoryId?: string;
  urgencyScore?: number;
  actorStaffId?: string;
}

export interface EditRequestInput {
  title?: string;
  description?: string;
  requesterId?: string;
  categoryId?: string;
  subcategoryId?: string | null;
  urgencyScore?: number;
  actorStaffId?: string;
}

const REQUIRED_ASSIGNEE_STATUSES: readonly Status[] = [
  "Assigned",
  "In Progress",
  "Waiting",
  "Completed",
];

export function getAvailableTransitions(request: Request): Status[] {
  switch (request.status) {
    case "New":
      return [];
    case "Assigned":
      return ["In Progress"];
    case "In Progress":
      return ["Waiting", "Completed"];
    case "Waiting":
      return ["In Progress"];
    case "Completed":
      return [];
  }
}

function requireActiveRequester(data: AppData, requesterId: string): void {
  const requester = data.requesters.find((item) => item.id === requesterId);
  if (!requester?.isActive) {
    failDomain(`Active requester "${requesterId}" was not found.`);
  }
}

function statusActivity(
  data: AppData,
  request: Request,
  fromStatus: Status,
  toStatus: Status,
  operation: ReturnType<typeof beginOperation>,
  actorStaffId?: string,
) {
  return createActivity(
    data,
    operation,
    request.id,
    "status_changed",
    `Status changed from ${fromStatus} to ${toStatus}.`,
    actorStaffId,
    { fromStatus, toStatus },
  );
}

export function createRequest(
  data: AppData,
  input: CreateRequestInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  assertActiveActor(data, input.actorStaffId);
  const requesterId = requireText(input.requesterId, "Requester ID");
  requireActiveRequester(data, requesterId);
  const request: Request = {
    id: operation.createId(),
    title: requireText(input.title, "Request title"),
    description: requireText(input.description, "Request description"),
    requesterId,
    categoryId: requireParentCategoryId(input.categoryId),
    ...(input.subcategoryId === undefined
      ? {}
      : { subcategoryId: requireText(input.subcategoryId, "Subcategory ID") }),
    assigneeIds: [],
    status: "New",
    urgencyScore:
      input.urgencyScore === undefined
        ? 0
        : requireUrgencyScore(input.urgencyScore),
    createdAt: operation.at,
    updatedAt: operation.at,
    activities: [],
  };
  const activity = createActivity(
    data,
    operation,
    request.id,
    "created",
    "Request created.",
    input.actorStaffId,
  );
  const next = { ...data, requests: [...data.requests, { ...request, activities: [activity] }] };
  assertValidAppData(next);
  return next;
}

export function editRequest(
  data: AppData,
  requestId: string,
  input: EditRequestInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, input.actorStaffId);
  const has = (key: keyof EditRequestInput) =>
    Object.prototype.hasOwnProperty.call(input, key);
  if (
    !has("title") &&
    !has("description") &&
    !has("requesterId") &&
    !has("categoryId") &&
    !has("subcategoryId") &&
    !has("urgencyScore")
  ) {
    failDomain("Provide at least one request field to update.");
  }
  const nextCategoryId = has("categoryId")
    ? requireParentCategoryId(input.categoryId)
    : current.categoryId;
  const nextSubcategoryId = has("subcategoryId")
    ? input.subcategoryId === null
      ? undefined
      : requireText(input.subcategoryId, "Subcategory ID")
    : current.subcategoryId;
  if (
    has("categoryId") &&
    !has("subcategoryId") &&
    nextSubcategoryId !== undefined
  ) {
    const subcategory = data.subcategories.find(
      (item) => item.id === nextSubcategoryId,
    );
    if (subcategory?.parentCategoryId !== nextCategoryId) {
      failDomain("Changing category requires a matching subcategory or clearing it.");
    }
  }

  let requesterId = current.requesterId;
  if (has("requesterId")) {
    requesterId = requireText(input.requesterId, "Requester ID");
    requireActiveRequester(data, requesterId);
  }
  const updated: Request = {
    ...current,
    title: has("title")
      ? requireText(input.title, "Request title")
      : current.title,
    description: has("description")
      ? requireText(input.description, "Request description")
      : current.description,
    requesterId,
    categoryId: nextCategoryId,
    ...(nextSubcategoryId === undefined
      ? { subcategoryId: undefined }
      : { subcategoryId: nextSubcategoryId }),
    urgencyScore: has("urgencyScore")
      ? requireUrgencyScore(input.urgencyScore)
      : current.urgencyScore,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(
        data,
        operation,
        current.id,
        "edited",
        "Request details updated.",
        input.actorStaffId,
      ),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function deleteRequest(data: AppData, requestId: string): AppData {
  assertValidAppData(data);
  findRequest(data, requestId);
  const next = {
    ...data,
    requests: data.requests.filter((request) => request.id !== requestId),
  };
  assertValidAppData(next);
  return next;
}

export function transitionRequest(
  data: AppData,
  requestId: string,
  nextStatus: Status,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  const allowed: Record<Status, readonly Status[]> = {
    New: ["Assigned"],
    Assigned: ["In Progress", "New"],
    "In Progress": ["Waiting", "Completed"],
    Waiting: ["In Progress"],
    Completed: [],
  };
  if (!allowed[current.status].includes(nextStatus)) {
    failDomain(`Transition from ${current.status} to ${nextStatus} is not allowed.`);
  }
  if (
    nextStatus === "New" &&
    (current.status !== "Assigned" || current.assigneeIds.length > 0)
  ) {
    failDomain("An assigned request can return to New only after it is unassigned.");
  }
  if (
    REQUIRED_ASSIGNEE_STATUSES.includes(nextStatus) &&
    current.assigneeIds.length === 0
  ) {
    failDomain(`${nextStatus} requests must have at least one assignee.`);
  }

  const updated: Request = {
    ...current,
    status: nextStatus,
    updatedAt: operation.at,
    ...(nextStatus === "Completed"
      ? { completedAt: operation.at }
      : { completedAt: undefined }),
    activities: [
      ...current.activities,
      statusActivity(
        data,
        current,
        current.status,
        nextStatus,
        operation,
        actorStaffId,
      ),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function assignStaff(
  data: AppData,
  requestId: string,
  staffId: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  findActiveStaff(data, requireText(staffId, "Staff ID"));
  assertActiveActor(data, actorStaffId);
  if (current.assigneeIds.includes(staffId)) {
    failDomain("Staff member is already assigned to this request.");
  }
  const nextStatus = current.status === "New" ? "Assigned" : current.status;
  const updated: Request = {
    ...current,
    assigneeIds: [...current.assigneeIds, staffId],
    status: nextStatus,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(data, operation, current.id, "assigned", "Staff member assigned.", actorStaffId),
      ...(nextStatus === current.status
        ? []
        : [
            statusActivity(
              data,
              current,
              current.status,
              nextStatus,
              operation,
              actorStaffId,
            ),
          ]),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function unassignStaff(
  data: AppData,
  requestId: string,
  staffId: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  if (!current.assigneeIds.includes(staffId)) {
    failDomain("Staff member is not assigned to this request.");
  }
  const assigneeIds = current.assigneeIds.filter((id) => id !== staffId);
  if (
    REQUIRED_ASSIGNEE_STATUSES.includes(current.status) &&
    assigneeIds.length === 0 &&
    current.status !== "Assigned"
  ) {
    failDomain(`${current.status} requests must retain at least one assignee.`);
  }
  const nextStatus =
    current.status === "Assigned" && assigneeIds.length === 0
      ? "New"
      : current.status;
  const updated: Request = {
    ...current,
    assigneeIds,
    status: nextStatus,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(data, operation, current.id, "unassigned", "Staff member unassigned.", actorStaffId),
      ...(nextStatus === current.status
        ? []
        : [
            statusActivity(
              data,
              current,
              current.status,
              nextStatus,
              operation,
              actorStaffId,
            ),
          ]),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function reorderAssignees(
  data: AppData,
  requestId: string,
  orderedStaffIds: string[],
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  if (!Array.isArray(orderedStaffIds)) {
    failDomain("Assignee order must be an array of staff IDs.");
  }
  if (
    new Set(orderedStaffIds).size !== current.assigneeIds.length ||
    orderedStaffIds.length !== current.assigneeIds.length ||
    orderedStaffIds.some((id) => !current.assigneeIds.includes(id))
  ) {
    failDomain("Assignee order must contain each current assignee exactly once.");
  }
  if (orderedStaffIds.every((id, index) => id === current.assigneeIds[index])) {
    return data;
  }
  const updated: Request = {
    ...current,
    assigneeIds: [...orderedStaffIds],
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(
        data,
        operation,
        current.id,
        "assignees_reordered",
        "Assignee order changed.",
        actorStaffId,
      ),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function completeRequest(
  data: AppData,
  requestId: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  return transitionRequest(data, requestId, "Completed", actorStaffId, context);
}

export function reopenRequest(
  data: AppData,
  requestId: string,
  reason: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  if (current.status !== "Completed") {
    failDomain("Only completed requests can be reopened.");
  }
  const note = requireText(reason, "Reopening reason");
  const updated: Request = {
    ...current,
    status: "In Progress",
    completedAt: undefined,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      statusActivity(
        data,
        current,
        "Completed",
        "In Progress",
        operation,
        actorStaffId,
      ),
      createActivity(
        data,
        operation,
        current.id,
        "reopened",
        `Request reopened: ${note}`,
        actorStaffId,
        { fromStatus: "Completed", toStatus: "In Progress" },
      ),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function addProgressNote(
  data: AppData,
  requestId: string,
  note: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  const updated: Request = {
    ...current,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(
        data,
        operation,
        current.id,
        "progress_note",
        requireText(note, "Progress note"),
        actorStaffId,
      ),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function archiveRequest(
  data: AppData,
  requestId: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  if (current.archivedAt !== undefined) failDomain("Request is already archived.");
  const updated: Request = {
    ...current,
    archivedAt: operation.at,
    ...(actorStaffId === undefined ? {} : { archivedByStaffId: actorStaffId }),
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(data, operation, current.id, "archived", "Request archived.", actorStaffId),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}

export function restoreRequest(
  data: AppData,
  requestId: string,
  actorStaffId?: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = findRequest(data, requestId);
  assertActiveActor(data, actorStaffId);
  if (current.archivedAt === undefined) failDomain("Request is not archived.");
  const updated: Request = {
    ...current,
    archivedAt: undefined,
    archivedByStaffId: undefined,
    updatedAt: operation.at,
    activities: [
      ...current.activities,
      createActivity(data, operation, current.id, "restored", "Request restored.", actorStaffId),
    ],
  };
  assertUpdateTimestamp(current, operation.at);
  return replaceRequest(data, current, updated);
}
