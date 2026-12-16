import { guarded, json, requireUser } from "@/lib/recast-auth";
import { postReel, readReel } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export const GET = guarded(async (request) => {
  const denied = requireUser(request);
  if (denied) return denied;
  return json(await readReel());
});

export const POST = guarded(async (request) => {
  const denied = requireUser(request);
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  if (!body || !body.jobId || !body.clipUrl) return json({ error: "jobId and clipUrl required" }, 400);
  const res = await postReel({ jobId: String(body.jobId), takeKey: body.takeKey, clipUrl: String(body.clipUrl) });
  return json(await res.json().catch(() => ({})), res.status);
});
