import { empty, json, requireWorker } from "@/lib/recast-auth";
import { claimNext } from "@/lib/recast-store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request) {
  const denied = requireWorker(request);
  if (denied) return denied;
  const row = await claimNext();
  return row ? json(row) : empty(204);
}
