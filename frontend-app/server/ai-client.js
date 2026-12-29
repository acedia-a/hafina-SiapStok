/** Satu-satunya jalur dari gateway ke backend FastAPI. */
export function createAiClient({ aiBackendUrl, internalToken }) {
  async function request(path, { method = "GET", body, timeoutMs = 15_000 } = {}) {
    return fetch(`${aiBackendUrl}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(internalToken ? { "X-Internal-Token": internalToken } : {}),
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async function json(path, options) {
    const response = await request(path, options);
    if (!response.ok) throw new Error(`Backend AI menjawab HTTP ${response.status} untuk ${path}`);
    return response.json();
  }

  return { request, json };
}
