import { apiErrorResponse } from "@/lib/api-errors";
import { asRecord, parseJson } from "@/lib/api-input";
import { restoreWorkspaceBackup } from "@/lib/workspace-service";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = asRecord(await parseJson(request), "Request body");
    if (
      typeof body.expectedRevision !== "number" ||
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 0
    ) {
      return Response.json({ error: "expectedRevision must be a non-negative safe integer." }, { status: 400 });
    }
    if (typeof body.backup !== "string") {
      return Response.json({ error: "backup must be the versioned backup JSON string." }, { status: 400 });
    }
    const result = await restoreWorkspaceBackup(body.expectedRevision, body.backup);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
