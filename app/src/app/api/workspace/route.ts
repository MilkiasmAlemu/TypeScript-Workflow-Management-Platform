import { apiErrorResponse } from "@/lib/api-errors";
import { getWorkspace } from "@/lib/workspace-service";

export async function GET(): Promise<Response> {
  try {
    const snapshot = await getWorkspace();
    return Response.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
