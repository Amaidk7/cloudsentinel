import { route } from "@/lib/api";
import { cancelScan } from "@/lib/services/scans";

export const POST = route(async ({ ctx, params }) => Response.json(await cancelScan(ctx, params.id), { status: 202 }));
