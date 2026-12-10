import { route } from "@/lib/api";
import { listTasks } from "@/lib/services/remediation";

export const GET = route(async ({ req, ctx }) =>
  Response.json(await listTasks(ctx, Object.fromEntries(new URL(req.url).searchParams))),
);
