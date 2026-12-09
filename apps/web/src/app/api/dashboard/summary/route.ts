import { route } from "@/lib/api";
import { getDashboardSummary } from "@/lib/services/findings";

export const GET = route(async ({ ctx }) => Response.json(await getDashboardSummary(ctx)));
