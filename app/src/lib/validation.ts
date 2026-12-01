import {
  PARENT_CATEGORY_DEFINITIONS,
  type Activity,
  type AppData,
  type ParentCategoryId,
  type Request,
  type Status,
} from "@/types/domain";

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

const STATUSES: readonly Status[] = [
  "New",
  "Assigned",
  "In Progress",
  "Waiting",
  "Completed",
];

const ACTIVITY_TYPES = [
  "created",
  "edited",
  "progress_note",
  "assigned",
  "unassigned",
  "assignees_reordered",
  "archived",
  "restored",
  "status_changed",
  "reopened",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new DomainError(message);
}

export function requireText(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`${field} is required.`);
  }
  return value.trim();
}

export function requireTimestamp(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    fail(`${field} must be a valid ISO timestamp.`);
  }
  return value;
}

export function requireUrgencyScore(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    fail("Urgency score must be a finite number from 0 to 100.");
  }
  return value;
}

export function requireParentCategoryId(
  value: unknown,
): ParentCategoryId {
  if (
    typeof value !== "string" ||
    !PARENT_CATEGORY_DEFINITIONS.some((category) => category.id === value)
  ) {
    fail("A valid parent category is required.");
  }
  return value as ParentCategoryId;
}

export function requireStatus(value: unknown): Status {
  if (typeof value !== "string" || !STATUSES.includes(value as Status)) {
    fail("A valid request status is required.");
  }
  return value as Status;
}

export function assertActiveActor(
  data: AppData,
  actorStaffId: string | undefined,
): void {
  if (actorStaffId === undefined) return;
  const actor = data.staff.find((staff) => staff.id === actorStaffId);
  if (!actor?.isActive) {
    fail("The activity actor must be an active staff member.");
  }
}

function requireEmail(value: unknown, field: string): string {
  const email = requireText(value, field).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(`${field} must be a valid email address.`);
  }
  return email;
}

function registerId(ids: Set<string>, value: unknown, field: string): string {
  const id = requireText(value, `${field} ID`);
  if (value !== id) fail(`${field} ID cannot contain surrounding whitespace.`);
  if (ids.has(id)) fail(`Duplicate ID "${id}".`);
  ids.add(id);
  return id;
}

function requireUniqueEmail(
  emails: Set<string>,
  value: unknown,
  field: string,
): string {
  const email = requireEmail(value, field);
  if (emails.has(email)) fail(`Duplicate email "${email}".`);
  emails.add(email);
  return email;
}

function requireExistingStaff(
  staffIds: Set<string>,
  value: unknown,
  field: string,
): string {
  const id = requireText(value, field);
  if (!staffIds.has(id)) fail(`${field} refers to an unknown staff member.`);
  return id;
}

function validateActivity(
  value: unknown,
  requestId: string,
  ids: Set<string>,
  staffIds: Set<string>,
): asserts value is Activity {
  if (!isRecord(value)) fail("Activity entries must be objects.");
  registerId(ids, value.id, "Activity");
  if (value.requestId !== requestId) {
    fail("Activity request ID must match its containing request.");
  }
  requireTimestamp(value.createdAt, "Activity timestamp");
  requireText(value.message, "Activity message");
  if (
    value.actorStaffId !== undefined &&
    !staffIds.has(requireText(value.actorStaffId, "Activity actor"))
  ) {
    fail("Activity actor refers to an unknown staff member.");
  }
  if (typeof value.type !== "string" || !ACTIVITY_TYPES.includes(value.type as (typeof ACTIVITY_TYPES)[number])) {
    fail("Activity type is invalid.");
  }
  if (value.type === "status_changed" || value.type === "reopened") {
    requireStatus(value.fromStatus);
    requireStatus(value.toStatus);
    if (value.type === "reopened" && (value.fromStatus !== "Completed" || value.toStatus !== "In Progress")) {
      fail("Reopening activity must record Completed to In Progress.");
    }
  }
}

function validateRequest(
  value: unknown,
  ids: Set<string>,
  staffIds: Set<string>,
  requesterIds: Set<string>,
  categoryIds: Set<string>,
  subcategories: Map<string, string>,
): asserts value is Request {
  if (!isRecord(value)) fail("Requests must be objects.");
  const requestId = registerId(ids, value.id, "Request");
  requireText(value.title, "Request title");
  requireText(value.description, "Request description");
  if (!requesterIds.has(requireText(value.requesterId, "Requester ID"))) {
    fail("Request refers to an unknown requester.");
  }

  const categoryId = requireParentCategoryId(value.categoryId);
  if (!categoryIds.has(categoryId)) fail("Request refers to an unknown category.");
  if (value.subcategoryId !== undefined) {
    const subcategoryId = requireText(value.subcategoryId, "Subcategory ID");
    if (!subcategories.has(subcategoryId)) {
      fail("Request refers to an unknown subcategory.");
    }
    if (subcategories.get(subcategoryId) !== categoryId) {
      fail("Request subcategory must belong to its parent category.");
    }
  }

  if (!Array.isArray(value.assigneeIds)) {
    fail("Request assignees must be an array of staff IDs.");
  }
  const assigneeIds = value.assigneeIds.map((id) =>
    requireExistingStaff(staffIds, id, "Assignee"),
  );
  if (new Set(assigneeIds).size !== assigneeIds.length) {
    fail("A staff member cannot be assigned to the same request more than once.");
  }

  const status = requireStatus(value.status);
  const requiresAssignee =
    status === "Assigned" ||
    status === "In Progress" ||
    status === "Waiting" ||
    status === "Completed";
  if (requiresAssignee && assigneeIds.length === 0) {
    fail(`${status} requests must have at least one assignee.`);
  }
  if (status === "New" && assigneeIds.length > 0) {
    fail("New requests cannot have assignees.");
  }

  requireUrgencyScore(value.urgencyScore);
  const createdAt = requireTimestamp(value.createdAt, "Request creation timestamp");
  const updatedAt = requireTimestamp(value.updatedAt, "Request update timestamp");
  if (Date.parse(updatedAt) < Date.parse(createdAt)) {
    fail("Request update timestamp cannot precede creation.");
  }
  if (status === "Completed") {
    const completedAt = requireTimestamp(
      value.completedAt,
      "Request completion timestamp",
    );
    if (
      Date.parse(completedAt) < Date.parse(createdAt) ||
      Date.parse(completedAt) > Date.parse(updatedAt)
    ) {
      fail("Request completion timestamp must be between creation and update.");
    }
  } else if (value.completedAt !== undefined) {
    fail("Only completed requests may have a completion timestamp.");
  }

  if (value.archivedAt !== undefined) {
    const archivedAt = requireTimestamp(
      value.archivedAt,
      "Request archive timestamp",
    );
    if (
      Date.parse(archivedAt) < Date.parse(createdAt) ||
      Date.parse(archivedAt) > Date.parse(updatedAt)
    ) {
      fail("Request archive timestamp must be between creation and update.");
    }
  } else if (value.archivedByStaffId !== undefined) {
    fail("Archive actor cannot be set on a request that is not archived.");
  }
  if (
    value.archivedByStaffId !== undefined &&
    !staffIds.has(requireText(value.archivedByStaffId, "Archive actor ID"))
  ) {
    fail("Archive actor refers to an unknown staff member.");
  }

  if (!Array.isArray(value.activities)) {
    fail("Request activity history must be an array.");
  }
  value.activities.forEach((activity) =>
    validateActivity(activity, requestId, ids, staffIds),
  );
}

export function assertValidAppData(value: unknown): asserts value is AppData {
  if (!isRecord(value)) fail("Application data must be an object.");
  const lists = ["requests", "staff", "requesters", "categories", "subcategories"] as const;
  for (const list of lists) {
    if (!Array.isArray(value[list])) fail(`${list} must be an array.`);
  }
  const categories = value.categories as unknown[];
  const staff = value.staff as unknown[];
  const requesters = value.requesters as unknown[];
  const subcategoryValues = value.subcategories as unknown[];
  const requests = value.requests as unknown[];

  const ids = new Set<string>();
  const staffIds = new Set<string>();
  const requesterIds = new Set<string>();
  const categoryIds = new Set<string>();
  const subcategories = new Map<string, string>();
  const staffEmails = new Set<string>();
  const requesterEmails = new Set<string>();

  for (const categoryValue of categories) {
    if (!isRecord(categoryValue)) fail("Categories must be objects.");
    const id = registerId(ids, categoryValue.id, "Category");
    const definition = PARENT_CATEGORY_DEFINITIONS.find((item) => item.id === id);
    if (!definition || categoryValue.name !== definition.name) {
      fail("Parent categories are permanent and must use their canonical IDs and names.");
    }
    categoryIds.add(id);
  }
  if (categoryIds.size !== PARENT_CATEGORY_DEFINITIONS.length) {
    fail("Application data must include all five permanent parent categories.");
  }

  for (const staffValue of staff) {
    if (!isRecord(staffValue)) fail("Staff entries must be objects.");
    const id = registerId(ids, staffValue.id, "Staff");
    requireText(staffValue.name, "Staff name");
    requireUniqueEmail(staffEmails, staffValue.email, "Staff email");
    if (typeof staffValue.isActive !== "boolean") {
      fail("Staff active state must be a boolean.");
    }
    requireTimestamp(staffValue.createdAt, "Staff creation timestamp");
    requireTimestamp(staffValue.updatedAt, "Staff update timestamp");
    staffIds.add(id);
  }

  for (const requesterValue of requesters) {
    if (!isRecord(requesterValue)) fail("Requester entries must be objects.");
    const id = registerId(ids, requesterValue.id, "Requester");
    requireText(requesterValue.name, "Requester name");
    requireUniqueEmail(requesterEmails, requesterValue.email, "Requester email");
    if (typeof requesterValue.isActive !== "boolean") {
      fail("Requester active state must be a boolean.");
    }
    requireTimestamp(requesterValue.createdAt, "Requester creation timestamp");
    requireTimestamp(requesterValue.updatedAt, "Requester update timestamp");
    requesterIds.add(id);
  }

  const subcategoryNames = new Set<string>();
  for (const subcategoryValue of subcategoryValues) {
    if (!isRecord(subcategoryValue)) fail("Subcategories must be objects.");
    const id = registerId(ids, subcategoryValue.id, "Subcategory");
    const parentCategoryId = requireParentCategoryId(
      subcategoryValue.parentCategoryId,
    );
    if (!categoryIds.has(parentCategoryId)) {
      fail("Subcategory refers to an unknown parent category.");
    }
    const name = requireText(subcategoryValue.name, "Subcategory name");
    const nameKey = `${parentCategoryId}:${name.toLocaleLowerCase()}`;
    if (subcategoryNames.has(nameKey)) {
      fail("Subcategory names must be unique within a parent category.");
    }
    subcategoryNames.add(nameKey);
    requireTimestamp(subcategoryValue.createdAt, "Subcategory creation timestamp");
    requireTimestamp(subcategoryValue.updatedAt, "Subcategory update timestamp");
    subcategories.set(id, parentCategoryId);
  }

  requests.forEach((request) =>
    validateRequest(
      request,
      ids,
      staffIds,
      requesterIds,
      categoryIds,
      subcategories,
    ),
  );
}

export function findRequest(data: AppData, requestId: string): Request {
  const request = data.requests.find((item) => item.id === requestId);
  if (!request) fail(`Request "${requestId}" was not found.`);
  return request;
}

export function findActiveStaff(data: AppData, staffId: string) {
  const staff = data.staff.find((item) => item.id === staffId);
  if (!staff?.isActive) fail(`Active staff member "${staffId}" was not found.`);
  return staff;
}

export function assertUniqueEmail(
  currentEmails: string[],
  email: string,
  entityName: string,
): void {
  if (currentEmails.some((existing) => existing.toLowerCase() === email.toLowerCase())) {
    fail(`${entityName} email "${email}" is already in use.`);
  }
}

export function failDomain(message: string): never {
  return fail(message);
}
