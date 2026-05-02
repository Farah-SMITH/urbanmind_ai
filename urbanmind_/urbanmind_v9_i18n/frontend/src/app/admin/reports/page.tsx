"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { reportsApi, teamsApi, getErrorMessage } from "@/lib/api";
import { Report, ReportStatus, Team } from "@/types";
import { StatusBadge, PriorityBadge, ScorePill } from "@/components/ui/Badges";
import { PageLoader, EmptyState } from "@/components/ui/States";
import { timeAgo } from "@/lib/utils";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import { Search, FileText, X, UserCheck, RefreshCw, ChevronRight, AlertTriangle } from "lucide-react";

const STATUSES: ReportStatus[] = ["submitted","under_review","assigned","in_progress","resolved","closed"];
const PRIORITIES = ["critical","high","medium","low"];

export default function AdminReportsPage() {
  const [reports,        setReports]        = useState<Report[]>([]);
  const [teams,          setTeams]          = useState<Team[]>([]);
  const [loading,        setLoading]        = useState(true);
  const [error,          setError]          = useState<string | null>(null);
  const [search,         setSearch]         = useState("");
  const [filterStatus,   setFilterStatus]   = useState("");
  const [filterPriority, setFilterPriority] = useState("");
  const [sort,           setSort]           = useState("priority_score");
  const [assignTarget,   setAssignTarget]   = useState<Report | null>(null);
  const [assignTeamId,   setAssignTeamId]   = useState("");
  const [assignNotes,    setAssignNotes]    = useState("");
  const [assigning,      setAssigning]      = useState(false);
  const [autoAssigning,  setAutoAssigning]  = useState<string | null>(null);
  const { locale } = useLang();

  const fetchAll = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const params: Record<string, string> = { sort_by: sort, order: "desc", limit: "200" };
      if (search)         params.search         = search;
      if (filterStatus)   params.status         = filterStatus;
      if (filterPriority) params.priority_label = filterPriority;

      const [rResult, tResult] = await Promise.allSettled([reportsApi.list(params), teamsApi.list()]);
      if (rResult.status === "fulfilled") setReports(rResult.value);
      else setError(getErrorMessage(rResult.reason, t(tx.admin.loadReportsFailed, locale)));
      if (tResult.status === "fulfilled") setTeams(tResult.value);
    } finally { setLoading(false); }
  }, [search, filterStatus, filterPriority, sort, locale]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const clearFilters = () => { setSearch(""); setFilterStatus(""); setFilterPriority(""); };

  const openAssignModal = (e: React.MouseEvent, report: Report) => {
    e.preventDefault(); e.stopPropagation();
    setAssignTarget(report); setAssignTeamId(""); setAssignNotes("");
  };

  const handleManualAssign = async () => {
    if (!assignTarget || !assignTeamId) { toast.error(t(tx.admin.selectTeamErr, locale)); return; }
    setAssigning(true);
    try {
      await teamsApi.assign({ report_id: assignTarget.id, team_id: assignTeamId, notes: assignNotes });
      toast.success(t(tx.admin.assignedOk, locale));
      setAssignTarget(null);
      await fetchAll();
    } catch (err) { toast.error(getErrorMessage(err, t(tx.admin.assignFailed, locale))); }
    finally { setAssigning(false); }
  };

  const handleAutoAssign = async (e: React.MouseEvent, reportId: string) => {
    e.preventDefault(); e.stopPropagation();
    setAutoAssigning(reportId);
    try {
      await teamsApi.autoAssign(reportId);
      toast.success(t(tx.admin.autoAssigned, locale));
      await fetchAll();
    } catch (err) { toast.error(getErrorMessage(err, t(tx.admin.autoFailed, locale))); }
    finally { setAutoAssigning(null); }
  };

  const needsAssignment = (r: Report) => !r.assignment && ["submitted","under_review"].includes(r.status);

  if (loading) return <div className="p-6"><PageLoader /></div>;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t(tx.admin.allReports, locale)}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{reports.length} {t(tx.admin.reports, locale)}</p>
        </div>
      </div>

      {error && (
        <div className="card p-4 bg-red-50 border-red-200 mb-4 flex items-start gap-3">
          <AlertTriangle size={16} className="text-red-500 flex-shrink-0 mt-0.5"/>
          <div className="flex-1"><p className="text-sm text-red-700">{error}</p></div>
          <button onClick={fetchAll} className="text-xs text-red-600 underline flex-shrink-0">{t(tx.admin.retry, locale)}</button>
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 mb-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input className="input pl-9" placeholder={t(tx.admin.searchReports, locale)}
            value={search} onChange={e => setSearch(e.target.value)}/>
        </div>
        <select className="input w-auto" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">{t(tx.admin.allStatuses, locale)}</option>
          {STATUSES.map(s => (
            <option key={s} value={s}>{t(tx.status[s as keyof typeof tx.status], locale)}</option>
          ))}
        </select>
        <select className="input w-auto" value={filterPriority} onChange={e => setFilterPriority(e.target.value)}>
          <option value="">{t(tx.admin.allPriorities, locale)}</option>
          {PRIORITIES.map(p => (
            <option key={p} value={p}>{t(tx.priority[p as keyof typeof tx.priority], locale)}</option>
          ))}
        </select>
        <select className="input w-auto" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="priority_score">{t(tx.admin.highestFirst, locale)}</option>
          <option value="created_at">{t(tx.admin.newestFirst, locale)}</option>
        </select>
        {(search || filterStatus || filterPriority) && (
          <button onClick={clearFilters} className="btn-secondary flex items-center gap-1 text-sm">
            <X size={14}/> {t(tx.admin.clear, locale)}
          </button>
        )}
      </div>

      {reports.length === 0 ? (
        <EmptyState icon={FileText} title={t(tx.admin.noReportsFilter, locale)} description={t(tx.admin.adjustFilters, locale)}/>
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="text-left px-4 py-3">{t(tx.admin.colReport,    locale)}</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colCategory,  locale)}</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colPriority,  locale)}</th>
                <th className="text-left px-4 py-3">AI Urgency</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colStatus,    locale)}</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colCitizen,   locale)}</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colSubmitted, locale)}</th>
                <th className="text-left px-4 py-3">{t(tx.admin.colActions,   locale)}</th>
              </tr>
            </thead>
            <tbody>
              {reports.map(r => (
                <tr key={r.id} className={`table-row ${
                  needsAssignment(r) && r.priority_label === "critical" ? "bg-red-50/60"
                  : needsAssignment(r) ? "bg-orange-50/30" : ""
                }`}>
                  <td className="px-4 py-3">
                    <Link href={`/admin/reports/${r.id}`}
                      className="font-medium text-slate-900 hover:text-blue-700 transition-colors">
                      {r.title}
                    </Link>
                    {r.address && <p className="text-xs text-slate-400 mt-0.5">{r.address}</p>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.category.name}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <PriorityBadge priority={r.priority_label}/>
                      <ScorePill score={r.priority_score}/>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {r.ai_urgency_label ? (
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${
                        r.ai_urgency_label === "critical" ? "bg-red-100 text-red-800" :
                        r.ai_urgency_label === "high"     ? "bg-orange-100 text-orange-800" :
                        r.ai_urgency_label === "medium"   ? "bg-yellow-100 text-yellow-800" :
                        "bg-green-100 text-green-800"
                      }`}>
                        🤖 {r.ai_urgency_label}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={r.status}/></td>
                  <td className="px-4 py-3 text-slate-600 text-xs">{r.citizen.name}</td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap text-xs">{timeAgo(r.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      {needsAssignment(r) && (
                        <>
                          <button onClick={e => openAssignModal(e, r)}
                            className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium">
                            <UserCheck size={12}/> {t(tx.admin.assign, locale)}
                          </button>
                          <button onClick={e => handleAutoAssign(e, r.id)}
                            disabled={autoAssigning === r.id} title="Auto-assign"
                            className="text-xs px-2 py-1.5 border border-slate-200 hover:border-blue-300 rounded-lg text-slate-600 hover:text-blue-700">
                            <RefreshCw size={12} className={autoAssigning === r.id ? "animate-spin" : ""}/>
                          </button>
                        </>
                      )}
                      {r.assignment && (
                        <span className="text-xs text-green-700 font-medium flex items-center gap-1">
                          <UserCheck size={11}/> {r.assignment.team.name.split(" ").slice(0,2).join(" ")}
                        </span>
                      )}
                      <Link href={`/admin/reports/${r.id}`} className="text-xs text-slate-400 hover:text-slate-700 ml-1" title="View">
                        <ChevronRight size={14}/>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Assign modal */}
      {assignTarget && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onMouseDown={e => { if (e.target === e.currentTarget) setAssignTarget(null); }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900">{t(tx.admin.assignReport, locale)}</h3>
                <p className="text-sm text-slate-500 mt-0.5 line-clamp-1">{assignTarget.title}</p>
              </div>
              <button onClick={() => setAssignTarget(null)} className="text-slate-400 hover:text-slate-700">
                <X size={20}/>
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="label">{t(tx.admin.selectTeam, locale)} *</label>
                <select className="input" value={assignTeamId} onChange={e => setAssignTeamId(e.target.value)}>
                  <option value="">{t(tx.admin.chooseTeam, locale)}</option>
                  {teams.map(team => (
                    <option key={team.id} value={team.id} disabled={!team.available}>
                      {team.name} — {team.specialty || "General"}
                      {!team.available ? ` (${t(tx.admin.unavailable, locale)})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">{t(tx.admin.instructions, locale)}</label>
                <textarea className="input resize-none" rows={3}
                  placeholder={t(tx.admin.instrPlaceholder, locale)}
                  value={assignNotes} onChange={e => setAssignNotes(e.target.value)}/>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={handleManualAssign} disabled={assigning || !assignTeamId} className="btn-primary flex-1">
                  {assigning ? t(tx.admin.assigning, locale) : t(tx.admin.confirmAssign, locale)}
                </button>
                <button onClick={() => setAssignTarget(null)} className="btn-secondary">{t(tx.admin.cancel, locale)}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
