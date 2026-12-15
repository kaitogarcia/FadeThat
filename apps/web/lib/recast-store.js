// Recast Studio storage: one private Vercel Blob store.
//   recast/jobs/<id>.json     one JSON document per run (etag-guarded read-modify-write)
//   recast/reel-request.json  the single "current" reel request
//   recast/media/<assetId>    character photos, takes, fixed clip copies (private; served by the API routes)
import { randomBytes } from "node:crypto";
import { BlobPreconditionFailedError, get, list, put } from "@vercel/blob";

const JOBS = "recast/jobs/";
export const REEL_PATH = "recast/reel-request.json";
export const ASSET_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const JOB_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const mediaPath = (assetId) => `recast/media/${assetId}`;
export const mediaUrl = (assetId) => `/api/recast/media/${assetId}`;
export const newId = (prefix = "") => prefix + randomBytes(8).toString("hex");

export async function readJson(pathname) {
  const r = await get(pathname, { access: "private", useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
}

export async function writeJson(pathname, data, { ifMatch, create } = {}) {
  return put(pathname, JSON.stringify(data), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: !create,
    ...(ifMatch ? { ifMatch } : {}),
  });
}

export async function readJob(id) {
  if (!JOB_ID.test(id)) return null;
  const r = await readJson(`${JOBS}${id}.json`);
  return r && { row: r.data, etag: r.etag };
}

export async function listJobs() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: JOBS, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const rows = await Promise.all(
    blobs.map(async (b) => {
      try {
        const r = await readJson(b.pathname);
        return r && { row: r.data, etag: r.etag };
      } catch {
        return null;
      }
    })
  );
  return rows.filter(Boolean);
}

export const sortNewest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));

export async function createJob(row) {
  await writeJson(`${JOBS}${row.id}.json`, row, { create: true });
  return row;
}

// Merge `patch` into a row, retrying if the worker/UI wrote in between. `fn` may veto (return false).
export async function updateJob(id, patch, { guard } = {}) {
  for (let i = 0; i < 6; i++) {
    const cur = await readJob(id);
    if (!cur) return { missing: true };
    if (guard && !guard(cur.row)) return { vetoed: true, row: cur.row };
    const row = { ...cur.row, ...patch, id, updatedAt: new Date().toISOString() };
    for (const [k, v] of Object.entries(patch)) if (v === null) delete row[k];
    try {
      await writeJson(`${JOBS}${id}.json`, row, { ifMatch: cur.etag });
      return { row };
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e;
    }
  }
  throw new Error("too much contention");
}

// Oldest queued row -> running, atomically (etag compare-and-swap). Null when nothing is queued.
export async function claimNext() {
  for (let i = 0; i < 8; i++) {
    const queued = (await listJobs())
      .filter((x) => x.row.status === "queued")
      .sort((a, b) => String(a.row.createdAt).localeCompare(String(b.row.createdAt)));
    if (!queued.length) return null;
    const { row, etag } = queued[0];
    const next = { ...row, status: "running", updatedAt: new Date().toISOString() };
    try {
      await writeJson(`${JOBS}${row.id}.json`, next, { ifMatch: etag });
      return next;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e;
    }
  }
  return null;
}

export async function deleteJob(id) {
  const { del } = await import("@vercel/blob");
  await del(`${JOBS}${id}.json`);
}

export async function putMedia(assetId, body, contentType) {
  await put(mediaPath(assetId), body, {
    access: "private",
    contentType: contentType || "application/octet-stream",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
  return { assetId, url: mediaUrl(assetId) };
}

// Stream a stored media file with Range support (iOS Safari needs it for <video>).
export async function mediaResponse(assetId, request, extraHeaders = {}) {
  if (!ASSET_ID.test(assetId)) return null;
  const r = await get(mediaPath(assetId), { access: "private" });
  if (!r || r.statusCode !== 200) return null;
  const type = r.blob.contentType || "application/octet-stream";
  const size = r.blob.size;
  const headers = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
  if (!range || (!range[1] && !range[2])) {
    return new Response(r.stream, { headers: { ...headers, "Content-Length": String(size) } });
  }
  const buf = new Uint8Array(await new Response(r.stream).arrayBuffer());
  let start = range[1] ? +range[1] : Math.max(0, buf.length - +range[2]);
  let end = range[1] && range[2] ? Math.min(+range[2], buf.length - 1) : buf.length - 1;
  if (start >= buf.length || start > end) {
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${buf.length}` } });
  }
  const slice = buf.subarray(start, end + 1);
  const body = new ReadableStream({
    start(c) {
      c.enqueue(slice);
      c.close();
    },
  });
  return new Response(body, {
    status: 206,
    headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${buf.length}`, "Content-Length": String(slice.length) },
  });
}
