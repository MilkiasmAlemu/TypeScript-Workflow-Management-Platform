import { failDomain } from "@/lib/validation";

export interface RevisionInput {
  expectedRevision: number;
}

export function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    failDomain(`${label} must be a JSON object.`);
  }
  return value as Record<string, unknown>;
}

export function parseExpectedRevision(value: unknown): RevisionInput {
  const input = asRecord(value, "Request body");
  if (
    typeof input.expectedRevision !== "number" ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0
  ) {
    failDomain("expectedRevision must be a non-negative safe integer.");
  }
  return { expectedRevision: input.expectedRevision };
}

export async function parseJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    failDomain("Request body must contain valid JSON.");
  }
}
