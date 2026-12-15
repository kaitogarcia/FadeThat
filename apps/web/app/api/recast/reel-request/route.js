import { json, requireUser } from "@/lib/recast-auth";
import { readJob, readJson, REEL_PATH, writeJson } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const denied = requireUser(request);
  if (denied) return denied;
  const r = await readJson(REEL_PATH);
  return json(r ? r.data : null);
}

export async function POST(request) {
  const denied = requireUser(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || !body.jobId || !body.clipUrl) return json({ error: "jobId and clipUrl required" }, 400);
  const job = await readJob(String(body.jobId));
  if (!job) return json({ error: "job not found" }, 404);
  const clipUrl = String(body.clipUrl);
  if (!clipUrl.startsWith("/api/recast/media/")) return json({ error: "clipUrl must be a Recast media url" }, 400);
  const doc = {
    jobId: job.row.id,
    takeKey: String(body.takeKey || "outA").slice(0, 40),
    clipUrl,
    clipAssetId: clipUrl.split("/").pop(),
    status: "requested",
    requestedAt: new Date().toISOString(),
  };
  await writeJson(REEL_PATH, doc);
  return json(doc, 201);
}
