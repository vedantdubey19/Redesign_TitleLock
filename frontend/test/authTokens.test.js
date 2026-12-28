import test from "node:test";
import assert from "node:assert/strict";
import { apiGet, apiPost, recordActivity, refreshIfActive, setSession } from "../src/lib/api.js";

test("keeps tokens out of bootstrap requests and shares a background refresh", async (t) => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, token: options.headers.Authorization, credentials: options.credentials });
    if (path.endsWith("/refresh")) {
      return Response.json({ access_token: "access-two", refresh_token: "refresh-two", expires_in: 600 });
    }
    return Response.json({ ok: true });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    Date.now = realNow;
    setSession(null);
  });

  setSession({ access_token: "access-one", refresh_token: "refresh-one", expires_in: 600 });
  await apiPost("/auth/signup", {});
  now += 550_000;
  await refreshIfActive();
  assert.equal(calls.length, 1);
  recordActivity();
  await Promise.all([refreshIfActive(), apiGet("/auth/me"), apiGet("/properties")]);
  assert.deepEqual(calls.map(({ path, token }) => [path, token]), [
    ["/api/auth/signup", undefined],
    ["/api/auth/refresh", "Bearer refresh-one"],
    ["/api/auth/me", "Bearer access-two"],
    ["/api/properties", "Bearer access-two"],
  ]);
  assert.ok(calls.every(({ credentials }) => credentials === "omit"));
});
