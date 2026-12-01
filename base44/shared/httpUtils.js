// Shared HTTP helper utilities for backend functions.
// Keeps response headers and error logging consistent across handlers.

export function statusOf(error) {
  return error?.status ?? error?.response?.status;
}

export function json(body, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return Response.json(body, { ...init, headers });
}

// Enforce actual bytes as well as Content-Length, including streamed requests.
export async function readBoundedJson(req, maxBytes) {
  const reader = req.body?.getReader();
  if (!reader) return { status: 400, message: "A JSON request body is required" };
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > maxBytes) {
        void reader.cancel().catch(() => {});
        return { status: 413, message: "Request is too large" };
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    return { value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))) };
  } catch {
    return { status: 400, message: "A JSON request body is required" };
  } finally {
    reader.releaseLock();
  }
}

export function safeErrorDetails(error) {
  return {
    status: statusOf(error) ?? null,
    name: typeof error?.name === "string" ? error.name.slice(0, 80) : "Error"
  };
}