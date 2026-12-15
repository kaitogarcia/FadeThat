import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { FRONT_AUTH_COOKIE, frontAuthToken } from "@/lib/front-auth";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function empty(status = 204) {
  return new NextResponse(null, { status, headers: NO_STORE });
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// People: the same front-page password cookie the rest of the site uses.
// (proxy.js lets /api/* through, so every UI route must call this itself.)
export function requireUser(request) {
  const cookie = request.cookies.get(FRONT_AUTH_COOKIE)?.value || "";
  if (cookie && safeEqual(cookie, frontAuthToken())) return null;
  return json({ error: "unauthorized" }, 401);
}

// The worker on the owner's Mac: Authorization: Bearer $RECAST_WORKER_TOKEN. Fails closed if unset.
export function requireWorker(request) {
  const expected = process.env.RECAST_WORKER_TOKEN || "";
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") || "");
  if (expected.length >= 32 && m && safeEqual(m[1].trim(), expected)) return null;
  return json({ error: "unauthorized" }, 401);
}
