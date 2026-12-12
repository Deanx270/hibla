import test from "node:test";
import assert from "node:assert/strict";
import worker, { handleScheduled } from "../src/index.js";

test("10-minute cron pings /health only without calling /health/db", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
  };

  const result = await handleScheduled(
    { cron: "*/10 * * * *" },
    { RENDER_API_URL: "https://hibla-api.example.com/", HEALTH_PING_TOKEN: "tok-123" },
    mockFetch
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://hibla-api.example.com/health");
  assert.equal(calls[0].headers["X-Health-Token"], undefined);
  assert.deepEqual(result, { cron: "*/10 * * * *", healthStatus: 200, dbStatus: null });
});

test("twice-weekly cron pings /health and /health/db with X-Health-Token", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
  };

  const result = await handleScheduled(
    { cron: "0 9 * * 1,4" },
    { RENDER_API_URL: "https://hibla-api.example.com", HEALTH_PING_TOKEN: "tok-secret-value" },
    mockFetch
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://hibla-api.example.com/health");
  assert.equal(calls[1].url, "https://hibla-api.example.com/health/db");
  assert.equal(calls[1].headers["X-Health-Token"], "tok-secret-value");
  assert.deepEqual(result, { cron: "0 9 * * 1,4", healthStatus: 200, dbStatus: 200 });
});

test("missing RENDER_API_URL throws clear configuration error", async () => {
  await assert.rejects(
    () => handleScheduled({ cron: "*/10 * * * *" }, {}, async () => new Response("", { status: 200 })),
    /RENDER_API_URL/
  );
});

test("direct HTTP fetch returns 405 Method Not Allowed", async () => {
  const response = await worker.fetch(new Request("https://worker.example.com"));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "NONE");
  const body = await response.json();
  assert.deepEqual(body, { status: "cron_only" });
});
