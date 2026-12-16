import { guarded, json, requireUser } from "@/lib/recast-auth";
import { deleteJob, JOB_ID } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export const DELETE = guarded(async (request, { params }) => {
  const denied = requireUser(request);
  if (denied) return denied;
  const { id } = await params;
  if (!JOB_ID.test(id)) return json({ error: "not found" }, 404);
  const res = await deleteJob(id);
  const body = await res.json().catch(() => ({}));
  return json(body, res.status);
});
