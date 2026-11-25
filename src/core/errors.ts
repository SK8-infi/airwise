/** The one error type whose message is safe to show to API clients. */

import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** An HTTP status that can carry a JSON error body. */
export type StatusCode = ContentfulStatusCode;

/** Extra detail for an error response. */
export interface AppErrorDetails {
  /** The underlying failure, kept for server logs only. */
  cause?: unknown;
  /** Per-field validation messages, shown next to the matching form fields. */
  fields?: Record<string, string>;
  /** Headers added to the error response, such as Retry-After. */
  headers?: Record<string, string>;
}

/** An error whose message is safe to show to API clients. */
export class AppError extends Error {
  readonly status: StatusCode;
  readonly fields: Record<string, string> | undefined;
  readonly headers: Record<string, string> | undefined;

  /**
   * @param status HTTP status code
   * @param message user-facing explanation
   */
  constructor(
    status: StatusCode,
    message: string,
    { cause, fields, headers }: AppErrorDetails = {},
  ) {
    super(message, { cause });
    this.name = 'AppError';
    this.status = status;
    this.fields = fields;
    this.headers = headers;
  }
}
