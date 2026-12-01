export const PARENT_CATEGORY_DEFINITIONS = [
  { id: "category-hardware", name: "Hardware" },
  { id: "category-software", name: "Software" },
  { id: "category-network", name: "Network" },
  { id: "category-account-access", name: "Account & Access" },
  { id: "category-other", name: "Other" },
] as const;

export type ParentCategoryId =
  (typeof PARENT_CATEGORY_DEFINITIONS)[number]["id"];

export type Status =
  | "New"
  | "Assigned"
  | "In Progress"
  | "Waiting"
  | "Completed";

export type Priority = "Low" | "Medium" | "High" | "Critical";

export interface ParentCategory {
  id: ParentCategoryId;
  name: (typeof PARENT_CATEGORY_DEFINITIONS)[number]["name"];
}

export interface Subcategory {
  id: string;
  parentCategoryId: ParentCategoryId;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Staff {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Requester {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ActivityBase {
  id: string;
  requestId: string;
  createdAt: string;
  actorStaffId?: string;
  message: string;
}

export type Activity =
  | (ActivityBase & {
      type:
        | "created"
        | "edited"
        | "progress_note"
        | "assigned"
        | "unassigned"
        | "assignees_reordered"
        | "archived"
        | "restored";
    })
  | (ActivityBase & {
      type: "status_changed";
      fromStatus: Status;
      toStatus: Status;
    })
  | (ActivityBase & {
      type: "reopened";
      fromStatus: "Completed";
      toStatus: "In Progress";
    });

export interface Request {
  id: string;
  title: string;
  description: string;
  requesterId: string;
  categoryId: ParentCategoryId;
  subcategoryId?: string;
  assigneeIds: string[];
  status: Status;
  urgencyScore: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  archivedAt?: string;
  archivedByStaffId?: string;
  activities: Activity[];
}

export interface AppData {
  requests: Request[];
  staff: Staff[];
  requesters: Requester[];
  categories: ParentCategory[];
  subcategories: Subcategory[];
}

export interface OperationContext {
  now: () => string;
  createId: () => string;
}
