import { route } from "@/lib/api";
import { getFinding } from "@/lib/services/findings";

export const GET = route(async ({ ctx, params }) => Response.json(await getFinding(ctx, params.id)));
