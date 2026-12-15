import { route } from "@/lib/api";
import { getAnalytics } from "@/lib/services/analytics";

export const GET = route(async ({ ctx }) => Response.json(await getAnalytics(ctx)));
