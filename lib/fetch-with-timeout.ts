/**
 * fetch with a time limit. Kept free of React Native imports so
 * scripts/launch-guards-check.ts can run it under Node.
 */
export class RequestTimeoutError extends Error {
  constructor() {
    super('The server is taking too long to respond. It may be waking up, so please try again in a moment.');
    this.name = 'RequestTimeoutError';
  }
}

/**
 * Throws RequestTimeoutError after `timeoutMs`. A signal the caller already
 * passed still cancels the request, and that surfaces as the usual AbortError.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const callerSignal = init?.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal?.aborted) controller.abort();
  else callerSignal?.addEventListener('abort', onCallerAbort);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) throw new RequestTimeoutError();
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }
}
