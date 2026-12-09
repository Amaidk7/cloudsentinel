import { route } from "@/lib/api";
import { getScan } from "@/lib/services/scans";

export const GET = route(async ({ ctx, params }) => Response.json(await getScan(ctx, params.id)));
