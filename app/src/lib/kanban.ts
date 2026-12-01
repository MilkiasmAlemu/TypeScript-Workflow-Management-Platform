import type { Request, Status } from "@/types/domain";

export const REQUEST_STATUSES: readonly Status[] = [
  "New",
  "Assigned",
  "In Progress",
  "Waiting",
  "Completed",
];

export function groupRequestsByStatus(
  requests: readonly Request[],
): Record<Status, Request[]> {
  const groups: Record<Status, Request[]> = {
    New: [],
    Assigned: [],
    "In Progress": [],
    Waiting: [],
    Completed: [],
  };
  for (const request of requests) groups[request.status].push(request);
  return groups;
}
