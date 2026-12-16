import { guarded, json, requireUser } from "@/lib/recast-auth";
import { mediaResponse } from "@/lib/recast-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Streams the file from the Mac (Range for iOS video, ?dl=<filename> for an attachment).
export const GET = guarded(async (request, { params }) => {
  const denied = requireUser(request);
  if (denied) return denied;
  const { id } = await params;
  return (await mediaResponse(id, request)) || json({ error: "not found" }, 404);
});
