export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const unauthorized = () => new AppError(401, "UNAUTHENTICATED", "Sign in required.");
export const forbidden = (m = "You do not have permission to do that.") => new AppError(403, "FORBIDDEN", m);
// 404 is also used for "exists but belongs to another organization": we never confirm existence.
export const notFound = (m = "Not found.") => new AppError(404, "NOT_FOUND", m);
export const conflict = (m: string) => new AppError(409, "CONFLICT", m);
export const invalid = (m = "Invalid input.") => new AppError(422, "INVALID_INPUT", m);
export const tooMany = (m = "Too many requests. Try again shortly.") => new AppError(429, "RATE_LIMITED", m);
