import { route } from "@/lib/api";
import { readJson } from "@/lib/http";
import { createDemoAccount, listCloudAccounts } from "@/lib/services/accounts";
import { createAccountSchema } from "@/lib/validation/schemas";

export const GET = route(async ({ ctx }) => Response.json({ items: await listCloudAccounts(ctx) }));

export const POST = route(async ({ req, ctx }) => {
  createAccountSchema.parse(await readJson(req)); // { "kind": "DEMO" }
  return Response.json(await createDemoAccount(ctx), { status: 201 });
});
