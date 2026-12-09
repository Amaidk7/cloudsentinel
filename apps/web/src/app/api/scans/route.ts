import { route } from "@/lib/api";
import { listScans } from "@/lib/services/scans";

export const GET = route(async ({ req, ctx }) =>
  Response.json(await listScans(ctx, Object.fromEntries(new URL(req.url).searchParams))),
);
