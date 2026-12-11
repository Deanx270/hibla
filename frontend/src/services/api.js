const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(
  /\/$/,
  ""
);

export function getApiBaseUrl() {
  return API_BASE_URL;
}

async function parseErrorDetail(response) {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") {
      return body.detail;
    }
    if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
      return body.detail.map((d) => d.msg).join("; ");
    }
    return `Request failed (${response.status}).`;
  } catch {
    return `Request failed (${response.status}).`;
  }
}

export function createApiClient(getAccessToken) {
  async function request(path, options = {}) {
    const { method = "GET", body, auth = true } = options;
    const headers = {
      Accept: "application/json",
    };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (auth) {
      const token = await getAccessToken();
      if (!token) {
        throw new Error("Your session expired. Sign in again to continue.");
      }
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new Error(
        `Unable to reach the hibla API (${API_BASE_URL}). If hosted on Render Free Tier, wait 30 seconds for cold start and try again.`
      );
    }

    if (!response.ok) {
      const detail = await parseErrorDetail(response);
      const err = new Error(detail);
      err.status = response.status;
      throw err;
    }

    if (response.status === 204) {
      return null;
    }
    return response.json();
  }

  return {
    isDemo: false,
    checkHealth: () => request("/health", { auth: false }),
    getProfile: () => request("/api/v1/profile/me"),
    updateProfile: (payload) =>
      request("/api/v1/profile/me", { method: "PATCH", body: payload }),
    createSignedUpload: (payload) =>
      request("/api/v1/storage/signed-upload", { method: "POST", body: payload }),
    createSignedDownload: (payload) =>
      request("/api/v1/storage/signed-download", { method: "POST", body: payload }),
    createScan: (payload) =>
      request("/api/v1/scans", { method: "POST", body: payload }),
    listScans: (limit = 50) => request(`/api/v1/scans?limit=${limit}`),
    createMeasurement: (payload) =>
      request("/api/v1/measurements", { method: "POST", body: payload }),
    listMeasurements: (limit = 100) => request(`/api/v1/measurements?limit=${limit}`),
    createVisit: (payload) =>
      request("/api/v1/visits", { method: "POST", body: payload }),
    listVisits: (limit = 100) => request(`/api/v1/visits?limit=${limit}`),
    updateVisitActualWeight: (visitId, payload) =>
      request(`/api/v1/visits/${visitId}/actual-weight`, {
        method: "PATCH",
        body: payload,
      }),
    getDonationPlan: () => request("/api/v1/donation-plan"),
    assessDonation: (payload) =>
      request("/api/v1/donation-plan/assess", { method: "POST", body: payload }),
    predictWaste: (payload) =>
      request("/api/v1/predictions/waste", { method: "POST", body: payload }),
    rankRecommendations: (payload) =>
      request("/api/v1/recommendations/rank", { method: "POST", body: payload }),
    getAnalyticsSummary: () => request("/api/v1/analytics/summary"),
  };
}
