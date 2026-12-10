import { route } from "@/lib/api";
import { markFixed } from "@/lib/services/remediation";

export const POST = route(async ({ ctx, params }) => Response.json(await markFixed(ctx, params.id)));
