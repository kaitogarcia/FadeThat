import { json, requireUser } from "@/lib/recast-auth";
import { deleteJob, readJob } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function DELETE(request, { params }) {
  const denied = requireUser(request);
  if (denied) return denied;
  const { id } = await params;
  const cur = await readJob(id);
  if (!cur) return json({ error: "not found" }, 404);
  if (cur.row.status !== "queued" && cur.row.status !== "failed") return json({ error: "only queued or failed runs can be removed" }, 409);
  await deleteJob(id);
  return json({ ok: true });
}
