import type { Metadata } from "next";
import { connection } from "next/server";
import { WorkflowProvider } from "@/components/workflow-provider";
import { resolveStorageMode } from "@/lib/storage-mode";
import "./globals.css";

export const metadata: Metadata = {
  title: "Service Desk | CSC461",
  description: "Manage IT service requests, staff, requesters, and categories.",
};

export const instant = false;

function storageMode(): "database" | "browser" {
  return resolveStorageMode(
    process.env.APP_STORAGE_MODE,
    Boolean(process.env.PGHOST && process.env.PGDATABASE && process.env.PGUSER),
  );
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <WorkflowProvider mode={storageMode()}>{children}</WorkflowProvider>
      </body>
    </html>
  );
}
