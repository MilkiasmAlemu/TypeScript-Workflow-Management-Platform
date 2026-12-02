import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  expect,
  test,
} from "@playwright/test";
import {
  APP_URL,
  baselineBackup,
  isolatedSchemaName,
  openWorkspace,
  resetWorkspace,
  startNextServer,
  workspace,
  type WorkspaceSnapshot,
} from "./support";

function priorityFor(score: number | undefined): string | undefined {
  if (score === undefined) return undefined;
  if (score < 30) return "Low";
  if (score < 60) return "Medium";
  if (score < 90) return "High";
  return "Critical";
}

test.beforeEach(async ({ request }) => {
  await resetWorkspace(request);
});

test("database startup, navigation, sidebar controls, and desktop/mobile rendering", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await openWorkspace(page);
  await expect(page.getByRole("status")).toContainText("PostgreSQL");

  const navigation: Array<[string, string]> = [
    ["Archive", "Archived requests"],
    ["Staff", "Staff members"],
    ["Requesters", "Requesters"],
    ["Categories", "Categories"],
    ["Analytics", "Analytics"],
    ["Settings & Backup", "Settings & Backup"],
  ];
  for (const [label, heading] of navigation) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
  }
  await page.getByRole("button", { name: /^Requests/ }).click();
  await expect(page.getByRole("heading", { name: "Service requests" })).toBeVisible();

  const collapse = page.getByRole("button", { name: "Collapse sidebar" });
  await collapse.click();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();

  await mkdir(path.resolve("test-results/screenshots"), { recursive: true });
  await page.screenshot({
    path: path.resolve("test-results/screenshots/database-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("heading", { name: "Service requests" })).toBeVisible();
  const overflow = await page.evaluate(() => ({
    hasOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    offenders: Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .map((element) => {
        const bounds = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          className: typeof element.className === "string" ? element.className : "",
          right: Math.round(bounds.right),
          width: Math.round(bounds.width),
        };
      })
      .filter((element) => element.right > document.documentElement.clientWidth + 1)
      .slice(0, 8),
  }));
  await page.screenshot({
    path: path.resolve("test-results/screenshots/database-mobile.png"),
    fullPage: true,
  });
  expect(overflow.hasOverflow, `horizontal overflow at ${overflow.width}px: ${JSON.stringify(overflow)}`).toBe(false);
  expect(pageErrors).toEqual([]);
});

test("request creation validates required fields and persists a New unassigned request", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "New request" }).click();
  await expect(page.getByRole("dialog", { name: "Create a request" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("button", { name: "Create request" }).click();
  await expect(page.getByText("Enter a request title.")).toBeVisible();
  await expect(page.getByText("Add a short description.")).toBeVisible();
  await expect(page.getByText("Choose a requester.")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.getByRole("textbox", { name: /Title/ }).fill("E2E unassigned request");
  await page.getByRole("textbox", { name: /Description/ }).fill("Created through the browser acceptance suite.");
  await page.getByRole("combobox", { name: /Requester/ }).selectOption("requester-201");
  const dialog = page.getByRole("dialog", { name: "Create a request" });
  await dialog.getByRole("spinbutton").fill("100.1");
  await page.getByRole("button", { name: "Create request" }).click();
  await expect(page.getByText("Enter a score from 0 to 100.")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
  await dialog.getByRole("spinbutton").fill("0");
  await page.getByRole("button", { name: "Create request" }).click();

  const row = page.getByRole("row", { name: /E2E unassigned request/ });
  await expect(row).toBeVisible();
  await expect(row.getByText("New")).toBeVisible();
  await expect(row.getByText("Unassigned", { exact: true })).toBeVisible();
  const snapshot = await workspace(request);
  const created = snapshot.data.requests.find((item) => item.title === "E2E unassigned request");
  expect(created).toBeTruthy();
  expect(created?.status).toBe("New");
  expect(created?.assigneeIds).toEqual([]);
  expect(created?.id).not.toBe("");
  expect(Number.isFinite(Date.parse(created?.createdAt ?? ""))).toBe(true);
});

test("request creation supports decimal urgency, categories, ordered multiple assignees, and priority boundaries", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("textbox", { name: /Title/ }).fill("E2E multi-assignee request");
  await page.getByRole("textbox", { name: /Description/ }).fill("Verify ordered assignees and category relationships.");
  await page.getByRole("combobox", { name: /Requester/ }).selectOption("requester-202");
  const dialog = page.getByRole("dialog", { name: "Create a request" });
  await dialog.getByRole("spinbutton").fill("30.5");
  await dialog.getByRole("combobox").nth(1).selectOption("category-software");
  await dialog.getByRole("combobox").nth(2).selectOption("subcategory-installation");
  await page.getByRole("checkbox", { name: /Jordan Lee/ }).check();
  await page.getByRole("checkbox", { name: /Morgan Patel/ }).check();
  await page.getByRole("button", { name: "Create request" }).click();

  const row = page.getByRole("row", { name: /E2E multi-assignee request/ });
  await expect(row).toBeVisible();
  await expect(
    row.getByRole("combobox", { name: "Change status for E2E multi-assignee request" }),
  ).toHaveValue("Assigned");
  await expect(row.getByText("Medium")).toBeVisible();
  const snapshot = await workspace(request);
  const created = snapshot.data.requests.find((item) => item.title === "E2E multi-assignee request");
  expect(created?.urgencyScore).toBe(30.5);
  expect(created?.categoryId).toBe("category-software");
  expect(created?.subcategoryId).toBe("subcategory-installation");
  expect(created?.assigneeIds).toEqual(["staff-301", "staff-302"]);
  expect(created?.activities.some((activity) => activity.type === "created")).toBe(true);

  const boundaries: Array<[number, string]> = [
    [29.9, "Low"],
    [30, "Medium"],
    [59.9, "Medium"],
    [60, "High"],
    [89.9, "High"],
    [90, "Critical"],
    [100, "Critical"],
  ];
  for (const [score, priority] of boundaries) {
    const input = {
      title: `Urgency boundary ${score}`,
      description: "Priority classification boundary.",
      requesterId: "requester-201",
      categoryId: "category-hardware",
      urgencyScore: score,
    };
    const current = await workspace(request);
    const response = await request.post(`${APP_URL}/api/operations`, {
      data: {
        expectedRevision: current.revision,
        command: { type: "createRequest", input },
      },
    });
    expect(response.status(), `create request at score ${score}`).toBe(200);
    const updated = await response.json() as { data: WorkspaceSnapshot["data"] };
    const item = updated.data.requests.find((item) => item.title === `Urgency boundary ${score}`);
    expect(item?.urgencyScore).toBe(score);
    expect(priorityFor(item?.urgencyScore)).toBe(priority);
  }
});

test("request editing, inline updates, full lifecycle, activity, archive and deletion", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "View Laptop battery no longer holds charge" }).click();
  await expect(page.getByRole("complementary", { name: /Details for Laptop battery/ })).toBeVisible();

  await page.getByLabel("Assign staff member").selectOption("staff-301");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  const details = page.getByRole("complementary", { name: /Details for Laptop battery/ });
  const status = details.getByRole("combobox").first();
  await expect(status).toHaveValue("Assigned");
  await page.getByLabel("Assign staff member").selectOption("staff-302");
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(details.getByText("Morgan Patel", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Move Jordan Lee down" }).click();

  await status.selectOption("In Progress");
  await expect(status).toHaveValue("In Progress");
  await page.getByRole("textbox", { name: "Progress note" }).fill("E2E progress update.");
  await page.getByRole("button", { name: "Add note" }).click();
  await expect(page.getByText("E2E progress update.")).toBeVisible();

  await page.getByRole("button", { name: "Complete request" }).click();
  await expect(page.getByText("Add a short completion note.")).toBeVisible();
  await page.getByRole("textbox", { name: "Completion note" }).fill("E2E completion confirmed.");
  await page.getByRole("button", { name: "Complete request" }).click();
  await expect(status).toHaveValue("Completed");

  await page.getByRole("button", { name: "Reopen request" }).click();
  await expect(page.getByText("Add a reason for reopening this request.")).toBeVisible();
  await page.getByRole("textbox", { name: "Reopen reason" }).fill("E2E follow-up required.");
  await page.getByRole("button", { name: "Reopen request" }).click();
  await expect(status).toHaveValue("In Progress");
  await expect(page.locator(".activity-summary")).toContainText("1 completion");
  await expect(page.locator(".activity-summary")).toContainText("1 reopen");
  await expect(page.getByText("E2E follow-up required.")).toBeVisible();
  await page.getByRole("textbox", { name: "Completion note" }).fill("E2E second completion.");
  await page.getByRole("button", { name: "Complete request" }).click();
  await expect(status).toHaveValue("Completed");
  await expect(page.locator(".activity-summary")).toContainText("2 completions");

  await page.getByRole("complementary", { name: /Details for Laptop battery/ })
    .getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("dialog", { name: "Archive request?" }).getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("row", { name: /Laptop battery no longer holds charge/ })).toBeVisible();
  await page.getByRole("button", { name: "View Laptop battery no longer holds charge" }).click();
  await page.getByRole("button", { name: "Restore", exact: true }).click();
  await page.getByRole("dialog", { name: "Restore request?" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("button", { name: /^Requests/ })).toBeVisible();

  const persisted = await workspace(request);
  const item = persisted.data.requests.find((entry) => entry.id === "request-1001");
  expect(item?.status).toBe("Completed");
  expect(item?.archivedAt).toBeUndefined();
  expect(item?.assigneeIds).toEqual(["staff-302", "staff-301"]);
  expect(item?.activities.some((activity) => activity.message.includes("Completion note: E2E completion confirmed."))).toBe(true);
  expect(item?.activities.some((activity) => activity.message.includes("E2E follow-up required."))).toBe(true);

  await page.getByRole("button", { name: /^Requests/ }).click();
  await page.getByRole("button", { name: "View Laptop battery no longer holds charge" }).click();
  await page.getByRole("button", { name: "Delete request" }).click();
  await page.getByRole("dialog", { name: "Delete request permanently?" }).getByRole("button", { name: "Confirm" }).click();
  expect((await workspace(request)).data.requests.some((entry) => entry.id === "request-1001")).toBe(false);
});

test("filter reset remains pointer-accessible while the filter popover is open", async ({ page }) => {
  test.setTimeout(12_000);
  await openWorkspace(page);
  await page.locator("details.filter-menu > summary").click();
  await page.getByRole("button", { name: "Status New: neutral" }).click();
  const reset = page.getByRole("button", { name: "Reset" });
  await expect(reset).toBeVisible();
  await reset.click({ timeout: 4_000 });
  await expect(reset).toHaveCount(0);
});

test("search, include/exclude filters, saved views, sorting, and Kanban use the matching request set", async ({ page, request }) => {
  await openWorkspace(page);
  const search = page.getByRole("searchbox", { name: "Search requests" });
  await search.fill("LAPTOP BATTERY");
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toBeVisible();
  await expect(page.locator(".count-pill").first()).toHaveText("1");
  await search.fill("battery health check");
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toBeVisible();
  await search.fill("request-1001");
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toBeVisible();
  await search.fill("Jordan Lee");
  await expect(page.getByRole("row", { name: /Install approved design software/ })).toBeVisible();
  await search.fill("");

  await page.getByText("Filters", { exact: false }).first().click();
  await page.getByRole("button", { name: "Status New: neutral" }).click();
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Install approved design software/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Status Assigned: neutral" }).click();
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Install approved design software/ })).toBeVisible();
  await page.getByRole("button", { name: "Status New: include" }).click();
  await expect(page.getByRole("row", { name: /Laptop battery/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Install approved design software/ })).toBeVisible();
  await page.locator("details.filter-menu > summary").click();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByRole("row")).toHaveCount(6);

  await page.getByRole("combobox", { name: "Sort requests by" }).selectOption("title");
  await page.getByRole("button", { name: "Sort descending" }).click();
  const firstTitle = await page.locator("tbody tr .request-title-button strong").first().textContent();
  expect(firstTitle?.toLocaleLowerCase()).toBe("install approved design software");

  await search.fill("LAPTOP");
  await page.getByRole("textbox", { name: "Saved view name" }).fill("E2E laptop view");
  await page.getByRole("button", { name: "Save as" }).click();
  await expect(page.getByRole("combobox", { name: "Apply saved view" })).toHaveValue(/.+/);
  await search.fill("");
  await page.getByRole("combobox", { name: "Apply saved view" }).selectOption("");
  await expect(search).toHaveValue("");
  await page.getByRole("combobox", { name: "Apply saved view" }).selectOption({ label: "E2E laptop view" });
  await expect(search).toHaveValue("LAPTOP");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Service requests" })).toBeVisible();
  await page.getByRole("combobox", { name: "Apply saved view" }).selectOption({ label: "E2E laptop view" });
  await expect(search).toHaveValue("LAPTOP");
  await search.fill("design software");
  await page.getByRole("button", { name: "Update" }).click();
  await page.getByRole("textbox", { name: "Saved view name" }).fill("E2E updated view");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("combobox", { name: "Apply saved view" })).toContainText("E2E updated view");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("combobox", { name: "Apply saved view" })).not.toContainText("E2E updated view");

  await search.fill("");
  await page.getByRole("button", { name: "Board" }).click();
  await expect(page.locator(".kanban-column")).toHaveCount(5);
  await expect(page.locator(".kanban-column").filter({ has: page.getByRole("heading", { name: "New", exact: true }) })).toBeVisible();
  await expect(page.getByRole("region", { name: "New, 1 requests" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Assigned, 1 requests" })).toBeVisible();
  await search.fill("");
  await page.getByRole("combobox", { name: "Change status for Install approved design software" }).selectOption("In Progress");
  await expect.poll(async () => (await workspace(request)).data.requests.find((item) => item.id === "request-1002")?.status)
    .toBe("In Progress");
  await search.fill("Laptop battery");
  await expect(page.getByRole("region", { name: "New, 1 requests" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Assigned, 0 requests" })).toBeVisible();
  await page.getByRole("button", { name: "Laptop battery no longer holds charge" }).click();
  await expect(page.getByRole("complementary", { name: /Details for Laptop battery/ })).toBeVisible();
  const current = await workspace(request);
  expect(current.data.requests).toHaveLength(5);
});

test("directory and category forms validate input and preserve existing relationships", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Staff", exact: true }).click();
  await page.getByRole("button", { name: "Add staff" }).click();
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await page.getByRole("textbox", { name: "Full name" }).fill("E2E Staff");
  await page.getByRole("textbox", { name: "Email" }).fill("not-an-email");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await page.getByRole("textbox", { name: "Email" }).fill("jordan.lee@example.test");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("This email address is already in use.")).toBeVisible();
  await page.getByRole("textbox", { name: "Email" }).fill("e2e.staff@example.test");
  await page.getByRole("button", { name: "Add person" }).click();
  const newStaff = page.locator(".directory-entry").filter({ hasText: "E2E Staff" });
  await expect(newStaff.getByText("E2E Staff", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit E2E Staff" }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("E2E Staff Edited");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.locator(".directory-entry").filter({ hasText: "E2E Staff Edited" })
      .getByText("E2E Staff Edited", { exact: true }),
  ).toBeVisible();
  await page.locator(".directory-entry").filter({ hasText: "Jordan Lee" })
    .getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page.locator(".directory-entry").filter({ hasText: "Jordan Lee" }).getByText("Inactive")).toBeVisible();

  await page.getByRole("button", { name: "Requesters", exact: true }).click();
  await page.getByRole("button", { name: "Add requester" }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("E2E Requester");
  await page.getByRole("textbox", { name: "Email" }).fill("e2e.requester@example.test");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByText("E2E Requester", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit E2E Requester" }).click();
  await page.getByRole("textbox", { name: "Full name" }).fill("E2E Requester Edited");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("E2E Requester Edited", { exact: true })).toBeVisible();
  await page.locator(".directory-entry").filter({ hasText: "Avery Brooks" })
    .getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(page.locator(".directory-entry").filter({ hasText: "Avery Brooks" }).getByText("Inactive")).toBeVisible();
  await page.locator(".directory-entry").filter({ hasText: "Avery Brooks" })
    .getByRole("button", { name: "History" }).click();
  await expect(page.getByRole("heading", { name: "Request history" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Laptop battery no longer holds charge/ })).toBeVisible();

  await page.getByRole("button", { name: "Categories", exact: true }).click();
  await expect(page.getByRole("button", { name: "Hardware" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Software" })).toBeVisible();
  await page.getByRole("button", { name: "Add subcategory" }).click();
  await page.getByRole("textbox", { name: /Name/ }).fill("E2E Peripherals");
  await page.getByRole("button", { name: "Create subcategory" }).click();
  await expect(page.getByText("E2E Peripherals", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit E2E Peripherals" }).click();
  await page.getByRole("textbox", { name: /Name/ }).fill("E2E Accessories");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("E2E Accessories", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete E2E Accessories" }).click();
  await page.getByRole("dialog", { name: "Delete subcategory?" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("E2E Accessories", { exact: true })).toHaveCount(0);

  const data = await workspace(request);
  expect(data.data.staff.some((item) => item.name === "E2E Staff Edited")).toBe(true);
  expect(data.data.staff.find((item) => item.name === "Jordan Lee")?.isActive).toBe(false);
  expect(data.data.requesters.some((item) => item.name === "E2E Requester Edited")).toBe(true);
  expect(data.data.requesters.find((item) => item.name === "Avery Brooks")?.isActive).toBe(false);
  expect(data.data.requests.find((item) => item.id === "request-1001")?.requesterId).toBe("requester-201");
  expect(data.data.categories).toHaveLength(5);
  expect(data.data.subcategories.some((item) => item.name === "E2E Accessories")).toBe(false);
});

test("analytics values match the deterministic five-request fixture", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  const stat = (name: string) => page.locator(".analytics-stat")
    .filter({ has: page.getByText(name, { exact: true }) }).locator("strong");
  await expect(stat("Total requests")).toHaveText("5");
  await expect(stat("Unresolved")).toHaveText("4");
  await expect(stat("Completed")).toHaveText("1");
  await expect(stat("Critical unresolved")).toHaveText("1");

  await expect(page.locator(".analytics-panel").filter({ hasText: "Status distribution" })).toContainText("New");
  const statuses = page.locator(".analytics-panel").filter({ hasText: "Status distribution" }).locator(".analytics-bar-row strong");
  await expect(statuses).toHaveText(["1", "1", "1", "1", "1"]);
  const priorities = page.locator(".analytics-panel").filter({ hasText: "Priority distribution" }).locator(".analytics-bar-row strong");
  await expect(priorities).toHaveText(["1", "2", "1", "1"]);

  await expect(page.getByRole("row", { name: /Jordan Lee/ })).toContainText("2");
  await expect(page.getByRole("row", { name: /Riley Chen/ })).toContainText("1");
  const categories = page.locator(".analytics-panel").filter({ hasText: "Parent categories" }).locator(".analytics-bar-row");
  await expect(categories).toHaveCount(5);
  await expect(categories.locator("strong")).toHaveText(["2", "1", "1", "1", "0"]);
  await page.getByRole("combobox", { name: "Historical analytics period" }).selectOption("all");
  await expect(stat("Requests received")).toHaveText("5");
  await expect(stat("Requests completed")).toHaveText("1");
  await expect(stat("Average resolution")).toHaveText("0.5 hours");

  await page.getByRole("button", { name: /^Requests/ }).click();
  await page.getByRole("button", { name: "View Laptop battery no longer holds charge" }).click();
  await page.getByRole("complementary", { name: /Details for Laptop battery/ })
    .getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("dialog", { name: "Archive request?" }).getByRole("button", { name: "Confirm" }).click();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await expect(stat("Total requests")).toHaveText("4");
  await page.getByRole("combobox", { name: "Historical analytics period" }).selectOption("all");
  await expect(stat("Requests received")).toHaveText("5");

  const backup = JSON.parse(await baselineBackup()) as { data: Record<string, unknown> };
  backup.data.requests = [];
  backup.data.staff = [];
  backup.data.requesters = [];
  backup.data.subcategories = [];
  const current = await workspace(request);
  const response = await request.post(`${APP_URL}/api/backup/restore`, {
    data: { expectedRevision: current.revision, backup: JSON.stringify(backup) },
  });
  expect(response.status()).toBe(200);
  await page.reload();
  await page.getByRole("button", { name: "Analytics", exact: true }).click();
  await page.getByRole("combobox", { name: "Historical analytics period" }).selectOption("all");
  await expect(stat("Total requests")).toHaveText("0");
  await expect(stat("Requests received")).toHaveText("0");
  await expect(stat("Average resolution")).toHaveText("No completed requests");
});

test("inline title, urgency, and status edits are reflected in PostgreSQL", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Edit title for Laptop battery no longer holds charge" }).click();
  const titleInput = page.getByRole("textbox", { name: "Edit title for Laptop battery no longer holds charge" });
  await titleInput.fill("Laptop battery inline-edited");
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(page.getByRole("row", { name: /Laptop battery inline-edited/ })).toBeVisible();

  const urgency = page.getByRole("spinbutton", { name: "Urgency score for Laptop battery inline-edited" });
  await urgency.fill("90.5");
  await urgency.press("Tab");
  const row = page.getByRole("row", { name: /Laptop battery inline-edited/ });
  await expect(row.getByText("Critical")).toBeVisible();
  await expect.poll(async () => (await workspace(request)).data.requests.find((item) => item.id === "request-1001")?.urgencyScore)
    .toBe(90.5);

  await page.getByRole("combobox", { name: "Change status for Install approved design software" }).selectOption("In Progress");
  await expect.poll(async () => (await workspace(request)).data.requests.find((item) => item.id === "request-1002")?.status)
    .toBe("In Progress");
});

test("backup download is real, valid, previewable, cancellable, and restorable", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Settings & Backup", exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export backup" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^service-desk-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const downloaded = JSON.parse(await readFile(downloadPath!, "utf8")) as {
    format: string;
    version: number;
    data: { requests: unknown[] };
  };
  expect(downloaded.format).toBe("service-desk-backup");
  expect(downloaded.version).toBe(1);
  expect(downloaded.data.requests).toHaveLength(5);

  const original = await baselineBackup();
  await page.getByLabel("Choose backup JSON file").setInputFiles({
    name: "valid-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(original),
  });
  await expect(page.getByText("VALIDATED BACKUP PREVIEW")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).last().click();
  await expect(page.getByText("VALIDATED BACKUP PREVIEW")).toHaveCount(0);

  await page.getByLabel("Choose backup JSON file").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{not json"),
  });
  await expect(page.locator(".backup-error")).toContainText("not valid JSON");
  expect((await workspace(request)).data.requests).toHaveLength(5);

  const current = await workspace(request);
  const mutation = await request.post(`${APP_URL}/api/operations`, {
    data: {
      expectedRevision: current.revision,
      command: {
        type: "createRequest",
        input: {
          title: "E2E temporary before restore",
          description: "This row should be replaced by the validated backup.",
          requesterId: "requester-201",
          categoryId: "category-hardware",
        },
      },
    },
  });
  expect(mutation.status()).toBe(200);
  const beforeInvalidRestore = await workspace(request);
  const invalidRelationship = JSON.parse(original) as { data: { requests: Array<Record<string, unknown>> } };
  invalidRelationship.data.requests[0].requesterId = "missing-requester";
  const invalidResponse = await request.post(`${APP_URL}/api/backup/restore`, {
    data: {
      expectedRevision: beforeInvalidRestore.revision,
      backup: JSON.stringify(invalidRelationship),
    },
  });
  expect.soft(invalidResponse.status(), "invalid relationships should be rejected as a client error").toBe(400);
  const afterInvalidRestore = await workspace(request);
  expect(afterInvalidRestore.revision).toBe(beforeInvalidRestore.revision);
  expect(afterInvalidRestore.data.requests).toHaveLength(6);

  await page.reload();
  await page.getByRole("button", { name: "Settings & Backup", exact: true }).click();
  await page.getByLabel("Choose backup JSON file").setInputFiles({
    name: "valid-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(original),
  });
  await page.getByRole("button", { name: "Confirm restore" }).click();
  await expect(page.locator(".backup-success")).toContainText("Backup restored");
  expect((await workspace(request)).data.requests).toHaveLength(5);
});

test("two browser contexts detect stale revisions and require explicit reload before retry", async ({ browser, page, request }) => {
  test.setTimeout(30_000);
  await openWorkspace(page);
  const otherContext = await browser.newContext({ baseURL: APP_URL });
  const otherPage = await otherContext.newPage();
  await openWorkspace(otherPage);

  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("textbox", { name: /Title/ }).fill("E2E first concurrent request");
  await page.getByRole("textbox", { name: /Description/ }).fill("The first browser owns the current revision.");
  await page.getByRole("combobox", { name: /Requester/ }).selectOption("requester-201");
  await page.getByRole("button", { name: "Create request" }).click();

  await otherPage.getByRole("button", { name: "New request" }).click();
  await otherPage.getByRole("textbox", { name: /Title/ }).fill("E2E second concurrent request");
  await otherPage.getByRole("textbox", { name: /Description/ }).fill("This submission starts from a stale revision.");
  await otherPage.getByRole("combobox", { name: /Requester/ }).selectOption("requester-201");
  await otherPage.getByRole("button", { name: "Create request" }).click();
  const conflict = otherPage.locator(".alert.alert-error")
    .filter({ has: otherPage.getByRole("button", { name: "Reload workspace" }) });
  await expect(conflict).toContainText("revision is stale");
  await expect(otherPage.getByRole("dialog", { name: "Create a request" })).toBeVisible();
  await expect(otherPage.getByRole("textbox", { name: /Title/ })).toHaveValue("E2E second concurrent request");
  await otherPage.getByRole("button", { name: "Reload workspace" }).click({ timeout: 4_000 });
  await expect(conflict).toHaveCount(0);
  await expect(otherPage.getByRole("dialog", { name: "Create a request" })).toBeVisible();
  await expect(otherPage.getByRole("textbox", { name: /Title/ })).toHaveValue("E2E second concurrent request");
  await otherPage.getByRole("button", { name: "Create request" }).click();
  await expect(otherPage.getByRole("dialog")).toHaveCount(0);
  const titles = (await workspace(request)).data.requests.map((item) => item.title);
  expect(titles).toContain("E2E first concurrent request");
  expect(titles).toContain("E2E second concurrent request");
  await otherContext.close();
});

test("PostgreSQL records survive browser reload and a fresh application-server process", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("textbox", { name: /Title/ }).fill("E2E survives process restart");
  await page.getByRole("textbox", { name: /Description/ }).fill("Persisted in the isolated PostgreSQL schema.");
  await page.getByRole("combobox", { name: /Requester/ }).selectOption("requester-201");
  await page.getByRole("button", { name: "Create request" }).click();
  expect(await page.evaluate(() => localStorage.getItem("service-desk.app-data"))).toBeNull();
  await page.reload();
  await expect(page.getByRole("row", { name: /E2E survives process restart/ })).toBeVisible();

  const before = await workspace(request);
  const server = await startNextServer(4175, await isolatedSchemaName(), ".next-e2e-restart");
  try {
    const response = await fetch("http://127.0.0.1:4175/api/workspace");
    expect(response.ok).toBe(true);
    const restarted = await response.json() as WorkspaceSnapshot;
    expect(restarted.data.requests.find((item) => item.title === "E2E survives process restart")).toBeTruthy();
    expect(restarted.revision).toBe(before.revision);
  } finally {
    await server.stop();
  }
});

test("stale revision is rejected atomically and invalid status transition does not mutate data", async ({ request }) => {
  const before = await workspace(request);
  const requestId = "request-1001";
  const [first, second] = await Promise.all([
    request.post(`${APP_URL}/api/operations`, {
      data: {
        expectedRevision: before.revision,
        command: { type: "addProgressNote", requestId, note: "Concurrent note one." },
      },
    }),
    request.post(`${APP_URL}/api/operations`, {
      data: {
        expectedRevision: before.revision,
        command: { type: "addProgressNote", requestId, note: "Concurrent note two." },
      },
    }),
  ]);
  expect([first.status(), second.status()].sort()).toEqual([200, 409]);

  const current = await workspace(request);
  const invalid = await request.post(`${APP_URL}/api/operations`, {
    data: {
      expectedRevision: current.revision,
      command: { type: "transitionRequest", requestId, status: "Completed" },
    },
  });
  expect(invalid.status()).toBe(400);
  expect((await workspace(request)).revision).toBe(current.revision);
  const selected = (await workspace(request)).data.requests.find((item) => item.id === requestId);
  expect(selected?.status).toBe("New");
  expect(selected?.activities.filter((activity) => activity.type === "progress_note")).toHaveLength(1);
});

test("database/API failure remains explicit and does not fall back to browser storage", async ({ browser }) => {
  const schema = `workflow_e2e_missing_${Date.now().toString(16).padStart(12, "0").slice(-12)}`;
  const server = await startNextServer(4176, schema, ".next-e2e-failure", {
    readinessPath: "/",
  });
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:4176" });
  const page = await context.newPage();
  const apiCalls: string[] = [];
  page.on("request", (requestEvent) => {
    if (requestEvent.url().includes("/api/")) apiCalls.push(requestEvent.url());
  });
  try {
    await page.goto("/");
    await expect(page.getByText("Workspace could not be opened", { exact: true })).toBeVisible();
    await expect(page.getByText("The database workspace could not be loaded.", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("service-desk.app-data"))).toBeNull();
    expect(apiCalls.some((url) => url.endsWith("/api/workspace"))).toBe(true);
  } finally {
    await context.close();
    await server.stop();
  }
});

test("light, dark, and system appearance persist across reloads", async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "Dark appearance" }).click();
  await expect.poll(() => page.locator("html").getAttribute("class")).toContain("dark");
  await page.reload();
  await expect.poll(() => page.locator("html").getAttribute("class")).toContain("dark");

  await page.getByRole("button", { name: "Light appearance" }).click();
  await expect.poll(() => page.locator("html").getAttribute("class")).not.toContain("dark");
  await page.getByRole("button", { name: "System appearance" }).click();
  await expect(page.getByRole("button", { name: "System appearance" })).toHaveAttribute("aria-pressed", "true");
});

test("unassigned transition returns Assigned to New and invalid urgency is rejected", async ({ page, request }) => {
  await openWorkspace(page);
  await page.getByRole("button", { name: "View Install approved design software" }).click();
  await page.getByRole("button", { name: "Unassign Jordan Lee" }).click();
  await expect(
    page.getByRole("complementary", { name: /Details for Install approved design software/ })
      .getByRole("combobox").first(),
  ).toHaveValue("New");
  const current = await workspace(request);
  const reset = current.data.requests.find((item) => item.id === "request-1002");
  expect(reset?.assigneeIds).toEqual([]);
  expect(reset?.activities.some((activity) => activity.type === "status_changed" && activity.message.includes("Assigned to New"))).toBe(true);

  const invalid = await request.post(`${APP_URL}/api/operations`, {
    data: {
      expectedRevision: current.revision,
      command: {
        type: "createRequest",
        input: {
          title: "Invalid urgency",
          description: "Score is outside allowed range.",
          requesterId: "requester-201",
          categoryId: "category-hardware",
          urgencyScore: 100.1,
        },
      },
    },
  });
  expect(invalid.status()).toBe(400);
  expect((await workspace(request)).data.requests.some((item) => item.title === "Invalid urgency")).toBe(false);
});
