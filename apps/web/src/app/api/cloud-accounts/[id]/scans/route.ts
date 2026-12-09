import { route } from "@/lib/api";
import { readJson } from "@/lib/http";
import { startScan } from "@/lib/services/scans";

// 202 Accepted: the scan is queued, not finished.
export const POST = route(async ({ req, ctx, params }) => {
  const result = await startScan(ctx, params.id, await readJson(req));
  return Response.json(result, { status: 202 });
});
