export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8080').replace(/\/$/, '');

/** An error that is safe to show to a cashier as-is. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message);
  }
  /** True when we never got an answer, so the request may or may not have been processed. */
  get isUncertain() { return this.status === 0 || this.status === 408 || this.status >= 500; }
}

const FALLBACK: Record<number, string> = {
  400: 'Some of the information entered is not valid. Please check it and try again.',
  404: 'We could not find what you asked for. It may have been removed.',
  409: 'This conflicts with something that already exists.',
  422: 'This change is not allowed.',
  500: 'Something went wrong on the server. Please try again.',
  502: 'The server is not reachable right now. Please try again in a moment.',
  503: 'The server is busy or unavailable. Please try again in a moment.',
  504: 'The server took too long to answer. Please try again.',
};

interface Options { body?: unknown; idempotencyKey?: string; timeoutMs?: number }

export async function request<T>(method: string, path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
    });
  } catch (e) {
    if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError'))
      throw new ApiError('The server took too long to answer. Please try again.', 408);
    throw new ApiError(
      'Cannot reach the server. Check your internet connection or ask the administrator to make sure the system is running.', 0);
  }

  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON (e.g. a proxy error page) */ }

  if (!response.ok) {
    const problem = (data ?? {}) as { detail?: string; field?: string };
    const message = typeof problem.detail === 'string' && problem.detail
      ? problem.detail
      : FALLBACK[response.status] ?? `Unexpected response from the server (${response.status}).`;
    throw new ApiError(message, response.status, problem.field);
  }
  return data as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Something unexpected went wrong. Please reload the page and try again.';
}
