import { json, requireUser } from "@/lib/recast-auth";
import { createJob, listJobs, mediaUrl, newId, putMedia } from "@/lib/recast-store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_UPLOAD = 4.4 * 1024 * 1024; // Vercel functions reject request bodies over 4.5 MB

// A character with no run: a job row with status "character". The worker only claims "queued",
// the page lists it under Characters and "New run" can pick it; it is hidden from Generations.
export async function POST(request) {
  const denied = requireUser(request);
  if (denied) return denied;
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "expected multipart form data" }, 400);
  }
  const photo = form.get("photo");
  if (!photo || typeof photo !== "object" || !photo.size) return json({ error: "send a photo" }, 400);
  if (!String(photo.type).startsWith("image/")) return json({ error: "photo must be an image" }, 400);
  if (photo.size > MAX_UPLOAD) return json({ error: "photo is over 4.4 MB; shrink it first" }, 413);
  const all = (await listJobs()).map((x) => x.row);
  const assetId = newId();
  await putMedia(assetId, photo, photo.type);
  const name = String(form.get("name") || "").trim().slice(0, 120);
  const now = new Date().toISOString();
  const row = {
    id: newId("c"),
    status: "character",
    createdAt: now,
    updatedAt: now,
    charNo: Math.max(0, ...all.map((j) => +j.charNo || 0)) + 1,
    characterAssetId: assetId,
    characterUrl: mediaUrl(assetId),
    characterName: name || String(photo.name || "character").slice(0, 120),
  };
  await createJob(row);
  return json(row, 201);
}
