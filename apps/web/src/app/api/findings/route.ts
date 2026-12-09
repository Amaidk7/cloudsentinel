import { route } from "@/lib/api";
import { listFindings } from "@/lib/services/findings";

export const GET = route(async ({ req, ctx }) =>
  Response.json(await listFindings(ctx, Object.fromEntries(new URL(req.url).searchParams))),
);
