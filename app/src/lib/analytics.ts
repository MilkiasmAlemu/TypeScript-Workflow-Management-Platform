import { getPriority } from "@/lib/priority";
import {
  PARENT_CATEGORY_DEFINITIONS,
  type AppData,
  type Request,
  type Status,
} from "@/types/domain";

export type AnalyticsPeriod = "today" | "week" | "month" | "year" | "all";

export interface CountItem {
  id: string;
  label: string;
  count: number;
}

export interface StaffWorkload {
  staffId: string;
  name: string;
  isActive: boolean;
  primary: number;
  supporting: number;
  total: number;
}

export interface TrendPoint {
  key: string;
  label: string;
  created: number;
  completed: number;
}

export interface HistoricalAnalytics {
  requestsReceived: number;
  requestsCompleted: number;
  averageResolutionMs: number | null;
  trends: TrendPoint[];
}

export interface AnalyticsSummary {
  total: number;
  unresolved: number;
  completed: number;
  criticalUnresolved: number;
  statuses: CountItem[];
  priorities: CountItem[];
  categories: CountItem[];
  subcategories: CountItem[];
  staffWorkload: StaffWorkload[];
  history: HistoricalAnalytics;
}

const STATUSES: readonly Status[] = [
  "New",
  "Assigned",
  "In Progress",
  "Waiting",
  "Completed",
];
const PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;

function localDayStart(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

function periodStart(period: AnalyticsPeriod, now: Date, requests: readonly Request[]): Date {
  const start = localDayStart(now);
  switch (period) {
    case "today":
      return start;
    case "week": {
      const daysSinceMonday = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - daysSinceMonday);
      return start;
    }
    case "month":
      start.setDate(1);
      return start;
    case "year":
      start.setMonth(0, 1);
      return start;
    case "all": {
      if (requests.length === 0) return start;
      const firstCreated = requests.reduce(
        (earliest, request) =>
          Date.parse(request.createdAt) < earliest
            ? Date.parse(request.createdAt)
            : earliest,
        Number.POSITIVE_INFINITY,
      );
      const first = new Date(firstCreated);
      first.setDate(1);
      first.setHours(0, 0, 0, 0);
      return first;
    }
  }
}

function dateKey(date: Date, period: AnalyticsPeriod): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  if (period === "year" || period === "all") return `${year}-${month}`;
  if (period === "today") return `${year}-${month}-${day}T${String(date.getHours()).padStart(2, "0")}`;
  return `${year}-${month}-${day}`;
}

function dateLabel(date: Date, period: AnalyticsPeriod): string {
  if (period === "today") {
    return new Intl.DateTimeFormat("en", { hour: "numeric" }).format(date);
  }
  if (period === "year" || period === "all") {
    return new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(date);
  }
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(date);
}

function createTrendBuckets(
  period: AnalyticsPeriod,
  start: Date,
  now: Date,
): TrendPoint[] {
  const cursor = new Date(start);
  if (period === "today") cursor.setMinutes(0, 0, 0);
  const buckets: TrendPoint[] = [];
  while (cursor <= now) {
    buckets.push({
      key: dateKey(cursor, period),
      label: dateLabel(cursor, period),
      created: 0,
      completed: 0,
    });
    if (period === "today") cursor.setHours(cursor.getHours() + 1);
    else if (period === "year" || period === "all") cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
    if (buckets.length > 10_000) break;
  }
  return buckets;
}

function eventDateKey(timestamp: string, period: AnalyticsPeriod): string {
  return dateKey(new Date(timestamp), period);
}

function completionTimes(request: Request): string[] {
  const times = request.activities
    .filter((activity) => activity.type === "status_changed" && activity.toStatus === "Completed")
    .map((activity) => activity.createdAt);
  if (request.status === "Completed" && request.completedAt && !times.includes(request.completedAt)) {
    times.push(request.completedAt);
  }
  return times;
}

function countItems(
  requests: readonly Request[],
  entries: readonly { id: string; name: string }[],
  getId: (request: Request) => string | undefined,
): CountItem[] {
  return entries.map((entry) => ({
    id: entry.id,
    label: entry.name,
    count: requests.filter((request) => getId(request) === entry.id).length,
  }));
}

function historicalAnalytics(
  requests: readonly Request[],
  period: AnalyticsPeriod,
  now: Date,
): HistoricalAnalytics {
  const start = periodStart(period, now, requests);
  const startMs = start.getTime();
  const endMs = now.getTime();
  if (period === "all" && requests.length === 0) {
    return {
      requestsReceived: 0,
      requestsCompleted: 0,
      averageResolutionMs: null,
      trends: [],
    };
  }
  const trends = createTrendBuckets(period, start, now);
  const buckets = new Map(trends.map((point) => [point.key, point]));
  const received = requests.filter((request) => {
    const created = Date.parse(request.createdAt);
    return created >= startMs && created <= endMs;
  });
  for (const request of received) {
    const bucket = buckets.get(eventDateKey(request.createdAt, period));
    if (bucket) bucket.created += 1;
  }

  const completedInPeriod: { request: Request; timestamp: string }[] = [];
  for (const request of requests) {
    const times = completionTimes(request)
      .filter((timestamp) => {
        const value = Date.parse(timestamp);
        return value >= startMs && value <= endMs;
      })
      .sort((a, b) => Date.parse(a) - Date.parse(b));
    const requestBucketKeys = new Set(times.map((timestamp) => eventDateKey(timestamp, period)));
    for (const key of requestBucketKeys) {
      const bucket = buckets.get(key);
      if (bucket) bucket.completed += 1;
    }
    const latest = times.at(-1);
    if (latest) completedInPeriod.push({ request, timestamp: latest });
  }

  const durations = completedInPeriod
    .map(({ request, timestamp }) => Date.parse(timestamp) - Date.parse(request.createdAt))
    .filter((duration) => Number.isFinite(duration) && duration >= 0);

  return {
    requestsReceived: received.length,
    requestsCompleted: completedInPeriod.length,
    averageResolutionMs:
      durations.length > 0
        ? durations.reduce((sum, duration) => sum + duration, 0) / durations.length
        : null,
    trends,
  };
}

export function calculateAnalytics(
  data: AppData,
  period: AnalyticsPeriod = "month",
  now: Date = new Date(),
): AnalyticsSummary {
  const operational = data.requests.filter((request) => !request.archivedAt);
  const unresolved = operational.filter((request) => request.status !== "Completed");
  const categoryChoices = PARENT_CATEGORY_DEFINITIONS.map(({ id, name }) => ({ id, name }));

  const staffWorkload = data.staff.map((staff) => {
    const assigned = unresolved.filter((request) => request.assigneeIds.includes(staff.id));
    const primary = assigned.filter((request) => request.assigneeIds[0] === staff.id).length;
    return {
      staffId: staff.id,
      name: staff.name,
      isActive: staff.isActive,
      primary,
      supporting: assigned.length - primary,
      total: assigned.length,
    };
  });

  return {
    total: operational.length,
    unresolved: unresolved.length,
    completed: operational.filter((request) => request.status === "Completed").length,
    criticalUnresolved: unresolved.filter((request) => request.urgencyScore >= 90).length,
    statuses: STATUSES.map((status) => ({
      id: status,
      label: status,
      count: operational.filter((request) => request.status === status).length,
    })),
    priorities: PRIORITIES.map((priority) => ({
      id: priority,
      label: priority,
      count: operational.filter((request) => getPriority(request.urgencyScore) === priority).length,
    })),
    categories: countItems(operational, categoryChoices, (request) => request.categoryId),
    subcategories: countItems(
      operational,
      data.subcategories,
      (request) => request.subcategoryId,
    ).filter((item) => item.count > 0),
    staffWorkload: staffWorkload.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    history: historicalAnalytics(data.requests, period, now),
  };
}

export function getPeriodStart(
  period: AnalyticsPeriod,
  now: Date = new Date(),
  requests: readonly Request[] = [],
): Date {
  return periodStart(period, now, requests);
}
