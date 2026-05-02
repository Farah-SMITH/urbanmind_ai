import { clsx, type ClassValue } from "clsx";
import { formatDistanceToNow, format } from "date-fns";
import { ReportStatus, PriorityLabel, SeverityLevel } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function timeAgo(date: string) {
  return formatDistanceToNow(new Date(date), { addSuffix: true });
}

export function fmtDate(date: string) {
  return format(new Date(date), "MMM d, yyyy");
}

export function fmtDateTime(date: string) {
  return format(new Date(date), "MMM d, yyyy HH:mm");
}

// ── Status helpers ─────────────────────────────────────────────────────────
const STATUS_LABELS: Record<ReportStatus, string> = {
  submitted: "Submitted",
  under_review: "Under Review",
  assigned: "Assigned",
  in_progress: "In Progress",
  resolved: "Resolved",
  closed: "Closed",
};

const STATUS_COLORS: Record<ReportStatus, string> = {
  submitted: "bg-slate-100 text-slate-700",
  under_review: "bg-yellow-100 text-yellow-700",
  assigned: "bg-blue-100 text-blue-700",
  in_progress: "bg-purple-100 text-purple-700",
  resolved: "bg-green-100 text-green-700",
  closed: "bg-gray-100 text-gray-500",
};

export const statusLabel = (s: ReportStatus) => STATUS_LABELS[s] ?? s;
export const statusColor = (s: ReportStatus) =>
  STATUS_COLORS[s] ?? "bg-gray-100 text-gray-600";

// ── Priority helpers ───────────────────────────────────────────────────────
const PRIORITY_COLORS: Record<PriorityLabel, string> = {
  low: "bg-green-100 text-green-700",
  medium: "bg-yellow-100 text-yellow-700",
  high: "bg-orange-100 text-orange-700",
  critical: "bg-red-100 text-red-700",
};

const PRIORITY_DOT: Record<PriorityLabel, string> = {
  low: "bg-green-500",
  medium: "bg-yellow-500",
  high: "bg-orange-500",
  critical: "bg-red-500",
};

export const priorityColor = (p: PriorityLabel) =>
  PRIORITY_COLORS[p] ?? "bg-gray-100 text-gray-600";
export const priorityDot = (p: PriorityLabel) => PRIORITY_DOT[p] ?? "bg-gray-400";

// ── Severity helpers ────────────────────────────────────────────────────────
const SEV_COLORS: Record<SeverityLevel, string> = {
  low: "text-green-600",
  medium: "text-yellow-600",
  high: "text-orange-600",
  critical: "text-red-600",
};
export const severityColor = (s: SeverityLevel) => SEV_COLORS[s] ?? "text-gray-600";

// ── Map marker color by priority ────────────────────────────────────────────
export const markerColor = (p: PriorityLabel) => {
  const map: Record<PriorityLabel, string> = {
    low: "#22c55e",
    medium: "#eab308",
    high: "#f97316",
    critical: "#ef4444",
  };
  return map[p] ?? "#6b7280";
};
