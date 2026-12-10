import { route } from "@/lib/api";
import { simulateFix } from "@/lib/services/remediation";

export const POST = route(async ({ ctx, params }) => Response.json(await simulateFix(ctx, params.id)));
