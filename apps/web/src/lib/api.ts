import { requireContext, type AuthContext } from "@/lib/auth/context";
import { assertSameOrigin, errorResponse } from "@/lib/http";

interface HandlerArgs {
  req: Request;
  ctx: AuthContext;
  params: Record<string, string>;
  requestId: string;
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Wraps a route handler: requestId, same-origin check, authentication, uniform errors. */
export function route(handler: (args: HandlerArgs) => Promise<Response>) {
  return async (req: Request, routeCtx: { params: Promise<Record<string, string>> }) => {
    const requestId = crypto.randomUUID();
    try {
      if (MUTATING.has(req.method)) assertSameOrigin(req);
      const ctx = await requireContext();
      const params = await routeCtx.params;
      return await handler({ req, ctx, params, requestId });
    } catch (err) {
      return errorResponse(err, requestId);
    }
  };
}
