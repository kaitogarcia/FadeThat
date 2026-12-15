import { json, requireWorker } from "@/lib/recast-auth";
import { mediaResponse } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const { id } = await params;
  return (await mediaResponse(id, request)) || json({ error: "not found" }, 404);
}
