import type { Metadata } from "next";
import { WorkflowProvider } from "@/components/workflow-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Service Desk | CSC461",
  description: "Manage IT service requests, staff, requesters, and categories.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <WorkflowProvider>{children}</WorkflowProvider>
      </body>
    </html>
  );
}
