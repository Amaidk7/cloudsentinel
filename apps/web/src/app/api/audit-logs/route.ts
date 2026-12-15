import { route } from "@/lib/api";
import { listAuditLogs } from "@/lib/services/audit";

export const GET = route(async ({ req, ctx }) =>
  Response.json(await listAuditLogs(ctx, Object.fromEntries(new URL(req.url).searchParams))),
);
