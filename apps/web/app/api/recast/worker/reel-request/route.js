import { json, requireWorker } from "@/lib/recast-auth";
import { readJson, REEL_PATH, writeJson } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const r = await readJson(REEL_PATH);
  return r ? json(r.data) : json({ error: "none" }, 404);
}

// Merge {status:"applied"|"failed", appliedAt?, reason?} into the current doc.
export async function PATCH(request) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  const r = await readJson(REEL_PATH);
  if (!r || !body || typeof body !== "object") return json({ error: "bad request" }, 400);
  const doc = { ...r.data, ...body };
  await writeJson(REEL_PATH, doc, { ifMatch: r.etag });
  return json(doc);
}
