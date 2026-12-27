// Same-origin requests use the HttpOnly session cookie.
export const API_BASE = "/api";

export function authHeaders() {
  return {};
}

let onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(path, options, token) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      ...options,
      credentials: "same-origin",
      headers: { ...options.headers, "X-TitleLock-Request": "1" },
    });
  } catch {
    // fetch() rejects only on network-level failure, which here almost always
    // means the backend isn't running. Say so, instead of "Failed to fetch".
    throw new Error(
      "Cannot reach TitleLock. Please try again."
    );
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response (a proxy error page, an empty 500).
    if (!res.ok) throw new Error(`Request failed (HTTP ${res.status})`);
    return null;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/") && onUnauthorized) onUnauthorized();
    const err = new Error(data?.error || `Request failed (HTTP ${res.status})`);
    err.status = res.status;
    // Carry structured payload through to the UI — the overlap refusal, for
    // instance, ships the geometry so the error can be drawn, not just read.
    if (data?.geometry) err.geometry = data.geometry;
    throw err;
  }
  return data;
}

export async function apiGet(path, token) {
  return request(path, { headers: authHeaders(token) }, token);
}

export async function apiPost(path, body, token, isForm = false) {
  return request(
    path,
    {
      method: "POST",
      headers: isForm
        ? authHeaders(token)
        : { "Content-Type": "application/json", ...authHeaders(token) },
      body: isForm ? body : JSON.stringify(body),
    },
    token
  );
}

export async function login(username, role) {
  return request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, role }),
  });
}

export async function currentSession(token) {
  return apiGet("/auth/me", token);
}

export async function logout(token) {
  return apiPost("/auth/logout", {}, token);
}
