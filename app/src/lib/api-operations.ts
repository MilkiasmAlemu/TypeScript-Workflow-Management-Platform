import {
  activateRequester,
  activateStaff,
  createRequester,
  createStaff,
  createSubcategory,
  deactivateRequester,
  deactivateStaff,
  deleteSubcategory,
  updateRequester,
  updateStaff,
  updateSubcategory,
} from "@/lib/directories";
import {
  addProgressNote,
  archiveRequest,
  assignStaff,
  completeRequest,
  createRequest,
  deleteRequest,
  editRequest,
  reorderAssignees,
  restoreRequest,
  reopenRequest,
  transitionRequest,
  unassignStaff,
} from "@/lib/requests";
import {
  failDomain,
  requireParentCategoryId,
  requireStatus,
  requireText,
  requireUrgencyScore,
} from "@/lib/validation";
import type {
  AppData,
  OperationContext,
  ParentCategoryId,
  Status,
} from "@/types/domain";
import type {
  CreateDirectoryEntryInput,
  UpdateDirectoryEntryInput,
  UpdateSubcategoryInput,
} from "@/lib/directories";
import type { CreateRequestInput, EditRequestInput } from "@/lib/requests";

type Actor = { actorStaffId?: string };

export type OperationCommand =
  | { type: "batch"; commands: OperationCommand[] }
  | { type: "createRequestWithAssignees"; input: CreateRequestInput; staffIds: string[] }
  | { type: "createRequest"; input: CreateRequestInput }
  | { type: "editRequest"; requestId: string; input: EditRequestInput }
  | { type: "deleteRequest"; requestId: string }
  | { type: "transitionRequest"; requestId: string; status: Status; actorStaffId?: string }
  | { type: "assignStaff"; requestId: string; staffId: string; actorStaffId?: string }
  | { type: "unassignStaff"; requestId: string; staffId: string; actorStaffId?: string }
  | { type: "reorderAssignees"; requestId: string; staffIds: string[]; actorStaffId?: string }
  | { type: "completeRequest"; requestId: string; actorStaffId?: string }
  | { type: "reopenRequest"; requestId: string; reason: string; actorStaffId?: string }
  | { type: "addProgressNote"; requestId: string; note: string; actorStaffId?: string }
  | { type: "archiveRequest"; requestId: string; actorStaffId?: string }
  | { type: "restoreRequest"; requestId: string; actorStaffId?: string }
  | { type: "createStaff"; input: CreateDirectoryEntryInput }
  | { type: "updateStaff"; staffId: string; input: UpdateDirectoryEntryInput }
  | { type: "deactivateStaff"; staffId: string }
  | { type: "activateStaff"; staffId: string }
  | { type: "createRequester"; input: CreateDirectoryEntryInput }
  | { type: "updateRequester"; requesterId: string; input: UpdateDirectoryEntryInput }
  | { type: "deactivateRequester"; requesterId: string }
  | { type: "activateRequester"; requesterId: string }
  | { type: "createSubcategory"; parentCategoryId: ParentCategoryId; name: string }
  | { type: "updateSubcategory"; subcategoryId: string; input: UpdateSubcategoryInput }
  | { type: "deleteSubcategory"; subcategoryId: string };

type RecordValue = Record<string, unknown>;

function record(value: unknown, field: string): RecordValue {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    failDomain(`${field} must be an object.`);
  }
  return value as RecordValue;
}

function requiredId(source: RecordValue, key: string): string {
  return requireText(source[key], key);
}

function optionalActor(source: RecordValue): Actor {
  return source.actorStaffId === undefined
    ? {}
    : { actorStaffId: requireText(source.actorStaffId, "Actor staff ID") };
}

function optionalText(source: RecordValue, key: string): string | undefined {
  return source[key] === undefined ? undefined : requireText(source[key], key);
}

function directoryInput(value: unknown): CreateDirectoryEntryInput {
  const input = record(value, "Directory input");
  return {
    name: requireText(input.name, "Name"),
    email: requireText(input.email, "Email"),
  };
}

function directoryUpdate(value: unknown): UpdateDirectoryEntryInput {
  const input = record(value, "Directory update");
  const name = optionalText(input, "name");
  const email = optionalText(input, "email");
  return {
    ...(name === undefined ? {} : { name }),
    ...(email === undefined ? {} : { email }),
  };
}

function createRequestInput(value: unknown): CreateRequestInput {
  const input = record(value, "Request input");
  const urgencyScore = input.urgencyScore === undefined
    ? undefined
    : requireUrgencyScore(input.urgencyScore);
  const subcategoryId = optionalText(input, "subcategoryId");
  const actor = optionalActor(input);
  return {
    title: requireText(input.title, "Request title"),
    description: requireText(input.description, "Request description"),
    requesterId: requireText(input.requesterId, "Requester ID"),
    categoryId: requireParentCategoryId(input.categoryId),
    ...(subcategoryId === undefined ? {} : { subcategoryId }),
    ...(urgencyScore === undefined ? {} : { urgencyScore }),
    ...actor,
  };
}

function editRequestInput(value: unknown): EditRequestInput {
  const input = record(value, "Request update");
  const title = optionalText(input, "title");
  const description = optionalText(input, "description");
  const requesterId = optionalText(input, "requesterId");
  const categoryId = input.categoryId === undefined
    ? undefined
    : requireParentCategoryId(input.categoryId);
  const subcategoryId = input.subcategoryId === null
    ? null
    : optionalText(input, "subcategoryId");
  const urgencyScore = input.urgencyScore === undefined
    ? undefined
    : requireUrgencyScore(input.urgencyScore);
  const actor = optionalActor(input);
  return {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(requesterId === undefined ? {} : { requesterId }),
    ...(categoryId === undefined ? {} : { categoryId }),
    ...(subcategoryId === undefined ? {} : { subcategoryId }),
    ...(urgencyScore === undefined ? {} : { urgencyScore }),
    ...actor,
  };
}

export function validateOperationCommand(value: unknown): OperationCommand {
  const command = record(value, "Operation command");
  const type = requireText(command.type, "Operation type");
  const requestId = () => requiredId(command, "requestId");
  const actor = () => optionalActor(command);

  switch (type) {
    case "batch": {
      if (!Array.isArray(command.commands) || command.commands.length === 0 || command.commands.length > 50) {
        failDomain("Batch commands must contain between 1 and 50 operations.");
      }
      if (command.commands.some((nested) =>
        typeof nested === "object" &&
        nested !== null &&
        !Array.isArray(nested) &&
        "type" in nested &&
        nested.type === "batch")) {
        failDomain("Batch operations cannot be nested.");
      }
      return { type, commands: command.commands.map(validateOperationCommand) };
    }
    case "createRequestWithAssignees": {
      if (!Array.isArray(command.staffIds)) failDomain("staffIds must be an array.");
      return {
        type,
        input: createRequestInput(command.input),
        staffIds: command.staffIds.map((id) => requireText(id, "Staff ID")),
      };
    }
    case "createRequest":
      return { type, input: createRequestInput(command.input) };
    case "editRequest":
      return { type, requestId: requestId(), input: editRequestInput(command.input) };
    case "deleteRequest":
      return { type, requestId: requestId() };
    case "transitionRequest":
      return { type, requestId: requestId(), status: requireStatus(command.status), ...actor() };
    case "assignStaff":
    case "unassignStaff":
      return { type, requestId: requestId(), staffId: requiredId(command, "staffId"), ...actor() };
    case "reorderAssignees": {
      if (!Array.isArray(command.staffIds)) failDomain("staffIds must be an array.");
      const staffIds = command.staffIds.map((id) => requireText(id, "Staff ID"));
      return { type, requestId: requestId(), staffIds, ...actor() };
    }
    case "completeRequest":
    case "archiveRequest":
    case "restoreRequest":
      return { type, requestId: requestId(), ...actor() };
    case "reopenRequest":
      return {
        type,
        requestId: requestId(),
        reason: requireText(command.reason, "Reopening reason"),
        ...actor(),
      };
    case "addProgressNote":
      return {
        type,
        requestId: requestId(),
        note: requireText(command.note, "Progress note"),
        ...actor(),
      };
    case "createStaff":
    case "createRequester":
      return { type, input: directoryInput(command.input) };
    case "updateStaff":
      return {
        type,
        staffId: requiredId(command, "staffId"),
        input: directoryUpdate(command.input),
      };
    case "updateRequester":
      return {
        type,
        requesterId: requiredId(command, "requesterId"),
        input: directoryUpdate(command.input),
      };
    case "deactivateStaff":
    case "activateStaff":
      return { type, staffId: requiredId(command, "staffId") };
    case "deactivateRequester":
    case "activateRequester":
      return { type, requesterId: requiredId(command, "requesterId") };
    case "createSubcategory":
      return {
        type,
        parentCategoryId: requireParentCategoryId(command.parentCategoryId),
        name: requireText(command.name, "Subcategory name"),
      };
    case "updateSubcategory": {
      const input = record(command.input, "Subcategory update");
      const name = optionalText(input, "name");
      const parentCategoryId = input.parentCategoryId === undefined
        ? undefined
        : requireParentCategoryId(input.parentCategoryId);
      return {
        type,
        subcategoryId: requiredId(command, "subcategoryId"),
        input: {
          ...(name === undefined ? {} : { name }),
          ...(parentCategoryId === undefined ? {} : { parentCategoryId }),
        },
      };
    }
    case "deleteSubcategory":
      return { type, subcategoryId: requiredId(command, "subcategoryId") };
    default:
      return failDomain(`Unsupported operation type "${type}".`);
  }
}

export function executeOperationCommand(
  data: AppData,
  command: OperationCommand,
  context: OperationContext,
): AppData {
  switch (command.type) {
    case "batch": {
      let updated = data;
      for (const nested of command.commands) {
        updated = executeOperationCommand(updated, nested, context);
      }
      return updated;
    }
    case "createRequestWithAssignees": {
      let updated = createRequest(data, command.input, context);
      const requestId = updated.requests[updated.requests.length - 1].id;
      for (const staffId of command.staffIds) {
        updated = assignStaff(updated, requestId, staffId, command.input.actorStaffId, context);
      }
      return updated;
    }
    case "createRequest": return createRequest(data, command.input, context);
    case "editRequest": return editRequest(data, command.requestId, command.input, context);
    case "deleteRequest": return deleteRequest(data, command.requestId);
    case "transitionRequest": return transitionRequest(data, command.requestId, command.status, command.actorStaffId, context);
    case "assignStaff": return assignStaff(data, command.requestId, command.staffId, command.actorStaffId, context);
    case "unassignStaff": return unassignStaff(data, command.requestId, command.staffId, command.actorStaffId, context);
    case "reorderAssignees": return reorderAssignees(data, command.requestId, command.staffIds, command.actorStaffId, context);
    case "completeRequest": return completeRequest(data, command.requestId, command.actorStaffId, context);
    case "reopenRequest": return reopenRequest(data, command.requestId, command.reason, command.actorStaffId, context);
    case "addProgressNote": return addProgressNote(data, command.requestId, command.note, command.actorStaffId, context);
    case "archiveRequest": return archiveRequest(data, command.requestId, command.actorStaffId, context);
    case "restoreRequest": return restoreRequest(data, command.requestId, command.actorStaffId, context);
    case "createStaff": return createStaff(data, command.input, context);
    case "updateStaff": return updateStaff(data, command.staffId, command.input, context);
    case "deactivateStaff": return deactivateStaff(data, command.staffId, context);
    case "activateStaff": return activateStaff(data, command.staffId, context);
    case "createRequester": return createRequester(data, command.input, context);
    case "updateRequester": return updateRequester(data, command.requesterId, command.input, context);
    case "deactivateRequester": return deactivateRequester(data, command.requesterId, context);
    case "activateRequester": return activateRequester(data, command.requesterId, context);
    case "createSubcategory": return createSubcategory(data, command.parentCategoryId, command.name, context);
    case "updateSubcategory": return updateSubcategory(data, command.subcategoryId, command.input, context);
    case "deleteSubcategory": return deleteSubcategory(data, command.subcategoryId);
  }
}
