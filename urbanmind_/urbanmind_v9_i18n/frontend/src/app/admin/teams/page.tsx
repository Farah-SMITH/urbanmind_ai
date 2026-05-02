"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { teamsApi, reportsApi, getErrorMessage } from "@/lib/api";
import { Team, Report } from "@/types";
import { PageLoader, EmptyState } from "@/components/ui/States";
import { PriorityBadge } from "@/components/ui/Badges";
import {
  Users, Plus, CheckCircle, XCircle, Wrench, ChevronRight, UserCheck, X,
} from "lucide-react";

const SPECIALTIES = ["roads","electrical","drainage","sanitation","general"];
const SPECIALTY_LABELS: Record<string, string> = {
  roads:"Road Repair", electrical:"Electrical", drainage:"Drainage",
  sanitation:"Sanitation", general:"General",
};

export default function AdminTeamsPage() {
  const [teams,      setTeams]      = useState<Team[]>([]);
  const [unassigned, setUnassigned] = useState<Report[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string|null>(null);
  const [showForm,   setShowForm]   = useState(false);
  const [saving,     setSaving]     = useState(false);
  const [form, setForm] = useState({
    name:"", specialty:"", description:"",
    max_workload: 5, base_latitude:"", base_longitude:"",
  });

  // Quick-assign modal state
  const [assigningTeam,   setAssigningTeam]   = useState<Team|null>(null);
  const [assignReportId,  setAssignReportId]  = useState("");
  const [assignNotes,     setAssignNotes]     = useState("");
  const [assigning,       setAssigning]       = useState(false);

  const load = async () => {
    setError(null);
    try {
      // Load teams and unassigned reports independently so one failure
      // doesn't prevent the other from loading
      const [teamsData, reportsData] = await Promise.allSettled([
        teamsApi.list(),
        reportsApi.list({ limit: "100", order: "desc", sort_by: "priority_score" }),
      ]);

      if (teamsData.status === "fulfilled") {
        setTeams(teamsData.value);
      } else {
        setError(getErrorMessage(teamsData.reason, "Failed to load teams"));
      }

      if (reportsData.status === "fulfilled") {
        setUnassigned(
          reportsData.value.filter(
            (r: Report) => !r.assignment && ["submitted","under_review"].includes(r.status)
          )
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { toast.error("Team name is required"); return; }
    setSaving(true);
    try {
      await teamsApi.create({
        name:           form.name,
        specialty:      form.specialty || undefined,
        description:    form.description || undefined,
        max_workload:   Number(form.max_workload),
        base_latitude:  form.base_latitude  ? Number(form.base_latitude)  : undefined,
        base_longitude: form.base_longitude ? Number(form.base_longitude) : undefined,
      });
      toast.success("Team created!");
      setShowForm(false);
      setForm({ name:"", specialty:"", description:"", max_workload:5, base_latitude:"", base_longitude:"" });
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to create team"));
    } finally {
      setSaving(false);
    }
  };

  const toggleAvailability = async (team: Team) => {
    try {
      await teamsApi.update(team.id, { available: !team.available });
      toast.success(`${team.name} marked as ${!team.available ? "available" : "unavailable"}`);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to update team"));
    }
  };

  const openAssign = (team: Team) => {
    if (!team.available) { toast.error("Mark this team as available first"); return; }
    if (unassigned.length === 0) { toast("No unassigned reports right now"); return; }
    setAssigningTeam(team);
    setAssignReportId("");
    setAssignNotes("");
  };

  const handleAssign = async () => {
    if (!assigningTeam || !assignReportId) { toast.error("Select a report"); return; }
    setAssigning(true);
    try {
      await teamsApi.assign({ report_id: assignReportId, team_id: assigningTeam.id, notes: assignNotes });
      toast.success(`Report assigned to ${assigningTeam.name}`);
      setAssigningTeam(null);
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, "Assignment failed"));
    } finally {
      setAssigning(false);
    }
  };

  if (loading) return <div className="p-6"><PageLoader /></div>;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Maintenance Teams</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {teams.length} teams · {unassigned.length} reports awaiting assignment
          </p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary flex items-center gap-2">
          <Plus size={16}/> Add Team
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="card p-4 bg-red-50 border-red-200 text-red-700 text-sm flex items-start gap-2">
          <span className="font-semibold">Error:</span> {error}
          <button onClick={load} className="ml-auto underline hover:no-underline flex-shrink-0">Retry</button>
        </div>
      )}

      {/* Unassigned reports banner */}
      {unassigned.length > 0 && (
        <div className="card p-4 border-orange-200 bg-orange-50">
          <p className="text-sm font-semibold text-orange-800 mb-2">
            ⚠️ {unassigned.length} report{unassigned.length !== 1 ? "s" : ""} awaiting assignment
          </p>
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {unassigned.slice(0, 5).map(r => (
              <div key={r.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PriorityBadge priority={r.priority_label}/>
                  <span className="text-sm font-medium text-slate-800 truncate">{r.title}</span>
                </div>
                <Link href={`/admin/reports/${r.id}`}
                  className="text-xs text-blue-600 hover:underline flex items-center gap-0.5 flex-shrink-0 ml-2">
                  Assign <ChevronRight size={12}/>
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">New Team</h3>
          <form onSubmit={handleCreate} className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Team Name *</label>
              <input className="input" value={form.name} required
                placeholder="e.g. Road Repair Unit A"
                onChange={e => setForm({...form, name:e.target.value})}/>
            </div>
            <div>
              <label className="label">Specialty</label>
              <select className="input" value={form.specialty}
                onChange={e => setForm({...form, specialty:e.target.value})}>
                <option value="">General</option>
                {SPECIALTIES.filter(s => s !== "general").map(s => (
                  <option key={s} value={s}>{SPECIALTY_LABELS[s]}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="label">Description</label>
              <input className="input" placeholder="What does this team specialise in?"
                value={form.description} onChange={e => setForm({...form, description:e.target.value})}/>
            </div>
            <div>
              <label className="label">Max Concurrent Tasks</label>
              <input className="input" type="number" min={1} max={20} value={form.max_workload}
                onChange={e => setForm({...form, max_workload:Number(e.target.value)})}/>
            </div>
            <div>
              <label className="label">Base Location (lat, lng — optional)</label>
              <div className="flex gap-2">
                <input className="input" placeholder="34.052" value={form.base_latitude}
                  onChange={e => setForm({...form, base_latitude:e.target.value})}/>
                <input className="input" placeholder="-118.243" value={form.base_longitude}
                  onChange={e => setForm({...form, base_longitude:e.target.value})}/>
              </div>
            </div>
            <div className="col-span-2 flex gap-3">
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Creating…" : "Create Team"}
              </button>
              <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Teams grid */}
      {teams.length === 0 && !error ? (
        <EmptyState icon={Users} title="No teams yet" description="Add your first maintenance team."/>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {teams.map(team => (
            <div key={team.id} className={`card p-5 ${!team.available ? "opacity-70" : ""}`}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    team.available ? "bg-blue-50" : "bg-slate-100"
                  }`}>
                    <Wrench size={18} className={team.available ? "text-blue-600" : "text-slate-400"}/>
                  </div>
                  <div>
                    <h3 className="font-semibold text-slate-900 text-sm">{team.name}</h3>
                    <p className="text-xs text-slate-500">
                      {team.specialty ? SPECIALTY_LABELS[team.specialty] || team.specialty : "General"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => toggleAvailability(team)}
                  className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full transition-colors ${
                    team.available
                      ? "bg-green-100 text-green-700 hover:bg-green-200"
                      : "bg-red-100 text-red-700 hover:bg-red-200"
                  }`}>
                  {team.available
                    ? <><CheckCircle size={11}/> Available</>
                    : <><XCircle size={11}/> Unavailable</>
                  }
                </button>
              </div>

              {team.description && (
                <p className="text-xs text-slate-500 mb-3">{team.description}</p>
              )}

              <div className="flex items-center justify-between text-xs text-slate-500 mb-4">
                <span>Max tasks: <span className="font-semibold text-slate-700">{team.max_workload}</span></span>
                {team.base_latitude && (
                  <span className="font-mono text-slate-400">
                    {team.base_latitude.toFixed(2)}, {team.base_longitude?.toFixed(2)}
                  </span>
                )}
              </div>

              <button
                onClick={() => openAssign(team)}
                disabled={!team.available || unassigned.length === 0}
                className={`w-full flex items-center justify-center gap-1.5 text-sm py-2 rounded-lg transition-colors font-medium ${
                  team.available && unassigned.length > 0
                    ? "bg-blue-600 hover:bg-blue-700 text-white"
                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
                }`}>
                <UserCheck size={14}/>
                {!team.available ? "Team unavailable" :
                 unassigned.length === 0 ? "No reports to assign" :
                 "Assign a Report"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Quick-assign modal */}
      {assigningTeam && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
          onMouseDown={e => { if (e.target === e.currentTarget) setAssigningTeam(null); }}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900">Assign Report to Team</h3>
                <p className="text-sm text-slate-500 mt-0.5">
                  Team: <span className="font-medium text-blue-700">{assigningTeam.name}</span>
                </p>
              </div>
              <button onClick={() => setAssigningTeam(null)} className="text-slate-400 hover:text-slate-700">
                <X size={20}/>
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="label">Select Report *</label>
                <select className="input" value={assignReportId}
                  onChange={e => setAssignReportId(e.target.value)}>
                  <option value="">Choose a report…</option>
                  {unassigned.map(r => (
                    <option key={r.id} value={r.id}>
                      [{r.priority_label.toUpperCase()}] {r.title}{r.borough ? ` — ${r.borough}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Instructions for Team (optional)</label>
                <textarea className="input resize-none" rows={3}
                  placeholder="Access details, urgency notes, tools needed…"
                  value={assignNotes} onChange={e => setAssignNotes(e.target.value)}/>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={handleAssign} disabled={assigning || !assignReportId}
                  className="btn-primary flex-1">
                  {assigning ? "Assigning…" : "Confirm Assignment"}
                </button>
                <button onClick={() => setAssigningTeam(null)} className="btn-secondary">Cancel</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
