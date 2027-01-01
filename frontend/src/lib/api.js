export const API_BASE = "/api";

const entryPoints = new Set([
  "/health", "/ready", "/auth/signup", "/auth/login",
  "/auth/citizen/otp/request", "/auth/citizen/otp/verify",
  "/auth/registrar/otp/request", "/auth/registrar/otp/verify",
]);

let session = null;
let pendingRefresh = null;
let onUnauthorized = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export function setSession(tokens) {
  session = tokens ? {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
    lastActivity: Date.now(),
  } : null;
}

export function recordActivity() {
  if (session) session.lastActivity = Date.now();
}

async function send(path, options, token) {
  let res;
  try {
    res = await fetch(API_BASE + path, {
      ...options,
      credentials: "omit",
      headers: {
        ...options.headers,
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "X-TitleLock-Request": "1",
      },
    });
  } catch {
    throw new Error("Cannot reach TitleLock. Please try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(data?.error || `Request failed (HTTP ${res.status})`);
    error.status = res.status;
    if (res.status === 429) error.retryAfter = Number(res.headers.get("Retry-After"));
    if (data?.geometry) error.geometry = data.geometry;
    throw error;
  }
  return data;
}

function clearExpired(current) {
  if (session !== current) return;
  setSession(null);
  onUnauthorized?.();
}

export async function refreshIfActive() {
  const current = session;
  if (!current) return;
  const now = Date.now();
  if (now - current.lastActivity >= 30 * 60_000) {
    clearExpired(current);
    return;
  }
  if (current.expiresAt - now > 60_000 || now - current.lastActivity > 5 * 60_000 ||
      (typeof document !== "undefined" && document.visibilityState === "hidden")) return;

  if (pendingRefresh?.session === current) return pendingRefresh.result;
  const refresh = send("/auth/refresh", { method: "POST" }, current.refreshToken)
    .then(tokens => {
      if (session !== current) return;
      current.accessToken = tokens.access_token;
      current.refreshToken = tokens.refresh_token;
      current.expiresAt = Date.now() + tokens.expires_in * 1000;
    })
    .catch(error => {
      if (error.status === 401) clearExpired(current);
      else if (Date.now() >= current.expiresAt) throw error;
    })
    .finally(() => {
      if (pendingRefresh?.result === refresh) pendingRefresh = null;
    });
  pendingRefresh = { session: current, result: refresh };
  return refresh;
}

async function request(path, options) {
  if (entryPoints.has(path)) return send(path, options);
  await refreshIfActive();
  const current = session;
  const token = current?.accessToken;
  try {
    return await send(path, options, token);
  } catch (error) {
    if (error.status !== 401 || !current || session !== current) throw error;
    // A request started before refresh may reach FastAPI after its token was rotated.
    if (pendingRefresh?.session === current) await pendingRefresh.result;
    if (session === current && current.accessToken !== token) {
      return send(path, options, current.accessToken);
    }
    // Keep the refresh token if an inactive tab made a background request.
    if (Date.now() < current.expiresAt) clearExpired(current);
    throw error;
  }
}

export function apiGet(path) {
  return request(path, {});
}

export function apiPost(path, body, _token, isForm = false) {
  return request(path, {
    method: "POST",
    headers: isForm ? {} : { "Content-Type": "application/json" },
    body: isForm ? body : JSON.stringify(body),
  });
}

export function login(username, role) {
  return apiPost("/auth/login", { username, role });
}

export function currentSession() {
  return apiGet("/auth/me");
}

export async function logout() {
  if (!session) return;
  recordActivity();
  await apiPost("/auth/logout", {});
  setSession(null);
}
