"use client";

import { Clock3 } from "lucide-react";
import type { Activity, Staff } from "@/types/domain";

function activityLabel(activity: Activity): string {
  if (activity.type === "status_changed") {
    return `${activity.fromStatus} → ${activity.toStatus}`;
  }
  if (activity.type === "reopened") return "Reopened";
  if (activity.type === "progress_note") return "Progress note";
  return activity.type.replaceAll("_", " ");
}

export function ActivityTimeline({
  activities,
  staff,
}: {
  activities: Activity[];
  staff: Staff[];
}) {
  const timeline = [...activities].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
  const reopenCount = activities.filter((activity) => activity.type === "reopened").length;
  const completionCount = activities.filter(
    (activity) => activity.type === "status_changed" && activity.toStatus === "Completed",
  ).length;

  return <section className="detail-section activity-section">
    <div className="section-title-row"><div><h3>Activity</h3>
      <p className="activity-summary">{completionCount} completion{completionCount === 1 ? "" : "s"} · {reopenCount} reopen{reopenCount === 1 ? "" : "s"}</p>
    </div><span className="count-pill">{timeline.length}</span></div>
    {timeline.length === 0
      ? <p className="muted-copy">No activity recorded yet.</p>
      : <ol className="activity-list">{timeline.map((activity) => {
        const actor = activity.actorStaffId
          ? staff.find((person) => person.id === activity.actorStaffId)
          : null;
        return <li key={activity.id}>
          <span className={`activity-icon activity-${activity.type}`}><Clock3 size={13} /></span>
          <div><div className="activity-heading"><strong>{activityLabel(activity)}</strong>
            <time dateTime={activity.createdAt}>{new Intl.DateTimeFormat("en", {
              month: "short",
              day: "numeric",
              year: "numeric",
              hour: "numeric",
              minute: "2-digit",
            }).format(new Date(activity.createdAt))}</time>
          </div><p>{activity.message}</p>{actor && <small>by {actor.name}</small>}</div>
        </li>;
      })}</ol>}
  </section>;
}
