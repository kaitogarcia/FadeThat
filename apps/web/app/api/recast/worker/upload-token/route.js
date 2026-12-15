import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { json, requireWorker } from "@/lib/recast-auth";
import { mediaPath, mediaUrl, newId } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

// For files over ~4 MB (the function body limit). POST {contentType?} -> {assetId, url, pathname, token}.
// Then upload straight to Blob with the SDK:
//   put(pathname, body, { access: "private", token, contentType, allowOverwrite: true })
// The file is then served at `url` (/api/recast/media/<assetId>).
export async function POST(request) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const body = await request.json().catch(() => ({}));
  const assetId = newId();
  const pathname = mediaPath(assetId);
  const token = await generateClientTokenFromReadWriteToken({
    token: process.env.BLOB_READ_WRITE_TOKEN,
    pathname,
    maximumSizeInBytes: 200 * 1024 * 1024,
    validUntil: Date.now() + 15 * 60 * 1000,
    allowOverwrite: true,
    addRandomSuffix: false,
  });
  return json({ assetId, url: mediaUrl(assetId), pathname, token, contentType: body.contentType || null });
}
