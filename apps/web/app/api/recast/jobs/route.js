import { guarded, json, requireUser } from "@/lib/recast-auth";
import { createJob, fetchJobs, putMedia, sortNewest } from "@/lib/recast-store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ENGINES = { genjutsu_lite: ["720p", "1080p", "4k"], recast: ["480p", "720p", "1080p"], kling_mc: ["720p", "1080p"] };
const MIN_LENGTH = 4;
const MAX_LENGTH = 30; // Recast and Lite sources must be 4-30 s
const MAX_UPLOAD = 4.4 * 1024 * 1024; // Vercel functions reject request bodies over 4.5 MB
const CARRY = ["charNo", "charDesc", "characterAssetId", "characterUrl", "characterName", "hfCharacterMediaId", "hfCharacterHeadMediaId"];

export const GET = guarded(async (request) => {
  const denied = requireUser(request);
  if (denied) return denied;
  const { jobs, reelRequest } = await fetchJobs();
  return json({ jobs: jobs.sort(sortNewest).slice(0, 200), reelRequest: reelRequest || null });
});

export const POST = guarded(async (request) => {
  const denied = requireUser(request);
  if (denied) return denied;
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "expected multipart form data" }, 400);
  }
  const clips = [...new Set(form.getAll("clips[]").concat(form.getAll("clips")).flatMap((v) => String(v).split(",")).map((s) => s.trim()).filter(Boolean))];
  if (!clips.length || clips.some((c) => !/^[A-Z]$/.test(c))) return json({ error: "pick at least one clip" }, 400);
  const engine = String(form.get("engine") || "genjutsu_lite");
  if (!ENGINES[engine]) return json({ error: "unknown engine" }, 400);
  const resolution = String(form.get("resolution") || "720p");
  if (!ENGINES[engine].includes(resolution)) return json({ error: "resolution not available for this engine" }, 400);

  // Optional output length in seconds (the worker lengthens the feed before submitting). 4 s is native: stored as no length.
  let length = null;
  const lraw = form.get("length");
  if (lraw != null && String(lraw).trim() !== "") {
    const n = Number(lraw);
    if (!Number.isFinite(n) || n < MIN_LENGTH || n > MAX_LENGTH) return json({ error: `length must be a number from ${MIN_LENGTH} to ${MAX_LENGTH} seconds` }, 400);
    if (n > MIN_LENGTH) length = Math.round(n * 100) / 100;
  }
  // How a longer length is made: "smooth" (default, interpolated frames) or "frames" (no smoothing: frames held longer).
  const stretchMode = length && form.get("stretchMode") === "frames" ? "frames" : null;

  const all = (await fetchJobs()).jobs;
  let row;
  const reuse = String(form.get("reuseCharacterOf") || "");
  const photo = form.get("photo");
  if (reuse) {
    const src = all.find((j) => j.id === reuse);
    if (!src) return json({ error: "character not found" }, 404);
    // prefer a row of the same character that already has the head media id (no re-upload)
    const best = all.filter((j) => j.characterAssetId === src.characterAssetId).sort((a, b) => (b.hfCharacterHeadMediaId ? 1 : 0) - (a.hfCharacterHeadMediaId ? 1 : 0))[0] || src;
    row = {};
    for (const k of CARRY) if (best[k] != null) row[k] = best[k];
  } else if (photo && typeof photo === "object" && photo.size) {
    if (!String(photo.type).startsWith("image/")) return json({ error: "photo must be an image" }, 400);
    if (photo.size > MAX_UPLOAD) return json({ error: "photo is over 4.4 MB; shrink it first" }, 413);
    const { assetId, url } = await putMedia(photo, photo.type, String(photo.name || ""));
    row = {
      charNo: Math.max(0, ...all.map((j) => +j.charNo || 0)) + 1,
      characterAssetId: assetId,
      characterUrl: url,
      characterName: String(photo.name || "character").slice(0, 120),
    };
  } else {
    return json({ error: "send a photo or reuseCharacterOf" }, 400);
  }

  const extra = {};
  if (engine === "kling_mc") {
    extra.scene = form.get("scene") === "video" ? "video" : "image";
  } else {
    extra.prompt = String(form.get("prompt") || "").trim().slice(0, 4000);
    extra.text = form.get("text") === "keep" ? "keep" : "remove";
  }
  const mc = Number(form.get("maxCredits"));
  const job = {
    ...row,
    clips,
    engine,
    resolution,
    ...extra,
    ...(length ? { length } : {}),
    ...(stretchMode ? { stretchMode } : {}),
    ...(mc > 0 ? { maxCredits: mc } : {}),
  };
  return json(await createJob(job), 201);
});
