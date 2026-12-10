import { route } from "@/lib/api";
import { readJson } from "@/lib/http";
import { addComment } from "@/lib/services/remediation";

export const POST = route(async ({ req, ctx, params }) =>
  Response.json(await addComment(ctx, params.id, await readJson(req)), { status: 201 }),
);
