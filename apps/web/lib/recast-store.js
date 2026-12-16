// Recast Studio storage lives on the owner's Mac (~/recast-data, served by recast-studio/server). This site only holds
// the front door: every API route checks the site password cookie, then forwards to the Mac server through a tunnel.
// The Mac server needs the shared secret RECAST_ORIGIN_TOKEN (header X-Recast-Origin), so the tunnel URL alone grants nothing.
// The tunnel URL is not fixed: the Mac publishes it to an Edge Config item "recastOrigin" whenever it changes
// (env RECAST_EDGE_CONFIG = Edge Config connection string; RECAST_ORIGIN_URL overrides, for tests).
import { randomBytes } from "node:crypto";

export const ASSET_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const JOB_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const mediaUrl = (assetId) => `/api/recast/media/${assetId}`;
export const newId = (prefix = "") => prefix + randomBytes(8).toString("hex");
export const OFFLINE_MESSAGE = "Studio is offline: the Mac is asleep or off. It comes back by itself when the Mac wakes.";

export class OfflineError extends Error {
  constructor(why) {
    super(OFFLINE_MESSAGE);
    this.name = "OfflineError";
    this.why = why;
  }
}

let cached = { url: "", at: 0 };
async function originUrl(fresh = false) {
  if (process.env.RECAST_ORIGIN_URL) return process.env.RECAST_ORIGIN_URL.replace(/\/$/, "");
  if (!fresh && cached.url && Date.now() - cached.at < 5000) return cached.url;
  const cs = process.env.RECAST_EDGE_CONFIG || "";
  const m = /^(https:\/\/edge-config\.vercel\.com\/[^/?]+)\?token=(.+)$/.exec(cs);
  if (!m) throw new OfflineError("no edge config");
  try {
    const r = await fetch(`${m[1]}/item/recastOrigin`, { headers: { Authorization: `Bearer ${m[2]}` }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error("edge config " + r.status);
    const v = await r.json();
    if (typeof v !== "string" || !v.startsWith("https://")) throw new Error("no url");
    cached = { url: v.replace(/\/$/, ""), at: Date.now() };
    return cached.url;
  } catch (e) {
    if (cached.url) return cached.url;
    throw new OfflineError(String(e.message || e));
  }
}

// fetch the Mac server. Network failure, timeout or a Cloudflare "tunnel down" status -> OfflineError.
export async function origin(path, { method = "GET", headers = {}, body, timeoutMs = 20000, duplex } = {}) {
  const token = process.env.RECAST_ORIGIN_TOKEN || "";
  if (token.length < 32) throw new OfflineError("no origin token");
  for (let attempt = 0; attempt < 2; attempt++) {
    const base = await originUrl(attempt > 0);
    let res;
    try {
      res = await fetch(base + "/api/recast" + path, {
        method,
        headers: { ...headers, "x-recast-origin": token },
        body,
        ...(duplex ? { duplex } : {}),
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (attempt === 0 && !process.env.RECAST_ORIGIN_URL) continue; // stale URL? re-read it once
      throw new OfflineError(String(e.message || e));
    }
    // Cloudflare answers 530/1033 (tunnel not connected), 502/504 (origin down) itself
    if ([502, 504, 521, 522, 523, 524, 530].includes(res.status) || (res.status >= 300 && res.status < 400)) {
      if (attempt === 0 && !process.env.RECAST_ORIGIN_URL) continue;
      throw new OfflineError("status " + res.status);
    }
    return res;
  }
  throw new OfflineError("unreachable");
}

async function okJson(res) {
  if (!res.ok) throw new Error("origin " + res.status);
  return res.json();
}

export const sortNewest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));

// -> { jobs, reelRequest }
export async function fetchJobs() {
  return okJson(await origin("/jobs"));
}
export async function listJobs() {
  return (await fetchJobs()).jobs.map((row) => ({ row }));
}
export async function readJob(id) {
  if (!JOB_ID.test(id)) return null;
  const j = (await fetchJobs()).jobs.find((r) => r.id === id);
  return j ? { row: j } : null;
}
export async function readReel() {
  return okJson(await origin("/reel-request"));
}
// The server owns id/createdAt/updatedAt and sets status (queued, or character)
export async function createJob(row) {
  return okJson(await origin("/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(row) }));
}
export async function deleteJob(id) {
  return origin("/jobs/" + encodeURIComponent(id), { method: "DELETE" });
}
export async function postReel(doc) {
  return origin("/reel-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(doc) });
}
// Store an uploaded photo (File/Blob). -> {assetId, url}
export async function putMedia(file, contentType, name = "") {
  const r = await okJson(
    await origin("/media?name=" + encodeURIComponent(name), { method: "POST", headers: { "Content-Type": contentType || "application/octet-stream" }, body: file, duplex: "half", timeoutMs: 60000 })
  );
  return { assetId: r.assetId, url: mediaUrl(r.assetId) };
}

// Stream a stored file back to the browser with Range support (iOS Safari needs it for <video>) and ?dl=<name>.
export async function mediaResponse(assetId, request) {
  if (!ASSET_ID.test(assetId)) return null;
  const dl = new URL(request.url).searchParams.get("dl");
  const headers = {};
  const range = request.headers.get("range");
  if (range) headers.range = range;
  const res = await origin(`/media/${assetId}${dl ? "?dl=" + encodeURIComponent(dl) : ""}`, { headers, timeoutMs: 55000 });
  if (res.status === 404) return null;
  if (!res.ok && res.status !== 206 && res.status !== 416) throw new Error("origin " + res.status);
  const out = new Headers({ "Cache-Control": "private, max-age=3600", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" });
  for (const h of ["content-type", "content-length", "content-range", "content-disposition"]) if (res.headers.get(h)) out.set(h, res.headers.get(h));
  return new Response(res.body, { status: res.status, headers: out });
}
