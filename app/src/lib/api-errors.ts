import { DomainError } from "@/lib/validation";
import { RevisionConflictError } from "@/lib/workspace-service";

export function apiErrorResponse(error: unknown): Response {
  if (error instanceof RevisionConflictError) {
    return Response.json({ error: error.message }, { status: 409 });
  }
  if (error instanceof DomainError) {
    const notFound = /was not found|not found/i.test(error.message);
    return Response.json({ error: error.message }, { status: notFound ? 404 : 400 });
  }
  if (isPgError(error, "23505")) {
    return Response.json({ error: "A record with the same unique value already exists." }, { status: 409 });
  }
  if (isPgError(error, "23503") || isPgError(error, "23514")) {
    return Response.json({ error: "The operation violates a database relationship or constraint." }, { status: 400 });
  }
  if (isPgError(error, "40001") || isPgError(error, "40P01")) {
    return Response.json({ error: "The operation conflicted with another database update; reload and retry." }, { status: 409 });
  }
  return Response.json({ error: "The database operation failed." }, { status: 500 });
}

function isPgError(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
