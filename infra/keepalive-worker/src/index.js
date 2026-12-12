const DEFAULT_TIMEOUT_MS = 25000;
const USER_AGENT = "hibla-keepalive-worker/1.0";

function normalizeBaseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    throw new Error("RENDER_API_URL secret/env is required.");
  }
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("RENDER_API_URL must start with http:// or https://.");
  }
  return trimmed;
}

async function pingEndpoint(url, headers, fetchImpl) {
  const response = await fetchImpl(url, {
    method: "GET",
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
      ...headers,
    },
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  return response.status;
}

export async function handleScheduled(controller, env, fetchImpl = fetch) {
  const baseUrl = normalizeBaseUrl(env?.RENDER_API_URL);
  const cron = controller?.cron || "*/10 * * * *";

  const healthStatus = await pingEndpoint(`${baseUrl}/health`, {}, fetchImpl);
  let dbStatus = null;

  if (cron === "0 9 * * 1,4") {
    if (!env?.HEALTH_PING_TOKEN) {
      console.warn("HEALTH_PING_TOKEN secret is not configured; skipping /health/db check.");
    } else {
      dbStatus = await pingEndpoint(
        `${baseUrl}/health/db`,
        { "X-Health-Token": env.HEALTH_PING_TOKEN },
        fetchImpl
      );
    }
  }

  return { cron, healthStatus, dbStatus };
}

export default {
  async scheduled(controller, env, ctx) {
    const task = handleScheduled(controller, env).then((result) => {
      console.log("keepalive_result", JSON.stringify(result));
      if (result.healthStatus >= 400 || (result.dbStatus !== null && result.dbStatus >= 400)) {
        throw new Error(`Keep-alive received error status: ${JSON.stringify(result)}`);
      }
      return result;
    });
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  },

  async fetch() {
    return new Response(JSON.stringify({ status: "cron_only" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json",
        Allow: "NONE",
      },
    });
  },
};
