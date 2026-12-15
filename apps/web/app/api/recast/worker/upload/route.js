import { json, requireWorker } from "@/lib/recast-auth";
import { newId, putMedia } from "@/lib/recast-store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// multipart: field `file`, optional `name`. Body limit is 4.5 MB (Vercel): larger files use /worker/upload-token.
export async function POST(request) {
  const denied = requireWorker(request);
  if (denied) return denied;
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "expected multipart form data" }, 400);
  }
  const file = form.get("file");
  if (!file || typeof file !== "object" || !file.size) return json({ error: "field `file` required" }, 400);
  const assetId = newId();
  return json(await putMedia(assetId, file, (file.type && file.type !== "application/octet-stream" ? file.type : guessType(String(form.get("name") || file.name || "")))));
}

function guessType(name) {
  const e = name.toLowerCase().split(".").pop();
  return { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }[e] || "application/octet-stream";
}
