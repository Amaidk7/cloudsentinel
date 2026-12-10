import { route } from "@/lib/api";
import { readJson } from "@/lib/http";
import { changeStatus } from "@/lib/services/remediation";

export const PATCH = route(async ({ req, ctx, params }) =>
  Response.json(await changeStatus(ctx, params.id, await readJson(req))),
);
