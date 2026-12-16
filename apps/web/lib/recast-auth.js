import { NextResponse } from "next/server";
import { hasFullAccess } from "@/lib/front-auth";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

export function json(data, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function empty(status = 204) {
  return new NextResponse(null, { status, headers: NO_STORE });
}

// People: the same front-page password cookie the rest of the site uses.
// (proxy.js lets /api/* through, so every UI route must call this itself.)
export function requireUser(request) {
  if (hasFullAccess(request.cookies)) return null;
  return json({ error: "unauthorized" }, 401);
}


// Wrap a route handler: the Mac being off is a plain 503 message, never a 500.
export function guarded(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e && e.name === "OfflineError") return json({ error: e.message, offline: true }, 503);
      return json({ error: "Something went wrong talking to the studio." }, 502);
    }
  };
}
