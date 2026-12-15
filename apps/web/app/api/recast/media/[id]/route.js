import { json, requireUser } from "@/lib/recast-auth";
import { mediaResponse } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const denied = requireUser(request);
  if (denied) return denied;
  const { id } = await params;
  return (await mediaResponse(id, request)) || json({ error: "not found" }, 404);
}
