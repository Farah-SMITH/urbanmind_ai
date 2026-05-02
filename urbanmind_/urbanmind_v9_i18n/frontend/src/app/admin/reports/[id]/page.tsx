"use client";
import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import { reportsApi, teamsApi, getErrorMessage, getPhotoUrl } from "@/lib/api";
import { Report, Team, ReportStatus, TeamRecommendation } from "@/types";
import { StatusBadge, PriorityBadge, ScorePill } from "@/components/ui/Badges";
import { PageLoader } from "@/components/ui/States";
import AIUrgencyPanel from "@/components/ui/AIUrgencyPanel";
import { fmtDateTime, severityColor, statusLabel } from "@/lib/utils";
import {
  ArrowLeft, MapPin, Calendar, CheckCircle, AlertTriangle,
  Wrench, RefreshCw, User, ChevronRight, Star, Navigation,
  Zap, BarChart2,
} from "lucide-react";

const STATUS_FLOW: ReportStatus[] = [
  "submitted", "under_review", "assigned", "in_progress", "resolved", "closed",
];

export default function AdminReportDetailPage() {
  const { id } = useParams<{ id: string }>();

  const [report,         setReport]         = useState<Report | null>(null);
  const [teams,          setTeams]           = useState<Team[]>([]);
  const [recommendations, setRecommendations] = useState<TeamRecommendation[]>([]);
  const [loading,        setLoading]         = useState(true);
  const [recsLoading,    setRecsLoading]     = useState(false);
  const [selectedTeam,   setSelectedTeam]    = useState("");
  const [assignNotes,    setAssignNotes]     = useState("");
  const [assigning,      setAssigning]       = useState(false);
  const [autoAssigning,  setAutoAssigning]   = useState(false);
  const [updatingStatus, setUpdatingStatus]  = useState(false);

  const load = useCallback(async () => {
    const [rResult, tResult] = await Promise.allSettled([
      reportsApi.get(id),
      teamsApi.list(),
    ]);
    if (rResult.status === "fulfilled") setReport(rResult.value);
    if (tResult.status === "fulfilled") setTeams(tResult.value);
  }, [id]);

  const loadRecommendations = useCallback(async () => {
    setRecsLoading(true);
    try {
      const recs = await teamsApi.recommendations(id);
      setRecommendations(recs);
    } catch {
      // Recommendations are a bonus — don't break the page if they fail
      setRecommendations([]);
    } finally {
      setRecsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    loadRecommendations();
  }, [load, loadRecommendations]);

  const handleAssign = async () => {
    if (!selectedTeam) { toast.error("Select a team"); return; }
    setAssigning(true);
    try {
      await teamsApi.assign({ report_id: id, team_id: selectedTeam, notes: assignNotes });
      toast.success("Report assigned successfully");
      await load();
      setRecommendations([]);
    } catch (err) {
      toast.error(getErrorMessage(err, "Assignment failed — please try again"));
    } finally {
      setAssigning(false);
    }
  };

  const handleAutoAssign = async () => {
    setAutoAssigning(true);
    try {
      await teamsApi.autoAssign(id);
      toast.success("Auto-assigned to best available team");
      await load();
      setRecommendations([]);
    } catch (err) {
      toast.error(getErrorMessage(err, "No available team found — check team availability"));
    } finally {
      setAutoAssigning(false);
    }
  };

  const handleRecommendPick = (teamId: string, reason: string) => {
    setSelectedTeam(teamId);
    setAssignNotes(`Recommended: ${reason}`);
    toast("Team pre-selected. Review and confirm assignment.", { icon: "👇" });
  };

  const handleStatusChange = async (status: ReportStatus) => {
    setUpdatingStatus(true);
    try {
      await reportsApi.updateStatus(id, status);
      toast.success(`Status changed to "${statusLabel(status)}"`);
      await load();
    } catch {
      toast.error("Failed to update status");
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) return <div className="p-6"><PageLoader /></div>;
  if (!report)  return <div className="p-6 text-red-600">Report not found.</div>;

  const isAssigned    = !!report.assignment;
  const availableTeams = teams.filter((t) => t.available);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <Link href="/admin/reports"
        className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 transition-colors">
        <ArrowLeft size={16} /> Back to reports
      </Link>

      {/* ── Header ────────────────────────────────────────────────── */}
      <div className="card p-5">
        <div className="flex flex-wrap gap-2 mb-3">
          <StatusBadge status={report.status} />
          <PriorityBadge priority={report.priority_label} />
          <ScorePill score={report.priority_score} />
          {report.weather_risk && (
            <span className="badge bg-blue-100 text-blue-700 flex items-center gap-1">
              <AlertTriangle size={11} /> Weather Risk
            </span>
          )}
        </div>
        <h1 className="text-xl font-bold text-slate-900 mb-1">{report.title}</h1>
        <p className="text-sm text-slate-500">{report.category.name} · {report.category.agency}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* ── Left col ────────────────────────────────────────────── */}
        <div className="lg:col-span-2 space-y-5">

          {/* Core info */}
          <div className="card p-5 space-y-4">
            <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">
              Report Details
            </h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-slate-400 mb-1">Severity</p>
                <p className={`font-semibold capitalize ${severityColor(report.severity)}`}>
                  {report.severity}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">SLA Target</p>
                <p className="font-medium text-slate-800">{report.category.sla_hours} hours</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">Priority Score</p>
                <p className="font-bold font-mono text-slate-900">{report.priority_score} pts</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">Weather Risk</p>
                <p className="font-medium">{report.weather_risk ? "Yes ⚠️" : "No"}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">AI Urgency</p>
                {report.ai_urgency_label ? (
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                    report.ai_urgency_label === "critical" ? "bg-red-100 text-red-800" :
                    report.ai_urgency_label === "high"     ? "bg-orange-100 text-orange-800" :
                    report.ai_urgency_label === "medium"   ? "bg-yellow-100 text-yellow-800" :
                    "bg-green-100 text-green-800"
                  }`}>
                    {report.ai_urgency_label.toUpperCase()}
                    {report.ai_urgency_score != null && ` · ${report.ai_urgency_score}/100`}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Not assessed</span>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-400 mb-1">Description</p>
              <p className="text-sm text-slate-800 leading-relaxed">{report.description}</p>
            </div>

            {report.address && (
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <MapPin size={13} className="text-slate-400" />
                {report.address}
                {report.borough && <span className="text-slate-400">· {report.borough}</span>}
              </div>
            )}
            {report.latitude && report.longitude && (
              <p className="text-xs font-mono text-slate-400">
                {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
              </p>
            )}

            <div className="flex items-center gap-2 text-sm text-slate-600">
              <User size={13} className="text-slate-400" />
              {report.citizen.name}
              <span className="text-slate-400">({report.citizen.email})</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Calendar size={13} className="text-slate-400" />
              Submitted {fmtDateTime(report.created_at)}
            </div>
            {report.resolved_at && (
              <div className="flex items-center gap-2 text-sm text-green-700">
                <CheckCircle size={13} />
                Resolved {fmtDateTime(report.resolved_at)}
              </div>
            )}
          </div>

          {/* Photo */}
          {report.photo_url && (
            <div className="card overflow-hidden">
              <img
                src={getPhotoUrl(report.photo_url) ?? ""} onError={(e) => { (e.target as HTMLImageElement).style.display="none"; }}
                alt="Report photo"
                className="w-full max-h-64 object-cover"
              />
            </div>
          )}

          {/* Assignment info */}
          {isAssigned && report.assignment && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <Wrench size={16} className="text-blue-600" />
                <h3 className="font-semibold text-slate-800">Assignment</h3>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Team</span>
                  <span className="font-semibold text-slate-900">{report.assignment.team.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Specialty</span>
                  <span className="capitalize text-slate-700">
                    {report.assignment.team.specialty || "General"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Assigned</span>
                  <span className="text-slate-700">{fmtDateTime(report.assignment.assigned_at)}</span>
                </div>
                {report.assignment.started_at && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Work started</span>
                    <span className="text-slate-700">{fmtDateTime(report.assignment.started_at)}</span>
                  </div>
                )}
                {report.assignment.notes && (
                  <div className="mt-2 p-3 bg-slate-50 rounded-lg">
                    <p className="text-xs text-slate-400 mb-1">Admin instructions</p>
                    <p>{report.assignment.notes}</p>
                  </div>
                )}
                {report.assignment.progress_notes && (
                  <div className="mt-2 p-3 bg-green-50 rounded-lg border border-green-100">
                    <p className="text-xs text-slate-400 mb-1">Team progress update</p>
                    <p>{report.assignment.progress_notes}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Right col ───────────────────────────────────────────── */}
        <div className="space-y-5">

          {/* AI Urgency Agent Panel */}
          <AIUrgencyPanel
            report={report}
            isAdmin={true}
            onUpdated={(updated) => setReport(updated)}
          />

          {/* Status stepper */}
          <div className="card p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Update Status</h3>
            <div className="space-y-1">
              {STATUS_FLOW.map((s, i) => {
                const isCurrent = s === report.status;
                return (
                  <button
                    key={s}
                    onClick={() => !isCurrent && handleStatusChange(s)}
                    disabled={updatingStatus || isCurrent}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors flex items-center justify-between ${
                      isCurrent
                        ? "bg-blue-50 text-blue-700 font-semibold border border-blue-200"
                        : "hover:bg-slate-100 text-slate-600 border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className={`w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold ${
                        isCurrent ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-500"
                      }`}>{i + 1}</span>
                      {statusLabel(s)}
                    </span>
                    {isCurrent
                      ? <span className="text-xs text-blue-400">current</span>
                      : <ChevronRight size={13} className="text-slate-300" />
                    }
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Assignment panel ────────────────────────────────────── */}
          {!isAssigned ? (
            <div className="card p-5 space-y-4">
              <h3 className="font-semibold text-slate-800">Assign to Team</h3>

              {/* Smart recommendations */}
              {recommendations.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <Zap size={12} className="text-amber-500" />
                    Recommended Teams
                  </div>
                  {recommendations.map((rec, idx) => (
                    <button
                      key={rec.team.id}
                      onClick={() => handleRecommendPick(rec.team.id, rec.recommendation_reason)}
                      className={`w-full text-left p-3 rounded-xl border-2 transition-all ${
                        selectedTeam === rec.team.id
                          ? "border-blue-500 bg-blue-50"
                          : idx === 0
                          ? "border-amber-300 bg-amber-50 hover:border-amber-400"
                          : "border-slate-200 hover:border-slate-300 bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            {idx === 0 && (
                              <Star size={11} className="text-amber-500 flex-shrink-0" fill="currentColor" />
                            )}
                            <p className="font-semibold text-slate-900 text-sm truncate">
                              {rec.team.name}
                            </p>
                          </div>
                          <p className="text-xs text-slate-500">{rec.recommendation_reason}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          {rec.distance_km !== null && (
                            <p className="text-xs font-medium text-slate-700 flex items-center gap-0.5 justify-end">
                              <Navigation size={10} /> {rec.distance_km.toFixed(1)} km
                            </p>
                          )}
                          <p className="text-xs text-slate-400 flex items-center gap-0.5 justify-end mt-0.5">
                            <BarChart2 size={10} /> {rec.score.toFixed(0)} pts
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {recsLoading && (
                <p className="text-xs text-slate-400 text-center py-2">Loading recommendations…</p>
              )}

              {/* Auto-assign */}
              <button
                onClick={handleAutoAssign}
                disabled={autoAssigning}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                <RefreshCw size={14} className={autoAssigning ? "animate-spin" : ""} />
                {autoAssigning ? "Finding best match…" : "Auto-assign (top pick)"}
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 h-px bg-slate-200" />
                <span className="text-xs text-slate-400 px-2">or choose manually</span>
                <div className="flex-1 h-px bg-slate-200" />
              </div>

              {/* Manual picker */}
              <div className="space-y-3">
                <div>
                  <label className="label text-xs">Team</label>
                  <select
                    className="input"
                    value={selectedTeam}
                    onChange={(e) => setSelectedTeam(e.target.value)}
                  >
                    <option value="">Select a team…</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id} disabled={!t.available}>
                        {t.name}{t.specialty ? ` (${t.specialty})` : ""}
                        {!t.available ? " — unavailable" : ""}
                      </option>
                    ))}
                  </select>
                  {availableTeams.length === 0 && (
                    <p className="text-xs text-orange-600 mt-1">
                      All teams unavailable. Go to Teams page to mark one available.
                    </p>
                  )}
                </div>
                <div>
                  <label className="label text-xs">Instructions (optional)</label>
                  <textarea
                    className="input resize-none text-sm"
                    rows={2}
                    placeholder="Urgency, access details, tools needed…"
                    value={assignNotes}
                    onChange={(e) => setAssignNotes(e.target.value)}
                  />
                </div>
                <button
                  onClick={handleAssign}
                  disabled={assigning || !selectedTeam}
                  className="btn-secondary w-full"
                >
                  {assigning ? "Assigning…" : "Assign to Team"}
                </button>
              </div>
            </div>
          ) : (
            <div className="card p-4 bg-green-50 border border-green-200">
              <div className="flex items-center gap-2 text-green-800">
                <CheckCircle size={16} />
                <span className="text-sm font-semibold">Assigned</span>
              </div>
              <p className="text-sm text-green-700 mt-1 font-medium">
                {report.assignment?.team.name}
              </p>
              <p className="text-xs text-green-600 mt-0.5 capitalize">
                Task status: {report.assignment?.status.replace("_", " ")}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
