/**
 * UrbanMind API client
 *
 * Base URL is read from NEXT_PUBLIC_API_URL at build time.
 * Local dev:  http://localhost:8000/api   (set in .env.local)
 * Production: https://your-backend/api    (set in Vercel dashboard)
 *
 * Never hardcode localhost here — use the env var so the same
 * build artifact works in every environment.
 */
import axios, { AxiosError } from "axios";

// NEXT_PUBLIC_ vars are inlined at build time by Next.js.
// The fallback is only used when the var is genuinely missing (e.g. bare node runs).
const BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

/**
 * Convert a relative photo_url (e.g. "/uploads/uuid.jpg") returned by the
 * backend into a full URL that the browser can fetch.
 *
 * Strips the trailing "/api" from NEXT_PUBLIC_API_URL to get the backend
 * root, then appends the upload path:
 *   http://localhost:8000/api  →  http://localhost:8000/uploads/…
 *   https://myapi.railway.app/api  →  https://myapi.railway.app/uploads/…
 */
export function getPhotoUrl(photoUrl: string | null | undefined): string | null {
  if (!photoUrl) return null;
  // Already a full URL — return as-is
  if (photoUrl.startsWith("http://") || photoUrl.startsWith("https://")) {
    return photoUrl;
  }
  // Reuse the module-level BASE (already resolved from env var)
  const backendRoot = BASE.replace(/\/api\/?$/, "");
  const filePath = photoUrl.startsWith("/") ? photoUrl : `/${photoUrl}`;
  return `${backendRoot}${filePath}`;
}

export const api = axios.create({
  baseURL: BASE,
  headers: { "Content-Type": "application/json" },
  // 15-second timeout — surfaces connectivity issues instead of hanging
  timeout: 15000,
});

// ── Request interceptor: attach JWT ──────────────────────────────────────────
api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("um_token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Response interceptor: handle 401 globally ────────────────────────────────
api.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    if (err.response?.status === 401 && typeof window !== "undefined") {
      if (!window.location.pathname.startsWith("/auth")) {
        localStorage.removeItem("um_token");
        localStorage.removeItem("um_user");
        window.location.href = "/auth/login";
      }
    }
    return Promise.reject(err);
  }
);

/**
 * Extract a human-readable error message from any Axios error.
 * FastAPI returns { detail: string } or { detail: [{loc,msg,type}] }
 */
export function getErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (!err) return fallback;
  const axiosErr = err as AxiosError<{ detail: unknown }>;

  // Network-level failure (no response at all)
  if (!axiosErr.response) {
    if (axiosErr.code === "ECONNABORTED" || axiosErr.message?.includes("timeout")) {
      return "Request timed out — is the backend running?";
    }
    return `Cannot reach server at ${BASE}. Is the backend running on port 8000?`;
  }

  const detail = axiosErr.response.data?.detail;
  if (!detail) return `Server error ${axiosErr.response.status}: ${axiosErr.message || fallback}`;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((e: any) => {
        const loc = Array.isArray(e.loc) ? e.loc.slice(1).join(".") : "";
        return loc ? `${loc}: ${e.msg}` : e.msg;
      })
      .join("; ");
  }
  return fallback;
}

// ── Auth ──────────────────────────────────────────────────────────────────────
export const authApi = {
  register: (d: { name: string; email: string; password: string; role?: string }) =>
    api.post("/auth/register", d).then(r => r.data),
  login: (email: string, password: string) =>
    api.post("/auth/login", { email, password }).then(r => r.data),
  me: () => api.get("/auth/me").then(r => r.data),
};

// ── Reports ───────────────────────────────────────────────────────────────────
export const reportsApi = {
  create: (fd: FormData) =>
    api.post("/reports/", fd, { headers: { "Content-Type": "multipart/form-data" } }).then(r => r.data),
  list: (params?: Record<string, string | number | undefined>) =>
    api.get("/reports/", { params }).then(r => r.data),
  my: () => api.get("/reports/my").then(r => r.data),
  get: (id: string) => api.get(`/reports/${id}`).then(r => r.data),
  updateStatus: (id: string, status: string) =>
    api.patch(`/reports/${id}/status`, null, { params: { new_status: status } }).then(r => r.data),
  mapPoints: () => api.get("/reports/map-points").then(r => r.data),
  analyze: (id: string) =>
    api.post(`/reports/${id}/analyze`).then(r => r.data),
  overrideAiUrgency: (id: string, urgency_label: string) =>
    api.patch(`/reports/${id}/ai-urgency`, { urgency_label }).then(r => r.data),
};

// ── Teams ─────────────────────────────────────────────────────────────────────
export const teamsApi = {
  list: () => api.get("/teams/").then(r => r.data),
  create: (d: object) => api.post("/teams/", d).then(r => r.data),
  update: (id: string, d: object) => api.patch(`/teams/${id}`, d).then(r => r.data),
  assign: (d: { report_id: string; team_id: string; notes?: string }) =>
    api.post("/teams/assign", d).then(r => r.data),
  autoAssign: (id: string) => api.post(`/teams/auto-assign/${id}`).then(r => r.data),
  recommendations: (id: string) => api.get(`/teams/recommendations/${id}`).then(r => r.data),
  myTasks: () => api.get("/teams/my-tasks").then(r => r.data),
  updateTask: (id: string, d: { status: string; progress_notes?: string }) =>
    api.patch(`/teams/tasks/${id}`, d).then(r => r.data),
};

// ── Categories ────────────────────────────────────────────────────────────────
export const categoriesApi = {
  list: () => api.get("/categories/").then(r => r.data),
};

// ── Analytics ─────────────────────────────────────────────────────────────────
export const analyticsApi = {
  summary:         () => api.get("/analytics/summary").then(r => r.data),
  byStatus:        () => api.get("/analytics/by-status").then(r => r.data),
  byCategory:      () => api.get("/analytics/by-category").then(r => r.data),
  byPriority:      () => api.get("/analytics/by-priority").then(r => r.data),
  byDistrict:      () => api.get("/analytics/by-district").then(r => r.data),
  teamPerf:        () => api.get("/analytics/team-performance").then(r => r.data),
  teamWorkload:    () => api.get("/analytics/team-workload").then(r => r.data),
  slaBreaches:     () => api.get("/analytics/sla-breaches").then(r => r.data),
  heatmap:         () => api.get("/analytics/heatmap").then(r => r.data),
  overTime:        (days = 30) => api.get("/analytics/over-time", { params: { days } }).then(r => r.data),
  satisfaction:    () => api.get("/analytics/satisfaction").then(r => r.data),
  teamSatisfaction:() => api.get("/analytics/team-satisfaction").then(r => r.data),
  topComplaints:   (limit = 5) => api.get("/analytics/top-complaints", { params: { limit } }).then(r => r.data),
};

// ── Feedback ──────────────────────────────────────────────────────────────────
export const feedbackApi = {
  submit: (reportId: string, d: { rating: number; comment?: string; resolved_satisfactorily: boolean }) =>
    api.post(`/reports/${reportId}/feedback`, d).then(r => r.data),
  get: (reportId: string) => api.get(`/reports/${reportId}/feedback`).then(r => r.data),
  listAll: () => api.get("/feedback").then(r => r.data),
};

// ── Weather ───────────────────────────────────────────────────────────────────
export const weatherApi = {
  listForecasts:    () => api.get("/weather/forecasts").then(r => r.data),
  createForecast:   (d: object) => api.post("/weather/forecasts", d).then(r => r.data),
  deactivate:       (id: string) => api.patch(`/weather/forecasts/${id}/deactivate`).then(r => r.data),
  deleteForecast:   (id: string) => api.delete(`/weather/forecasts/${id}`),
  riskSummary:      () => api.get("/weather/risk-summary").then(r => r.data),
  fetchRealWeather: (d: {
    location: string;
    district_name: string;
    days?: number;
    is_citywide?: boolean;
  }) => api.post("/weather/fetch-real-weather", d).then(r => r.data),
};
