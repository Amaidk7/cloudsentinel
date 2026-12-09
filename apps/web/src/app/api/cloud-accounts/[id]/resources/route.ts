import { route } from "@/lib/api";
import { listResources } from "@/lib/services/resources";

export const GET = route(async ({ req, ctx, params }) => {
  const query = Object.fromEntries(new URL(req.url).searchParams);
  return Response.json(await listResources(ctx, params.id, query));
});
