import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { BROWSER_URL } from "./support";

let server: ChildProcess | undefined;

async function startBrowserMode(): Promise<void> {
  const executable = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  server = spawn(
    process.execPath,
    ["--no-deprecation", executable, "dev", "--hostname", "127.0.0.1", "--port", "4174"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        APP_STORAGE_MODE: "browser",
        PGHOST: "",
        PGPORT: "",
        PGDATABASE: "",
        PGUSER: "",
        PGPASSWORD: "",
        PGSCHEMA: "",
        NEXT_DIST_DIR: ".next-e2e-browser",
      },
      stdio: "ignore",
    },
  );
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error("Browser-only test server exited before readiness.");
    try {
      const response = await fetch(BROWSER_URL, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error("Browser-only test server did not become ready.");
}

async function stopBrowserMode(): Promise<void> {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  server.kill("SIGTERM");
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      server?.kill("SIGKILL");
      resolve();
    }, 8_000);
    server?.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test.beforeAll(async () => startBrowserMode());
test.afterAll(async () => stopBrowserMode());

test("browser-only mode persists records locally, stays isolated by context, and makes no workflow API calls", async ({ browser }) => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    if (sessionStorage.getItem("__e2e_storage_cleared")) return;
    localStorage.clear();
    sessionStorage.setItem("__e2e_storage_cleared", "true");
  });
  const page = await context.newPage();
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) apiCalls.push(request.url());
  });
  await page.goto(BROWSER_URL);
  await expect(page.getByRole("status")).toContainText("Browser storage");
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("textbox", { name: /Title/ }).fill("Browser-only persistent request");
  await page.getByRole("textbox", { name: /Description/ }).fill("This record belongs only to this browser context.");
  await page.getByRole("combobox", { name: /Requester/ }).selectOption("requester-201");
  await page.getByRole("button", { name: "Create request" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const raw = localStorage.getItem("service-desk.app-data");
    return raw ? JSON.parse(raw).data.requests.some(
      (request: { title: string }) => request.title === "Browser-only persistent request",
    ) : false;
  })).toBe(true);
  await expect(page.getByRole("row", { name: /Browser-only persistent request/ })).toBeVisible();
  expect(apiCalls).toEqual([]);

  await page.reload();
  await expect(page.getByRole("row", { name: /Browser-only persistent request/ })).toBeVisible();

  const isolatedContext = await browser.newContext();
  const isolatedPage = await isolatedContext.newPage();
  await isolatedPage.goto(BROWSER_URL);
  await expect(isolatedPage.getByRole("status")).toContainText("Browser storage");
  await expect(isolatedPage.getByRole("row", { name: /Browser-only persistent request/ })).toHaveCount(0);

  await isolatedContext.close();
  await context.close();
});
