import type {
  AppData,
  OperationContext,
  ParentCategoryId,
  Requester,
  Staff,
  Subcategory,
} from "@/types/domain";
import {
  assertUniqueEmail,
  assertValidAppData,
  failDomain,
  requireParentCategoryId,
  requireText,
} from "@/lib/validation";
import { beginOperation } from "@/lib/operation";

export interface CreateDirectoryEntryInput {
  name: string;
  email: string;
}

export interface UpdateDirectoryEntryInput {
  name?: string;
  email?: string;
}

export interface UpdateSubcategoryInput {
  name?: string;
  parentCategoryId?: ParentCategoryId;
}

function normalizeEmail(value: unknown, field: string): string {
  const email = requireText(value, field).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    failDomain(`${field} must be a valid email address.`);
  }
  return email;
}

export function createStaff(
  data: AppData,
  input: CreateDirectoryEntryInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const email = normalizeEmail(input.email, "Staff email");
  assertUniqueEmail(
    data.staff.map((staff) => staff.email),
    email,
    "Staff",
  );
  const entry: Staff = {
    id: operation.createId(),
    name: requireText(input.name, "Staff name"),
    email,
    isActive: true,
    createdAt: operation.at,
    updatedAt: operation.at,
  };
  const next = { ...data, staff: [...data.staff, entry] };
  assertValidAppData(next);
  return next;
}

export function updateStaff(
  data: AppData,
  staffId: string,
  input: UpdateDirectoryEntryInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = data.staff.find((staff) => staff.id === staffId);
  if (!current) failDomain(`Staff member "${staffId}" was not found.`);
  if (input.name === undefined && input.email === undefined) {
    failDomain("Provide a staff name or email to update.");
  }
  const email =
    input.email === undefined
      ? current.email
      : normalizeEmail(input.email, "Staff email");
  assertUniqueEmail(
    data.staff
      .filter((staff) => staff.id !== staffId)
      .map((staff) => staff.email),
    email,
    "Staff",
  );
  const updated: Staff = {
    ...current,
    name:
      input.name === undefined
        ? current.name
        : requireText(input.name, "Staff name"),
    email,
    updatedAt: operation.at,
  };
  const next = {
    ...data,
    staff: data.staff.map((staff) => (staff.id === staffId ? updated : staff)),
  };
  assertValidAppData(next);
  return next;
}

function setStaffActive(
  data: AppData,
  staffId: string,
  isActive: boolean,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = data.staff.find((staff) => staff.id === staffId);
  if (!current) failDomain(`Staff member "${staffId}" was not found.`);
  if (current.isActive === isActive) {
    failDomain(`Staff member is already ${isActive ? "active" : "inactive"}.`);
  }
  const next = {
    ...data,
    staff: data.staff.map((staff) =>
      staff.id === staffId
        ? { ...staff, isActive, updatedAt: operation.at }
        : staff,
    ),
  };
  assertValidAppData(next);
  return next;
}

export function deactivateStaff(
  data: AppData,
  staffId: string,
  context?: Partial<OperationContext>,
): AppData {
  return setStaffActive(data, staffId, false, context);
}

export function activateStaff(
  data: AppData,
  staffId: string,
  context?: Partial<OperationContext>,
): AppData {
  return setStaffActive(data, staffId, true, context);
}

export function createRequester(
  data: AppData,
  input: CreateDirectoryEntryInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const email = normalizeEmail(input.email, "Requester email");
  assertUniqueEmail(
    data.requesters.map((requester) => requester.email),
    email,
    "Requester",
  );
  const entry: Requester = {
    id: operation.createId(),
    name: requireText(input.name, "Requester name"),
    email,
    isActive: true,
    createdAt: operation.at,
    updatedAt: operation.at,
  };
  const next = { ...data, requesters: [...data.requesters, entry] };
  assertValidAppData(next);
  return next;
}

export function updateRequester(
  data: AppData,
  requesterId: string,
  input: UpdateDirectoryEntryInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = data.requesters.find(
    (requester) => requester.id === requesterId,
  );
  if (!current) failDomain(`Requester "${requesterId}" was not found.`);
  if (input.name === undefined && input.email === undefined) {
    failDomain("Provide a requester name or email to update.");
  }
  const email =
    input.email === undefined
      ? current.email
      : normalizeEmail(input.email, "Requester email");
  assertUniqueEmail(
    data.requesters
      .filter((requester) => requester.id !== requesterId)
      .map((requester) => requester.email),
    email,
    "Requester",
  );
  const updated: Requester = {
    ...current,
    name:
      input.name === undefined
        ? current.name
        : requireText(input.name, "Requester name"),
    email,
    updatedAt: operation.at,
  };
  const next = {
    ...data,
    requesters: data.requesters.map((requester) =>
      requester.id === requesterId ? updated : requester,
    ),
  };
  assertValidAppData(next);
  return next;
}

function setRequesterActive(
  data: AppData,
  requesterId: string,
  isActive: boolean,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = data.requesters.find(
    (requester) => requester.id === requesterId,
  );
  if (!current) failDomain(`Requester "${requesterId}" was not found.`);
  if (current.isActive === isActive) {
    failDomain(`Requester is already ${isActive ? "active" : "inactive"}.`);
  }
  const next = {
    ...data,
    requesters: data.requesters.map((requester) =>
      requester.id === requesterId
        ? { ...requester, isActive, updatedAt: operation.at }
        : requester,
    ),
  };
  assertValidAppData(next);
  return next;
}

export function deactivateRequester(
  data: AppData,
  requesterId: string,
  context?: Partial<OperationContext>,
): AppData {
  return setRequesterActive(data, requesterId, false, context);
}

export function activateRequester(
  data: AppData,
  requesterId: string,
  context?: Partial<OperationContext>,
): AppData {
  return setRequesterActive(data, requesterId, true, context);
}

function assertUniqueSubcategoryName(
  data: AppData,
  parentCategoryId: ParentCategoryId,
  name: string,
  excludeId?: string,
): void {
  const normalizedName = name.toLocaleLowerCase();
  if (
    data.subcategories.some(
      (subcategory) =>
        subcategory.id !== excludeId &&
        subcategory.parentCategoryId === parentCategoryId &&
        subcategory.name.toLocaleLowerCase() === normalizedName,
    )
  ) {
    failDomain("Subcategory names must be unique within a parent category.");
  }
}

export function createSubcategory(
  data: AppData,
  parentCategoryId: string,
  name: string,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const parentId = requireParentCategoryId(parentCategoryId);
  const normalizedName = requireText(name, "Subcategory name");
  assertUniqueSubcategoryName(data, parentId, normalizedName);
  const subcategory: Subcategory = {
    id: operation.createId(),
    parentCategoryId: parentId,
    name: normalizedName,
    createdAt: operation.at,
    updatedAt: operation.at,
  };
  const next = {
    ...data,
    subcategories: [...data.subcategories, subcategory],
  };
  assertValidAppData(next);
  return next;
}

export function updateSubcategory(
  data: AppData,
  subcategoryId: string,
  input: UpdateSubcategoryInput,
  context?: Partial<OperationContext>,
): AppData {
  const operation = beginOperation(data, context);
  const current = data.subcategories.find(
    (subcategory) => subcategory.id === subcategoryId,
  );
  if (!current) failDomain(`Subcategory "${subcategoryId}" was not found.`);
  if (input.name === undefined && input.parentCategoryId === undefined) {
    failDomain("Provide a subcategory name or parent category to update.");
  }
  const name =
    input.name === undefined
      ? current.name
      : requireText(input.name, "Subcategory name");
  const parentCategoryId =
    input.parentCategoryId === undefined
      ? current.parentCategoryId
      : requireParentCategoryId(input.parentCategoryId);
  const isReferenced = data.requests.some(
    (request) => request.subcategoryId === subcategoryId,
  );
  if (
    isReferenced &&
    parentCategoryId !== current.parentCategoryId
  ) {
    failDomain("A referenced subcategory cannot be moved to another parent category.");
  }
  assertUniqueSubcategoryName(data, parentCategoryId, name, subcategoryId);
  const updated: Subcategory = {
    ...current,
    name,
    parentCategoryId,
    updatedAt: operation.at,
  };
  const next = {
    ...data,
    subcategories: data.subcategories.map((subcategory) =>
      subcategory.id === subcategoryId ? updated : subcategory,
    ),
  };
  assertValidAppData(next);
  return next;
}

export function deleteSubcategory(
  data: AppData,
  subcategoryId: string,
): AppData {
  assertValidAppData(data);
  if (!data.subcategories.some((item) => item.id === subcategoryId)) {
    failDomain(`Subcategory "${subcategoryId}" was not found.`);
  }
  if (data.requests.some((request) => request.subcategoryId === subcategoryId)) {
    failDomain("A subcategory referenced by a request cannot be deleted.");
  }
  const next = {
    ...data,
    subcategories: data.subcategories.filter(
      (subcategory) => subcategory.id !== subcategoryId,
    ),
  };
  assertValidAppData(next);
  return next;
}
