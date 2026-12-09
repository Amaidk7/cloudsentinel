import { ZodError } from "zod";
import { AppError, forbidden, invalid } from "./errors";

const MAX_BODY_BYTES = 10_000;

/** Reject cross-site browser requests (CSRF defence in depth on top of SameSite cookies). */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients send no Origin header
  const host = req.headers.get("host");
  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    /* invalid origin -> blocked below */
  }
  if (!host || originHost !== host) throw forbidden("Cross-origin request blocked.");
}

/** Read a small JSON body safely. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) throw new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text);
  } catch {
    throw invalid("Body must be valid JSON.");
  }
}

/** Consistent error shape: { error: { code, message, requestId } } */
export function errorResponse(err: unknown, requestId: string): Response {
  if (err instanceof AppError) {
    return Response.json({ error: { code: err.code, message: err.message, requestId } }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const fields = [...new Set(err.issues.map((i) => i.path.join(".") || "body"))].join(", ");
    return Response.json(
      { error: { code: "INVALID_INPUT", message: `Invalid input: ${fields}`, requestId } },
      { status: 422 },
    );
  }
  // Log only the error name + request id. Never log the message/stack blindly (could hold secrets).
  console.error(`[${requestId}] unhandled error: ${err instanceof Error ? err.name : "unknown"}`);
  return Response.json(
    { error: { code: "INTERNAL", message: "Something went wrong.", requestId } },
    { status: 500 },
  );
}
