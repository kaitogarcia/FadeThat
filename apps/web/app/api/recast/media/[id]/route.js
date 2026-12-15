import { json, requireUser } from "@/lib/recast-auth";
import { mediaResponse } from "@/lib/recast-store";

export const dynamic = "force-dynamic";

export async function GET(request, { params }) {
  const denied = requireUser(request);
  if (denied) return denied;
  const { id } = await params;
  // ?dl=<filename> serves it as an attachment (plain link download, works on iOS Safari)
  const dl = new URL(request.url).searchParams.get("dl");
  const name = dl ? dl.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 80) : "";
  const extra = name ? { "Content-Disposition": `attachment; filename="${name}"` } : {};
  return (await mediaResponse(id, request, extra)) || json({ error: "not found" }, 404);
}
