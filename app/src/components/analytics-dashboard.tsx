"use client";

import { useMemo, useState } from "react";
import {
  calculateAnalytics,
  type AnalyticsPeriod,
  type CountItem,
  type TrendPoint,
} from "@/lib/analytics";
import type { AppData } from "@/types/domain";

const PERIOD_OPTIONS: { value: AnalyticsPeriod; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "all", label: "All time" },
];

function formatDuration(milliseconds: number | null): string {
  if (milliseconds === null || !Number.isFinite(milliseconds)) return "No completed requests";
  const hours = milliseconds / (60 * 60 * 1000);
  if (hours < 24) return `${hours.toFixed(1)} hours`;
  const days = hours / 24;
  return `${days.toFixed(1)} days`;
}

function Distribution({
  title,
  items,
  tone,
}: {
  title: string;
  items: CountItem[];
  tone: string;
}) {
  const maximum = Math.max(1, ...items.map((item) => item.count));
  return <section className="analytics-panel panel">
    <div className="panel-heading"><div><h2>{title}</h2></div></div>
    <div className="analytics-bars">
      {items.map((item) => <div className="analytics-bar-row" key={item.id}>
        <span title={item.label}>{item.label}</span>
        <div className="analytics-bar-track"><i className={tone} style={{ width: `${(item.count / maximum) * 100}%` }} /></div>
        <strong>{item.count}</strong>
      </div>)}
      {items.length === 0 && <p className="analytics-empty">No data available.</p>}
    </div>
  </section>;
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  const maximum = Math.max(1, ...points.flatMap((point) => [point.created, point.completed]));
  const labelStep = Math.max(1, Math.ceil(points.length / 8));
  if (points.length === 0) return <p className="analytics-empty">No historical data available.</p>;
  return <div className="trend-chart" role="img" aria-label="Requests created and completed over the selected period">
    {points.map((point, index) => <div className="trend-column" key={point.key} title={`${point.label}: ${point.created} created, ${point.completed} completed`}>
      <div className="trend-bars">
        <i className="trend-created" style={{ height: `${(point.created / maximum) * 100}%` }} />
        <i className="trend-completed" style={{ height: `${(point.completed / maximum) * 100}%` }} />
      </div>
      {index % labelStep === 0 || index === points.length - 1
        ? <span>{point.label}</span>
        : <span aria-hidden="true">&nbsp;</span>}
    </div>)}
  </div>;
}

export function AnalyticsDashboard({ data }: { data: AppData }) {
  const [period, setPeriod] = useState<AnalyticsPeriod>("month");
  const summary = useMemo(() => calculateAnalytics(data, period), [data, period]);
  const received = summary.history.requestsReceived;
  const completed = summary.history.requestsCompleted;

  return <section className="analytics-page">
    <div className="page-heading analytics-heading">
      <div><p className="eyebrow">WORKSPACE INSIGHTS</p><h1>Analytics</h1>
        <p className="page-subtitle">A current view of request flow, categories, and assigned workload.</p></div>
    </div>
    <section className="analytics-section">
      <div className="analytics-section-heading"><div><h2>Workflow overview</h2><p>Current active workload · archived requests excluded</p></div></div>
      <div className="analytics-stat-grid">
        <article className="analytics-stat"><span>Total requests</span><strong>{summary.total}</strong><small>Active and completed</small></article>
        <article className="analytics-stat"><span>Unresolved</span><strong>{summary.unresolved}</strong><small>Not currently completed</small></article>
        <article className="analytics-stat"><span>Completed</span><strong>{summary.completed}</strong><small>Currently completed</small></article>
        <article className="analytics-stat"><span>Critical unresolved</span><strong>{summary.criticalUnresolved}</strong><small>Urgency score 90–100</small></article>
      </div>
      <div className="analytics-two-column">
        <Distribution title="Status distribution" items={summary.statuses} tone="analytics-status-bar" />
        <Distribution title="Priority distribution" items={summary.priorities} tone="analytics-priority-bar" />
      </div>
    </section>

    <section className="analytics-section">
      <div className="analytics-section-heading"><div><h2>Category analysis</h2><p>Current non-archived requests by parent and custom subcategory.</p></div></div>
      <div className="analytics-two-column">
        <Distribution title="Parent categories" items={summary.categories} tone="analytics-category-bar" />
        <Distribution title="Subcategories" items={summary.subcategories} tone="analytics-subcategory-bar" />
      </div>
    </section>

    <section className="analytics-section">
      <div className="analytics-section-heading"><div><h2>Staff workload</h2><p>Unresolved assignments only; counts are not performance or time-worked measures.</p></div></div>
      <section className="analytics-panel panel workload-panel">
        <div className="panel-heading"><div><h2>Assigned requests by staff member</h2></div></div>
        <div className="analytics-table-scroll"><table className="analytics-table">
          <thead><tr><th>Staff member</th><th>Primary</th><th>Supporting</th><th>Total assigned</th></tr></thead>
          <tbody>{summary.staffWorkload.map((staff) => <tr key={staff.staffId}>
            <td><strong>{staff.name}</strong>{!staff.isActive && <span className="analytics-inactive">Inactive</span>}</td>
            <td>{staff.primary}</td><td>{staff.supporting}</td><td><strong>{staff.total}</strong></td>
          </tr>)}
            {summary.staffWorkload.length === 0 && <tr><td colSpan={4} className="analytics-empty">No staff records available.</td></tr>}
          </tbody>
        </table></div>
      </section>
    </section>

    <section className="analytics-section">
      <div className="analytics-section-heading historical-heading">
        <div><h2>Historical analytics</h2><p>Includes archived requests and activity-based completion history.</p></div>
        <label className="analytics-period"><span>Period</span><select aria-label="Historical analytics period" value={period} onChange={(event) => setPeriod(event.target.value as AnalyticsPeriod)}>
          {PERIOD_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select></label>
      </div>
      <div className="analytics-history-summary">
        <article className="analytics-stat"><span>Requests received</span><strong>{received}</strong><small>Created in period</small></article>
        <article className="analytics-stat"><span>Requests completed</span><strong>{completed}</strong><small>Unique requests with completion in period</small></article>
        <article className="analytics-stat"><span>Average resolution</span><strong className="duration-stat">{formatDuration(summary.history.averageResolutionMs)}</strong><small>Creation to latest in-period completion</small></article>
      </div>
      <section className="analytics-panel panel trend-panel">
        <div className="panel-heading trend-heading"><div><h2>Creation and completion trend</h2><p>Distinct completion events are counted once per request in each interval.</p></div>
          <div className="trend-legend"><span><i className="trend-created" />Created</span><span><i className="trend-completed" />Completed</span></div>
        </div>
        <TrendChart points={summary.history.trends} />
        {summary.history.trends.length === 0 && <p className="analytics-empty">No historical requests in this period.</p>}
      </section>
    </section>
  </section>;
}
