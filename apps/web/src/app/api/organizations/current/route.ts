import { route } from "@/lib/api";
import { getCurrentOrganization } from "@/lib/services/organizations";

export const GET = route(async ({ ctx }) => Response.json(await getCurrentOrganization(ctx)));
