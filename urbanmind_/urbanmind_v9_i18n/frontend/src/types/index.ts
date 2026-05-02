export type Role = "citizen" | "admin" | "maintenance";
export type ReportStatus = "submitted" | "under_review" | "assigned" | "in_progress" | "resolved" | "closed";
export type SeverityLevel = "low" | "medium" | "high" | "critical";
export type PriorityLabel = "low" | "medium" | "high" | "critical";
export type AssignmentStatus = "assigned" | "in_progress" | "done" | "rejected";
export type WeatherType = "heavy_rain" | "snow" | "storm" | "heatwave" | "flood" | "drought";
export type RiskLevel = "low" | "moderate" | "high" | "critical";

export interface User {
  id: string; name: string; email: string; role: Role;
  phone?: string; is_active: boolean; created_at: string;
}
export interface Category {
  id: number; name: string; description?: string;
  base_priority_weight: number; sla_hours: number;
  agency?: string; icon?: string;
}
export interface Team {
  id: string; name: string; specialty?: string; description?: string;
  available: boolean; max_workload: number;
  base_latitude?: number; base_longitude?: number;
}
export interface TeamRecommendation {
  team: Team; score: number; distance_km: number | null;
  specialty_match: boolean; active_assignments: number;
  recommendation_reason: string;
}
export interface Report {
  id: string; title: string; description: string;
  severity: SeverityLevel; status: ReportStatus;
  latitude?: number; longitude?: number;
  address?: string; borough?: string; photo_url?: string;
  priority_score: number; priority_label: PriorityLabel;
  weather_risk: boolean;
  created_at: string; updated_at: string; resolved_at?: string;
  citizen: User; category: Category;
  assignment?: Assignment; feedback?: Feedback;
  // AI Urgency Agent output
  ai_urgency_score?: number | null;
  ai_urgency_label?: string | null;
  ai_explanation?:   string | null;
  ai_components?:    string | null;  // JSON string of {image_score, location_score, text_score, category_score}
}
export interface Assignment {
  id: string; report_id: string; team_id: string;
  status: AssignmentStatus; notes?: string; progress_notes?: string;
  assigned_at: string; started_at?: string; resolved_at?: string;
  team: Team; report?: Report;
}
export interface MapPoint {
  id: string; latitude: number; longitude: number;
  priority_score: number; priority_label: PriorityLabel;
  status: ReportStatus; category_name: string;
}
export interface DashboardSummary {
  total_reports: number; open_reports: number;
  critical_reports: number; resolved_today: number;
  avg_resolution_hours: number; avg_response_hours: number;
  avg_citizen_rating: number; total_feedback: number; satisfaction_pct: number;
}
export interface TokenResponse {
  access_token: string; token_type: string; user: User;
}

// Feedback
export interface Feedback {
  id: string; report_id: string; citizen_id: string;
  rating: number; comment?: string;
  resolved_satisfactorily: boolean; created_at: string;
  citizen_name?: string;
}

// Weather / Risk
export interface WeatherForecast {
  id: string; weather_type: WeatherType; severity: RiskLevel;
  title: string; description?: string;
  start_date: string; end_date: string;
  affected_districts?: string; is_citywide: boolean;
  created_at: string; is_active: boolean;
}
export interface ScoreBreakdown {
  base_risk: number;
  severity_bonus: number;
  duration_bonus: number;
  combination_bonus: number;
  total: number;
}
export interface TeamAlert {
  specialty: string;
  label: string;
  reason: string;
  urgency: "immediate" | "standby" | "monitor";
}
export interface ActionRecommendation {
  action: string;
  priority: "urgent" | "high" | "medium";
  district?: string;
  specialty?: string;
}
export interface RiskAssessment {
  district: string;
  risk_level: RiskLevel;
  risk_score: number;
  score_breakdown: ScoreBreakdown;
  risk_explanation: string;
  risk_reasons: string[];
  triggered_by: string[];
  likely_categories: string[];
  recommended_specialties: string[];
  team_alerts: TeamAlert[];
  action_recommendations: ActionRecommendation[];
  affected_forecasts: number;
  latitude?: number;
  longitude?: number;
}
export interface CityRiskSummary {
  active_forecasts: number;
  highest_risk_district: string | null;
  districts_at_risk: RiskAssessment[];
  specialties_on_alert: string[];
  team_alerts: TeamAlert[];
  citywide_risk: RiskLevel;
  citywide_explanation: string;
  top_actions: ActionRecommendation[];
}

// Real-weather fetch
export interface FetchedDayForecast {
  date: string;
  weather_type: string;
  severity: string;
  precipitation_mm: number;
  windspeed_kmh: number;
  description: string;
}
export interface FetchWeatherResponse {
  location_name: string;
  latitude: number;
  longitude: number;
  district_name: string;
  days: FetchedDayForecast[];
  dominant_weather_type: string;
  dominant_severity: string;
  suggested_title: string;
  suggested_start_date: string;
  suggested_end_date: string;
  error?: string;
}
