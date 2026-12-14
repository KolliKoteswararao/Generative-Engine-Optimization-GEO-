import "server-only";

export class ProviderError extends Error {
  constructor(
    readonly engine: string,
    readonly status: number | null,
    message: string,
    /** Worth one more try (rate limit, timeout, 5xx). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** POST JSON with a timeout. Never includes request or response bodies in errors (they can hold prompts or keys). */
export async function postJson(engine: string, url: string, init: { headers: Record<string, string>; body: unknown; timeoutMs?: number; signal?: AbortSignal }): Promise<unknown> {
  const timeout = AbortSignal.timeout(init.timeoutMs ?? 90_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...init.headers },
      body: JSON.stringify(init.body),
      signal,
    });
  } catch {
    throw new ProviderError(engine, null, timeout.aborted ? `${engine} timed out` : `${engine} request failed`, !init.signal?.aborted);
  }
  if (!res.ok) {
    throw new ProviderError(engine, res.status, `${engine} returned HTTP ${res.status}`, res.status === 429 || res.status >= 500);
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError(engine, res.status, `${engine} returned a body that isn't JSON`, true);
  }
}

/** One retry with a short backoff for transient failures. */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      last = err;
      if (!(err instanceof ProviderError) || !err.retryable || i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw last;
}
