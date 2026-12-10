import { route } from "@/lib/api";
import { readJson } from "@/lib/http";
import { assignFinding } from "@/lib/services/remediation";

export const POST = route(async ({ req, ctx, params }) =>
  Response.json(await assignFinding(ctx, params.id, await readJson(req))),
);
