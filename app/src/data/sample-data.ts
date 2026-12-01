import {
  PARENT_CATEGORY_DEFINITIONS,
  type Activity,
  type AppData,
  type Request,
} from "@/types/domain";
import { assertValidAppData } from "@/lib/validation";

const createdAt = "2026-10-12T14:00:00.000Z";
const updatedAt = "2026-10-12T14:30:00.000Z";

const requests: Request[] = [
  {
    id: "request-1001",
    title: "Laptop battery no longer holds charge",
    description:
      "The laptop shuts down shortly after being unplugged. A battery health check is requested.",
    requesterId: "requester-201",
    categoryId: "category-hardware",
    subcategoryId: "subcategory-laptops",
    assigneeIds: [],
    status: "New",
    urgencyScore: 18,
    createdAt,
    updatedAt,
    activities: [
      {
        id: "activity-1001-created",
        requestId: "request-1001",
        type: "created",
        createdAt,
        message: "Request created.",
      },
    ],
  },
  {
    id: "request-1002",
    title: "Install approved design software",
    description:
      "Please install the approved design application on the shared lab workstation.",
    requesterId: "requester-202",
    categoryId: "category-software",
    subcategoryId: "subcategory-installation",
    assigneeIds: ["staff-301"],
    status: "Assigned",
    urgencyScore: 44.5,
    createdAt,
    updatedAt,
    activities: [
      {
        id: "activity-1002-created",
        requestId: "request-1002",
        type: "created",
        createdAt,
        message: "Request created.",
      },
      {
        id: "activity-1002-assigned",
        requestId: "request-1002",
        type: "assigned",
        createdAt: updatedAt,
        actorStaffId: "staff-301",
        message: "Staff member assigned.",
      },
      {
        id: "activity-1002-status",
        requestId: "request-1002",
        type: "status_changed",
        fromStatus: "New",
        toStatus: "Assigned",
        createdAt: updatedAt,
        actorStaffId: "staff-301",
        message: "Status changed from New to Assigned.",
      },
    ],
  },
  {
    id: "request-1003",
    title: "Intermittent connection in the north wing",
    description:
      "Several workstations lose their wired connection for a few minutes at a time.",
    requesterId: "requester-203",
    categoryId: "category-network",
    subcategoryId: "subcategory-wired-network",
    assigneeIds: ["staff-302", "staff-303"],
    status: "In Progress",
    urgencyScore: 74,
    createdAt,
    updatedAt,
    activities: [
      {
        id: "activity-1003-created",
        requestId: "request-1003",
        type: "created",
        createdAt,
        message: "Request created.",
      },
      {
        id: "activity-1003-status",
        requestId: "request-1003",
        type: "status_changed",
        fromStatus: "Assigned",
        toStatus: "In Progress",
        createdAt: updatedAt,
        actorStaffId: "staff-302",
        message: "Status changed from Assigned to In Progress.",
      },
      {
        id: "activity-1003-note",
        requestId: "request-1003",
        type: "progress_note",
        createdAt: updatedAt,
        actorStaffId: "staff-303",
        message: "Checking switch port logs with the network team.",
      },
    ],
  },
  {
    id: "request-1004",
    title: "Restore access to the finance reporting folder",
    description:
      "The monthly reporting team cannot open its shared finance folder.",
    requesterId: "requester-204",
    categoryId: "category-account-access",
    subcategoryId: "subcategory-shared-access",
    assigneeIds: ["staff-301"],
    status: "Waiting",
    urgencyScore: 93,
    createdAt,
    updatedAt,
    activities: [
      {
        id: "activity-1004-created",
        requestId: "request-1004",
        type: "created",
        createdAt,
        message: "Request created.",
      },
      {
        id: "activity-1004-status",
        requestId: "request-1004",
        type: "status_changed",
        fromStatus: "In Progress",
        toStatus: "Waiting",
        createdAt: updatedAt,
        actorStaffId: "staff-301",
        message: "Status changed from In Progress to Waiting.",
      },
    ],
  },
  {
    id: "request-1005",
    title: "Replace retired conference-room display adapter",
    description:
      "The display adapter was replaced and tested with the room's standard laptop.",
    requesterId: "requester-205",
    categoryId: "category-hardware",
    subcategoryId: "subcategory-peripherals",
    assigneeIds: ["staff-302", "staff-304"],
    status: "Completed",
    urgencyScore: 59.9,
    createdAt,
    updatedAt,
    completedAt: updatedAt,
    activities: [
      {
        id: "activity-1005-created",
        requestId: "request-1005",
        type: "created",
        createdAt,
        message: "Request created.",
      },
      {
        id: "activity-1005-status",
        requestId: "request-1005",
        type: "status_changed",
        fromStatus: "In Progress",
        toStatus: "Completed",
        createdAt: updatedAt,
        actorStaffId: "staff-302",
        message: "Status changed from In Progress to Completed.",
      },
    ],
  },
];

const sampleData: AppData = {
  requests,
  staff: [
    {
      id: "staff-301",
      name: "Jordan Lee",
      email: "jordan.lee@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "staff-302",
      name: "Morgan Patel",
      email: "morgan.patel@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "staff-303",
      name: "Riley Chen",
      email: "riley.chen@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "staff-304",
      name: "Casey Rivera",
      email: "casey.rivera@example.test",
      isActive: false,
      createdAt,
      updatedAt,
    },
  ],
  requesters: [
    {
      id: "requester-201",
      name: "Avery Brooks",
      email: "avery.brooks@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "requester-202",
      name: "Taylor Kim",
      email: "taylor.kim@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "requester-203",
      name: "Drew Morgan",
      email: "drew.morgan@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "requester-204",
      name: "Sam Ellis",
      email: "sam.ellis@example.test",
      isActive: true,
      createdAt,
      updatedAt,
    },
    {
      id: "requester-205",
      name: "Alex Quinn",
      email: "alex.quinn@example.test",
      isActive: false,
      createdAt,
      updatedAt,
    },
  ],
  categories: PARENT_CATEGORY_DEFINITIONS.map((category) => ({ ...category })),
  subcategories: [
    {
      id: "subcategory-laptops",
      parentCategoryId: "category-hardware",
      name: "Laptops",
      createdAt,
      updatedAt,
    },
    {
      id: "subcategory-peripherals",
      parentCategoryId: "category-hardware",
      name: "Peripherals",
      createdAt,
      updatedAt,
    },
    {
      id: "subcategory-installation",
      parentCategoryId: "category-software",
      name: "Installation",
      createdAt,
      updatedAt,
    },
    {
      id: "subcategory-wired-network",
      parentCategoryId: "category-network",
      name: "Wired network",
      createdAt,
      updatedAt,
    },
    {
      id: "subcategory-shared-access",
      parentCategoryId: "category-account-access",
      name: "Shared access",
      createdAt,
      updatedAt,
    },
  ],
};

assertValidAppData(sampleData);

function cloneActivity(activity: Activity): Activity {
  return { ...activity };
}

export function createSampleData(): AppData {
  return {
    requests: sampleData.requests.map((request) => ({
      ...request,
      assigneeIds: [...request.assigneeIds],
      activities: request.activities.map(cloneActivity),
    })),
    staff: sampleData.staff.map((staff) => ({ ...staff })),
    requesters: sampleData.requesters.map((requester) => ({ ...requester })),
    categories: sampleData.categories.map((category) => ({ ...category })),
    subcategories: sampleData.subcategories.map((subcategory) => ({
      ...subcategory,
    })),
  };
}
