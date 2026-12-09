/**
 * Small fetch wrapper for client components. Always resolves (never throws on HTTP errors):
 *   const { ok, status, body } = await postJson("/api/register", values);
 */
export async function requestJson(url, { method = "GET", body, headers, signal } = {}) {
  try {
    const res = await fetch(url, {
      method,
      signal,
      headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok && json.success !== false, status: res.status, body: json, retryAfter: Number(res.headers.get("Retry-After")) || null };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { ok: false, status: 0, body: { success: false, message: "Network error. Check your connection and try again." } };
  }
}

export const getJson = (url, options) => requestJson(url, { ...options, method: "GET" });
export const postJson = (url, body, options) => requestJson(url, { ...options, method: "POST", body });
export const putJson = (url, body, options) => requestJson(url, { ...options, method: "PUT", body });
export const patchJson = (url, body, options) => requestJson(url, { ...options, method: "PATCH", body });
