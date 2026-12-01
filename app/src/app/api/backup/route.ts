import { exportBackup } from "@/lib/backup";
import { apiErrorResponse } from "@/lib/api-errors";
import { getWorkspace } from "@/lib/workspace-service";

export async function GET(): Promise<Response> {
  try {
    const snapshot = await getWorkspace();
    return new Response(exportBackup(snapshot.data), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="service-desk-backup.json"',
        ETag: `"${snapshot.revision}"`,
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
