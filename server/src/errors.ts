/** An error whose message is safe to show to API clients. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly publicMessage: string,
    options?: { cause?: unknown },
  ) {
    super(publicMessage, options);
    this.name = 'HttpError';
  }
}

export class UpstreamError extends HttpError {
  constructor(detail: string, options?: { cause?: unknown }) {
    super(502, 'MLB data is temporarily unavailable. Please try again shortly.', options);
    this.name = 'UpstreamError';
    this.detail = detail;
  }
  readonly detail: string;
}
