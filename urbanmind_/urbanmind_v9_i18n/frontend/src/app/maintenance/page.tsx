"use client";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { teamsApi, getErrorMessage, getPhotoUrl } from "@/lib/api";
import { Assignment, AssignmentStatus } from "@/types";
import { PriorityBadge } from "@/components/ui/Badges";
import { PageLoader, EmptyState } from "@/components/ui/States";
import { fmtDateTime } from "@/lib/utils";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import {
  Wrench, Clock, CheckCircle, PlayCircle, MapPin,
  AlertTriangle, FileText, ChevronDown, ChevronUp, ImageIcon,
} from "lucide-react";

const STATUS_STYLE: Record<AssignmentStatus, string> = {
  assigned:    "bg-blue-100 text-blue-800 border border-blue-200",
  in_progress: "bg-purple-100 text-purple-800 border border-purple-200",
  done:        "bg-green-100 text-green-800 border border-green-200",
  rejected:    "bg-red-100 text-red-800 border border-red-200",
};

type FilterKey = "active" | "done" | "all";

export default function MaintenancePage() {
  const [tasks,      setTasks]      = useState<Assignment[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [filter,     setFilter]     = useState<FilterKey>("active");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [noteMap,    setNoteMap]    = useState<Record<string, string>>({});
  const { locale } = useLang();

  const load = () =>
    teamsApi.myTasks()
      .then(setTasks)
      .catch(() => toast.error(t(tx.maintenance.loadFailed, locale)))
      .finally(() => setLoading(false));

  useEffect(() => { load(); }, []); // eslint-disable-line

  const updateTask = async (assignmentId: string, newStatus: AssignmentStatus) => {
    setUpdatingId(assignmentId);
    try {
      await teamsApi.updateTask(assignmentId, {
        status:         newStatus,
        progress_notes: noteMap[assignmentId] || undefined,
      });
      const msg =
        newStatus === "done"        ? t(tx.maintenance.markedComplete, locale) :
        newStatus === "in_progress" ? t(tx.maintenance.workStarted,    locale) :
                                      t(tx.maintenance.updated,        locale);
      toast.success(msg);
      await load();
      setNoteMap(prev => { const n = { ...prev }; delete n[assignmentId]; return n; });
    } catch (err) {
      toast.error(getErrorMessage(err, t(tx.maintenance.updateFailed, locale)));
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered =
    filter === "active" ? tasks.filter(task => task.status !== "done" && task.status !== "rejected")
    : filter === "done" ? tasks.filter(task => task.status === "done")
    : tasks;

  const counts = {
    active: tasks.filter(task => task.status !== "done" && task.status !== "rejected").length,
    done:   tasks.filter(task => task.status === "done").length,
    all:    tasks.length,
  };

  const filterButtons: { key: FilterKey; label: string }[] = [
    { key: "active", label: t(tx.maintenance.active, locale) },
    { key: "done",   label: t(tx.maintenance.done,   locale) },
    { key: "all",    label: t(tx.maintenance.all,    locale) },
  ];

  return (
    <div className="p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t(tx.maintenance.myTasks, locale)}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t(tx.maintenance.subtitle, locale)}</p>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {filterButtons.map(fb => (
          <button key={fb.key} onClick={() => setFilter(fb.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filter === fb.key
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}>
            {fb.label} ({counts[fb.key]})
          </button>
        ))}
      </div>

      {loading ? <PageLoader/> : filtered.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title={t(tx.maintenance.noTasks, locale)}
          description={t(tx.maintenance.noTasksDesc, locale)}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map(task => {
            const report     = task.report;
            const isUpdating = updatingId === task.id;
            const expanded   = expandedId === task.id;

            const statusLabel = tx.assignStatus[task.status as keyof typeof tx.assignStatus]
              ? t(tx.assignStatus[task.status as keyof typeof tx.assignStatus], locale)
              : task.status;

            // Only show action buttons when the task has an assignment in an actionable state.
            // Tasks without a valid assignment_id never appear here (endpoint queries assignments
            // table directly), satisfying requirement 7.
            const canStart    = task.status === "assigned";
            const canComplete = task.status === "in_progress";
            const canReject   = task.status === "assigned" || task.status === "in_progress";
            const hasActions  = canStart || canComplete || canReject;

            return (
              <div key={task.id} className="card overflow-hidden">

                {/* ── Card header — always visible ──────────────────────── */}
                <div className="p-4 space-y-3">

                  {/* Row 1: status + priority + expand toggle */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                          STATUS_STYLE[task.status] ?? "bg-slate-100 text-slate-600"
                        }`}>
                          {statusLabel}
                        </span>
                        {report && <PriorityBadge priority={report.priority_label}/>}
                      </div>
                      <h3 className="font-semibold text-slate-900 truncate">
                        {report?.title ?? `Task #${task.id.slice(0, 8)}`}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                        <Clock size={11}/>
                        {t(tx.maintenance.assigned, locale)}: {fmtDateTime(task.assigned_at)}
                      </p>
                    </div>
                    <button
                      onClick={() => setExpandedId(expanded ? null : task.id)}
                      className="text-slate-400 hover:text-slate-600 flex-shrink-0 mt-0.5 p-1"
                      aria-label={expanded ? "Collapse details" : "Expand details"}
                      title={expanded ? "Hide details" : "Show details"}
                    >
                      {expanded ? <ChevronUp size={18}/> : <ChevronDown size={18}/>}
                    </button>
                  </div>

                  {/* ── Action buttons — ALWAYS VISIBLE for active tasks ── */}
                  {/* Shown directly on the card face, no expand needed */}
                  {hasActions && (
                    <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">

                      {/* "Start Work" — task is assigned, not yet started */}
                      {canStart && (
                        <button
                          onClick={() => updateTask(task.id, "in_progress")}
                          disabled={isUpdating}
                          className="btn-primary flex items-center gap-1.5 text-sm py-2 px-4 disabled:opacity-50"
                        >
                          {isUpdating
                            ? <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>
                            : <PlayCircle size={15}/>
                          }
                          {t(tx.maintenance.startWork, locale)}
                        </button>
                      )}

                      {/* "Mark Complete" — task is in progress */}
                      {canComplete && (
                        <button
                          onClick={() => updateTask(task.id, "done")}
                          disabled={isUpdating}
                          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-medium disabled:opacity-50"
                        >
                          {isUpdating
                            ? <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"/>
                            : <CheckCircle size={15}/>
                          }
                          {t(tx.maintenance.markDone, locale)}
                        </button>
                      )}

                      {/* "Reject" — can reject when assigned or in-progress */}
                      {canReject && (
                        <button
                          onClick={() => updateTask(task.id, "rejected")}
                          disabled={isUpdating}
                          className="px-3 py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 text-sm font-medium disabled:opacity-50"
                        >
                          <AlertTriangle size={13} className="inline mr-1"/>
                          {t(tx.maintenance.reject, locale)}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Completed / rejected tasks — no actions, just a note */}
                  {!hasActions && task.status === "done" && (
                    <p className="text-xs text-green-600 font-medium pt-1 border-t border-slate-100">
                      ✓ Task completed
                    </p>
                  )}
                  {!hasActions && task.status === "rejected" && (
                    <p className="text-xs text-red-500 italic pt-1 border-t border-slate-100">
                      Task rejected
                    </p>
                  )}
                </div>

                {/* ── Expanded details — address, notes, description, photo ── */}
                {expanded && (
                  <div className="border-t border-slate-200 p-4 space-y-4 bg-slate-50/60">

                    {/* Photo */}
                    {report?.photo_url && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 flex items-center gap-1">
                          <ImageIcon size={11}/> Report Photo
                        </p>
                        <img
                          src={getPhotoUrl(report.photo_url) ?? ""}
                          alt="Report photo"
                          className="w-full max-h-52 object-cover rounded-lg border border-slate-200"
                          onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
                        />
                      </div>
                    )}

                    {/* Address */}
                    {report?.address && (
                      <div className="flex items-start gap-2 text-sm text-slate-600">
                        <MapPin size={14} className="mt-0.5 text-slate-400 flex-shrink-0"/>
                        <span>
                          {report.address}
                          {report.borough ? ` — ${report.borough}` : ""}
                        </span>
                      </div>
                    )}

                    {/* Admin notes */}
                    {task.notes && (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                        <p className="text-xs font-semibold text-amber-700 mb-1 uppercase tracking-wide">
                          {t(tx.maintenance.adminNotes, locale)}
                        </p>
                        <p className="text-sm text-amber-900">{task.notes}</p>
                      </div>
                    )}

                    {/* Report description */}
                    {report?.description && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500 mb-1 uppercase tracking-wide flex items-center gap-1">
                          <FileText size={11}/> Details
                        </p>
                        <p className="text-sm text-slate-700">{report.description}</p>
                      </div>
                    )}

                    {/* Progress notes — only while task is active */}
                    {hasActions && (
                      <div>
                        <label className="label">
                          {t(tx.maintenance.progressNotes, locale).replace("…", "")}
                        </label>
                        <textarea
                          className="input resize-none text-sm"
                          rows={2}
                          placeholder={t(tx.maintenance.progressNotes, locale)}
                          value={noteMap[task.id] ?? task.progress_notes ?? ""}
                          onChange={e =>
                            setNoteMap(prev => ({ ...prev, [task.id]: e.target.value }))
                          }
                        />
                        <p className="text-xs text-slate-400 mt-1">
                          Notes are saved when you click Start Work or Mark Complete.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
