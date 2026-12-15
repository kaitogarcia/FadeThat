import { json, requireWorker } from "@/lib/recast-auth";
import { readJob, updateJob } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

const STATUSES = ["queued", "running", "done", "failed"];
const LOCKED = new Set(["id", "createdAt", "updatedAt"]);

export async function GET(request, { params }) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const { id } = await params;
  const cur = await readJob(id);
  return cur ? json(cur.row) : json({ error: "not found" }, 404);
}

// JSON merge: send any row fields; null removes a field. id/createdAt/updatedAt are server-owned.
export async function PATCH(request, { params }) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "expected a JSON object" }, 400);
  if (body.status != null && !STATUSES.includes(body.status)) return json({ error: "bad status" }, 400);
  const patch = {};
  for (const [k, v] of Object.entries(body)) if (!LOCKED.has(k)) patch[k] = v;
  const res = await updateJob(id, patch);
  if (res.missing) return json({ error: "not found" }, 404);
  const row = res.row;
  return json(row);
}
