import type { PoolClient } from "pg";
import { assertValidAppData } from "@/lib/validation";
import { mapWorkspaceRows } from "@/lib/db-mapping";
import { PARENT_CATEGORY_DEFINITIONS, type AppData } from "@/types/domain";

export async function readWorkspaceRevision(client: PoolClient): Promise<number> {
  const result = await client.query<{ revision: string }>(
    "SELECT revision::text FROM workspace_state WHERE id = 'main'",
  );
  if (result.rowCount !== 1) throw new Error("Workspace revision is not initialized.");
  const revision = Number(result.rows[0].revision);
  if (!Number.isSafeInteger(revision) || revision < 0) {
    throw new Error("Workspace revision is invalid.");
  }
  return revision;
}

export async function loadWorkspaceData(client: PoolClient): Promise<AppData> {
  const categories = await client.query("SELECT id, name FROM categories ORDER BY id");
  const subcategories = await client.query("SELECT id, parent_category_id, name, created_at, updated_at FROM subcategories ORDER BY created_at, id");
  const staff = await client.query("SELECT id, name, email, is_active, created_at, updated_at FROM staff ORDER BY created_at, id");
  const requesters = await client.query("SELECT id, name, email, is_active, created_at, updated_at FROM requesters ORDER BY created_at, id");
  const requests = await client.query("SELECT id, title, description, requester_id, category_id, subcategory_id, status, urgency_score::text AS urgency_score, created_at, updated_at, completed_at, archived_at, archived_by_staff_id FROM requests ORDER BY created_at, id");
  const assignees = await client.query("SELECT request_id, staff_id, position FROM request_assignees ORDER BY request_id, position");
  const activities = await client.query("SELECT id, request_id, position, created_at, actor_staff_id, event_type, message, from_status, to_status FROM activities ORDER BY request_id, position");

  const data = mapWorkspaceRows({
    categories: categories.rows,
    subcategories: subcategories.rows,
    staff: staff.rows,
    requesters: requesters.rows,
    requests: requests.rows,
    assignees: assignees.rows,
    activities: activities.rows,
  });
  assertValidAppData(data);
  return data;
}

export async function persistWorkspaceData(
  client: PoolClient,
  data: AppData,
): Promise<void> {
  assertValidAppData(data);
  const categories = await client.query<{ id: string; name: string }>(
    "SELECT id, name FROM categories ORDER BY id",
  );
  const expectedCategories = [...PARENT_CATEGORY_DEFINITIONS]
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (JSON.stringify(categories.rows) !== JSON.stringify(expectedCategories)) {
    throw new Error("Database parent categories do not match the permanent domain categories.");
  }

  await client.query("DELETE FROM requests");
  await client.query("DELETE FROM subcategories");
  await client.query("DELETE FROM requesters");
  await client.query("DELETE FROM staff");

  for (const person of data.staff) {
    await client.query(
      "INSERT INTO staff (id, name, email, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [person.id, person.name, person.email, person.isActive, person.createdAt, person.updatedAt],
    );
  }
  for (const requester of data.requesters) {
    await client.query(
      "INSERT INTO requesters (id, name, email, is_active, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)",
      [requester.id, requester.name, requester.email, requester.isActive, requester.createdAt, requester.updatedAt],
    );
  }
  for (const subcategory of data.subcategories) {
    await client.query(
      "INSERT INTO subcategories (id, parent_category_id, name, created_at, updated_at) VALUES ($1, $2, $3, $4, $5)",
      [subcategory.id, subcategory.parentCategoryId, subcategory.name, subcategory.createdAt, subcategory.updatedAt],
    );
  }
  for (const request of data.requests) {
    await client.query(
      `INSERT INTO requests (
        id, title, description, requester_id, category_id, subcategory_id, status,
        urgency_score, created_at, updated_at, completed_at, archived_at, archived_by_staff_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        request.id,
        request.title,
        request.description,
        request.requesterId,
        request.categoryId,
        request.subcategoryId ?? null,
        request.status,
        request.urgencyScore,
        request.createdAt,
        request.updatedAt,
        request.completedAt ?? null,
        request.archivedAt ?? null,
        request.archivedByStaffId ?? null,
      ],
    );
    for (const [position, staffId] of request.assigneeIds.entries()) {
      await client.query(
        "INSERT INTO request_assignees (request_id, staff_id, position) VALUES ($1, $2, $3)",
        [request.id, staffId, position],
      );
    }
    for (const [position, activity] of request.activities.entries()) {
      const status = activity.type === "status_changed" || activity.type === "reopened";
      await client.query(
        `INSERT INTO activities (
          id, request_id, position, created_at, actor_staff_id, event_type,
          message, from_status, to_status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          activity.id,
          request.id,
          position,
          activity.createdAt,
          activity.actorStaffId ?? null,
          activity.type,
          activity.message,
          status ? activity.fromStatus : null,
          status ? activity.toStatus : null,
        ],
      );
    }
  }
}

export async function incrementWorkspaceRevision(
  client: PoolClient,
  expectedRevision: number,
): Promise<number> {
  const result = await client.query<{ revision: string }>(
    `UPDATE workspace_state
       SET revision = revision + 1
     WHERE id = 'main' AND revision = $1
     RETURNING revision::text`,
    [expectedRevision],
  );
  if (result.rowCount !== 1) throw new Error("Workspace revision changed during transaction.");
  const revision = Number(result.rows[0].revision);
  if (!Number.isSafeInteger(revision)) throw new Error("Workspace revision exceeded safe integer range.");
  return revision;
}
