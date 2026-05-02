"use client";
import { useState } from "react";
import { Report } from "@/types";
import { reportsApi } from "@/lib/api";
import toast from "react-hot-toast";
import { Bot, ChevronDown, ChevronUp, RefreshCw, CheckCircle, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

// ── Colour helpers ────────────────────────────────────────────────────────────
const LABEL_STYLES: Record<string, string> = {
  critical: "bg-red-100 text-red-800 border border-red-300",
  high:     "bg-orange-100 text-orange-800 border border-orange-300",
  medium:   "bg-yellow-100 text-yellow-800 border border-yellow-300",
  low:      "bg-green-100 text-green-800 border border-green-300",
};
const LABEL_ICONS: Record<string, string> = {
  critical: "🔴", high: "🟠", medium: "🟡", low: "🟢",
};
const URGENCY_OPTIONS = ["low", "medium", "high", "critical"] as const;

interface Props {
  report: Report;
  onUpdated?: (updated: Report) => void;
  isAdmin?: boolean;
}

export default function AIUrgencyPanel({ report, onUpdated, isAdmin = false }: Props) {
  const [expanded,        setExpanded]        = useState(false);
  const [reanalyzing,     setReanalyzing]     = useState(false);
  const [overriding,      setOverriding]      = useState(false);
  const [overrideLabel,   setOverrideLabel]   = useState(report.ai_urgency_label ?? "");

  // Parse component sub-scores if available
  let components: Record<string, number> | null = null;
  try {
    if (report.ai_components) components = JSON.parse(report.ai_components);
  } catch { /* ignore */ }

  const currentLabel = report.ai_urgency_label ?? null;
  const hasAssessment = currentLabel !== null;

  // ── Re-run the agent ────────────────────────────────────────────────────
  const handleReanalyze = async () => {
    setReanalyzing(true);
    try {
      const updated: Report = await reportsApi.analyze(report.id);
      toast.success("AI assessment refreshed");
      setOverrideLabel(updated.ai_urgency_label ?? "");
      onUpdated?.(updated);
    } catch {
      toast.error("Re-analysis failed");
    } finally {
      setReanalyzing(false);
    }
  };

  // ── Admin override ──────────────────────────────────────────────────────
  const handleOverride = async () => {
    if (!overrideLabel || overrideLabel === currentLabel) return;
    setOverriding(true);
    try {
      await reportsApi.overrideAiUrgency(report.id, overrideLabel);
      toast.success(`AI urgency overridden to ${overrideLabel}`);
      // Optimistic update — merge into parent
      onUpdated?.({ ...report, ai_urgency_label: overrideLabel });
    } catch {
      toast.error("Override failed");
    } finally {
      setOverriding(false);
    }
  };

  return (
    <div className="card overflow-hidden border border-violet-200">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-violet-50">
        <div className="flex items-center gap-2">
          <Bot size={16} className="text-violet-600" />
          <span className="text-sm font-semibold text-violet-900">AI Urgency Assessment</span>
          {hasAssessment && (
            <span className={cn(
              "px-2 py-0.5 rounded-full text-xs font-bold",
              LABEL_STYLES[currentLabel!] ?? LABEL_STYLES.low
            )}>
              {LABEL_ICONS[currentLabel!]} {currentLabel?.toUpperCase()}
              {report.ai_urgency_score != null && ` (${report.ai_urgency_score}/100)`}
            </span>
          )}
          {!hasAssessment && (
            <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">
              Not assessed yet
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              onClick={handleReanalyze}
              disabled={reanalyzing}
              title="Re-run AI agent"
              className="p-1.5 rounded-lg hover:bg-violet-100 text-violet-600 transition-colors"
            >
              <RefreshCw size={13} className={reanalyzing ? "animate-spin" : ""} />
            </button>
          )}
          <button
            onClick={() => setExpanded(e => !e)}
            className="p-1.5 rounded-lg hover:bg-violet-100 text-violet-600 transition-colors"
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="px-4 pb-4 pt-3 space-y-4">

          {/* Score breakdown bar */}
          {components && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Score breakdown</p>
              {[
                { key: "image_score",    label: "📸 Image analysis" },
                { key: "location_score", label: "📍 Location sensitivity" },
                { key: "text_score",     label: "📝 Report text" },
                { key: "category_score", label: "🏷️ Category & severity" },
              ].map(({ key, label }) => {
                const val = components![key] ?? 0;
                return (
                  <div key={key}>
                    <div className="flex justify-between text-xs text-slate-600 mb-0.5">
                      <span>{label}</span>
                      <span className="font-mono font-semibold">{val}/25</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          val >= 20 ? "bg-red-500" :
                          val >= 13 ? "bg-orange-400" :
                          val >= 7  ? "bg-yellow-400" : "bg-green-400"
                        )}
                        style={{ width: `${(val / 25) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Explanation */}
          {report.ai_explanation && (
            <div className="bg-slate-50 rounded-lg p-3 border border-slate-200">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Agent reasoning
              </p>
              <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans leading-relaxed">
                {report.ai_explanation}
              </pre>
            </div>
          )}

          {/* Admin override */}
          {isAdmin && (
            <div className="border-t border-violet-100 pt-3 space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Admin override
              </p>
              <p className="text-xs text-slate-400">
                The AI recommendation is advisory only. You can override it before or after assigning a team.
              </p>
              <div className="flex items-center gap-2">
                <select
                  value={overrideLabel}
                  onChange={e => setOverrideLabel(e.target.value)}
                  className="input text-sm flex-1"
                >
                  <option value="">Select urgency…</option>
                  {URGENCY_OPTIONS.map(o => (
                    <option key={o} value={o}>
                      {LABEL_ICONS[o]} {o.charAt(0).toUpperCase() + o.slice(1)}
                    </option>
                  ))}
                </select>
                <button
                  onClick={handleOverride}
                  disabled={overriding || !overrideLabel || overrideLabel === currentLabel}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                    overrideLabel && overrideLabel !== currentLabel
                      ? "bg-violet-600 text-white hover:bg-violet-700"
                      : "bg-slate-100 text-slate-400 cursor-not-allowed"
                  )}
                >
                  {overriding
                    ? <RefreshCw size={13} className="animate-spin" />
                    : <CheckCircle size={13} />
                  }
                  Confirm
                </button>
              </div>
              {overrideLabel && overrideLabel !== currentLabel && (
                <p className="text-xs text-violet-600 flex items-center gap-1">
                  <AlertTriangle size={11} />
                  This will override the AI's assessment of "{currentLabel}" to "{overrideLabel}".
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
