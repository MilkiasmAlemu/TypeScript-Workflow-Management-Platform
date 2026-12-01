import { apiErrorResponse } from "@/lib/api-errors";
import { asRecord, parseJson } from "@/lib/api-input";
import { validateOperationCommand } from "@/lib/api-operations";
import { runWorkspaceOperation } from "@/lib/workspace-service";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = asRecord(await parseJson(request), "Request body");
    const expectedRevision = body.expectedRevision;
    if (
      typeof expectedRevision !== "number" ||
      !Number.isSafeInteger(expectedRevision) ||
      expectedRevision < 0
    ) {
      return Response.json({ error: "expectedRevision must be a non-negative safe integer." }, { status: 400 });
    }
    const command = validateOperationCommand(body.command);
    return Response.json(await runWorkspaceOperation(expectedRevision, command), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
