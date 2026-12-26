import type { ErrorCode } from "../contracts";

/** An error that maps straight to an ErrorResponse. Messages are shown to people: plain, and never contain user content. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number = statusFor(code),
    /** Seconds until trying again can work, sent as Retry-After. */
    readonly retryAfterS?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

function statusFor(code: ErrorCode): number {
  switch (code) {
    case "bad_request": return 400;
    case "unauthorised": return 401;
    case "not_found": return 404;
    case "too_long": return 413;
    case "too_large": return 413;
    case "rate_limited": return 429;
    case "budget": return 503;
    case "paused": return 503;
    case "upstream": return 502;
    case "conflict": return 409;
  }
}
