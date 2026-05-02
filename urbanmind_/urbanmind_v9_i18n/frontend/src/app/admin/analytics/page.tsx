"use client";
import { useEffect, useState } from "react";
import { analyticsApi } from "@/lib/api";
import { PageLoader } from "@/components/ui/States";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, Cell,
} from "recharts";
import {
  AlertTriangle, Clock, TrendingUp, FileText,
  CheckCircle, Users, Star, ThumbsUp, Wrench, MapPin,
} from "lucide-react";

const STATUS_LABELS: Record<string, string> = {
  submitted: "Submitted", under_review: "Under Review", assigned: "Assigned",
  in_progress: "In Progress", resolved: "Resolved", closed: "Closed",
};
const STATUS_COLORS: Record<string, string> = {
  submitted: "#94a3b8", under_review: "#f59e0b", assigned: "#3b82f6",
  in_progress: "#8b5cf6", resolved: "#22c55e", closed: "#64748b",
};
const PRIORITY_COLORS: Record<string, string> = {
  critical: "#ef4444", high: "#f97316", medium: "#eab308", low: "#22c55e",
};
const CAT_COLORS = ["#3b82f6","#8b5cf6","#f59e0b","#22c55e","#ef4444","#64748b"];

function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: any; label: string; value: string | number; sub?: string; color: string;
}) {
  return (
    <div className="card p-4 flex items-start gap-3">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0">
        <p className="text-xl font-bold text-slate-900 leading-none mt-0.5">{value}</p>
        <p className="text-xs text-slate-500 mt-1">{label}</p>
        {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function StarDisplay({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(n => (
        <svg key={n} width="14" height="14" viewBox="0 0 24 24" fill={n <= Math.round(rating) ? "#f59e0b" : "#e2e8f0"}>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
        </svg>
      ))}
    </div>
  );
}

const BarLabel = ({ x, y, width, value }: any) =>
  value > 0 ? (
    <text x={x + width / 2} y={y - 4} fill="#64748b" fontSize={11} textAnchor="middle">{value}</text>
  ) : null;

function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 shadow-md text-sm">
      <p className="font-medium text-slate-800 mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.fill || p.stroke || "#64748b" }}>
          {p.name ?? p.dataKey}: <b>{p.value}</b>
        </p>
      ))}
    </div>
  );
}

export default function AdminAnalyticsPage() {
  const [summary,       setSummary]       = useState<any>(null);
  const [byCategory,    setByCategory]    = useState<any[]>([]);
  const [byStatus,      setByStatus]      = useState<any[]>([]);
  const [byPriority,    setByPriority]    = useState<any[]>([]);
  const [byDistrict,    setByDistrict]    = useState<any[]>([]);
  const [teamPerf,      setTeamPerf]      = useState<any[]>([]);
  const [teamWorkload,  setTeamWorkload]  = useState<any[]>([]);
  const [teamSat,       setTeamSat]       = useState<any[]>([]);
  const [slaBreaches,   setSlaBreaches]   = useState<any[]>([]);
  const [overTime,      setOverTime]      = useState<any[]>([]);
  const [satStats,      setSatStats]      = useState<any>(null);
  const [topComplaints, setTopComplaints] = useState<any[]>([]);
  const [loading,       setLoading]       = useState(true);

  useEffect(() => {
    Promise.allSettled([
      analyticsApi.summary(),
      analyticsApi.byCategory(),
      analyticsApi.byStatus(),
      analyticsApi.byPriority(),
      analyticsApi.byDistrict(),
      analyticsApi.teamPerf(),
      analyticsApi.teamWorkload(),
      analyticsApi.slaBreaches(),
      analyticsApi.overTime(30),
      analyticsApi.satisfaction(),
      analyticsApi.teamSatisfaction(),
      analyticsApi.topComplaints(5),
    ]).then(([s, bc, bs, bp, bd, tp, tw, sla, ot, sat, tsat, tc]) => {
      const val = (r: PromiseSettledResult<any>, fallback: any) =>
        r.status === "fulfilled" ? r.value : fallback;
      const summary = val(s, null);
      setSummary(summary);
      setByCategory(val(bc, []));
      const bsVal = val(bs, {});
      setByStatus(
        Object.entries(bsVal as Record<string,number>)
          .map(([key, count]) => ({ name: STATUS_LABELS[key] ?? key, key, count }))
          .sort((a,b) => b.count - a.count)
      );
      const bpVal = val(bp, {});
      setByPriority(
        ["critical","high","medium","low"]
          .map(key => ({ name: key.charAt(0).toUpperCase()+key.slice(1), key, count: (bpVal as any)[key] ?? 0 }))
          .filter(x => x.count > 0)
      );
      setByDistrict(val(bd, []));
      setTeamPerf(val(tp, []));
      setTeamWorkload(val(tw, []));
      setSlaBreaches(val(sla, []));
      setOverTime(val(ot, []));
      setSatStats(val(sat, null));
      setTeamSat(val(tsat, []));
      setTopComplaints(val(tc, []));
    }).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-6"><PageLoader /></div>;

  const total = summary?.total_reports ?? 1;

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Analytics</h1>
        <p className="text-sm text-slate-500 mt-0.5">City infrastructure performance overview</p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
        <StatCard icon={FileText}      label="Total Reports"    value={summary?.total_reports ?? 0}  color="bg-slate-100 text-slate-600" />
        <StatCard icon={AlertTriangle} label="Open Issues"      value={summary?.open_reports ?? 0}   color="bg-orange-100 text-orange-600" />
        <StatCard icon={CheckCircle}   label="Resolved Today"   value={summary?.resolved_today ?? 0} color="bg-green-100 text-green-600" />
        <StatCard icon={Clock}         label="Avg Response"     value={`${summary?.avg_response_hours ?? "—"}h`} sub="report → assigned" color="bg-blue-100 text-blue-600" />
        <StatCard icon={Star}          label="Avg Rating"
          value={summary?.avg_citizen_rating > 0 ? `${summary.avg_citizen_rating.toFixed(1)}/5` : "—"}
          sub={`${summary?.total_feedback ?? 0} reviews`}
          color="bg-amber-100 text-amber-600" />
      </div>

      {/* SLA breaches */}
      {slaBreaches.length > 0 && (
        <div className="card border-red-200 overflow-hidden">
          <div className="px-5 py-3 bg-red-50 border-b border-red-200 flex items-center gap-2">
            <AlertTriangle size={15} className="text-red-600" />
            <h3 className="font-semibold text-red-800">SLA Breaches — {slaBreaches.length} overdue</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-red-100 bg-red-50/50 text-xs font-semibold text-red-700 uppercase tracking-wider">
                  <th className="text-left px-4 py-2.5">Report</th>
                  <th className="text-left px-4 py-2.5">Category</th>
                  <th className="text-left px-4 py-2.5">Status</th>
                  <th className="text-right px-4 py-2.5">SLA</th>
                  <th className="text-right px-4 py-2.5">Overdue by</th>
                </tr>
              </thead>
              <tbody>
                {slaBreaches.map(b => (
                  <tr key={b.report_id} className="border-b border-red-50 hover:bg-red-50/40">
                    <td className="px-4 py-2.5">
                      <a href={`/admin/reports/${b.report_id}`} className="font-medium text-red-700 hover:underline">{b.title}</a>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{b.category}</td>
                    <td className="px-4 py-2.5 text-slate-600">{STATUS_LABELS[b.status] ?? b.status}</td>
                    <td className="px-4 py-2.5 text-right text-slate-500">{b.sla_hours}h</td>
                    <td className="px-4 py-2.5 text-right font-bold text-red-600">+{b.overdue_by}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Charts row 1 — category + status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Reports by Category</h3>
          {byCategory.length === 0
            ? <p className="text-sm text-slate-400 text-center py-10">No data yet</p>
            : <ResponsiveContainer width="100%" height={240}>
                <BarChart data={byCategory} margin={{ top: 20, right: 16, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} width={24} />
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: "#f8fafc" }} />
                  <Bar dataKey="count" radius={[6,6,0,0]} label={<BarLabel />} maxBarSize={60}>
                    {byCategory.map((_: any, i: number) => <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
          }
        </div>

        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Reports by Status</h3>
          {byStatus.length === 0
            ? <p className="text-sm text-slate-400 text-center py-10">No data yet</p>
            : <div className="space-y-3 mt-2">
                {byStatus.map(s => {
                  const pct = Math.round((s.count / total) * 100);
                  return (
                    <div key={s.key}>
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-sm text-slate-700">{s.name}</span>
                        <span className="text-sm font-semibold text-slate-900">
                          {s.count} <span className="text-xs font-normal text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all"
                          style={{ width: `${Math.max(2, pct)}%`, backgroundColor: STATUS_COLORS[s.key] ?? "#94a3b8" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
          }
        </div>
      </div>

      {/* Reports over time */}
      <div className="card p-5">
        <h3 className="font-semibold text-slate-800 mb-4">Reports Submitted — Last 30 Days</h3>
        {overTime.length === 0
          ? <p className="text-sm text-slate-400 text-center py-10">No data for this period</p>
          : <ResponsiveContainer width="100%" height={200}>
              <LineChart data={overTime} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false}
                  tickFormatter={d => d.slice(5)} />
                <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} allowDecimals={false} width={24} />
                <Tooltip content={<CustomTooltip />} labelFormatter={d => `Date: ${d}`} />
                <Line type="monotone" dataKey="count" stroke="#3b82f6" strokeWidth={2} dot={false}
                  activeDot={{ r: 4, fill: "#3b82f6" }} />
              </LineChart>
            </ResponsiveContainer>
        }
      </div>

      {/* Priority + District */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Priority Breakdown</h3>
          {byPriority.length === 0
            ? <p className="text-sm text-slate-400 text-center py-10">No data yet</p>
            : <div className="space-y-4">
                {byPriority.map(p => {
                  const pct = Math.round((p.count / total) * 100);
                  return (
                    <div key={p.key}>
                      <div className="flex justify-between items-center mb-1.5">
                        <span className="text-sm font-semibold" style={{ color: PRIORITY_COLORS[p.key] }}>{p.name}</span>
                        <span className="text-sm text-slate-700">
                          {p.count} <span className="text-xs text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all"
                          style={{ width: `${Math.max(2, pct)}%`, backgroundColor: PRIORITY_COLORS[p.key] }} />
                      </div>
                    </div>
                  );
                })}
              </div>
          }
        </div>

        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4 flex items-center gap-2">
            <MapPin size={15} className="text-slate-500" /> Reports by District
          </h3>
          {byDistrict.length === 0
            ? <p className="text-sm text-slate-400 text-center py-10">No district data yet</p>
            : <div className="space-y-2">
                {byDistrict.slice(0, 6).map((d, i) => {
                  const pct = Math.round((d.count / Math.max(...byDistrict.map((x:any) => x.count))) * 100);
                  return (
                    <div key={d.district} className="flex items-center gap-3">
                      <span className="text-xs text-slate-400 w-4 text-right">{i+1}</span>
                      <span className="text-sm text-slate-700 w-24 flex-shrink-0 truncate">{d.district}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-purple-500"
                          style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-sm font-semibold text-slate-900 w-6 text-right">{d.count}</span>
                    </div>
                  );
                })}
              </div>
          }
        </div>
      </div>

      {/* ── Citizen Satisfaction Section ────────────────────────────── */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Star size={18} className="text-amber-500" /> Citizen Satisfaction
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Satisfaction KPIs */}
          <div className="card p-5 space-y-4">
            <h3 className="font-semibold text-slate-800">Overall Ratings</h3>
            {!satStats || satStats.total_feedback === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No feedback submitted yet</p>
            ) : (
              <>
                <div className="text-center py-2">
                  <p className="text-4xl font-bold text-slate-900">{satStats.avg_rating.toFixed(1)}</p>
                  <StarDisplay rating={satStats.avg_rating} />
                  <p className="text-xs text-slate-500 mt-2">{satStats.total_feedback} reviews</p>
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-1 text-green-700"><ThumbsUp size={13} /> Satisfied</span>
                    <span className="font-semibold">{satStats.satisfaction_pct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-green-500 rounded-full"
                      style={{ width: `${satStats.satisfaction_pct}%` }} />
                  </div>
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>{satStats.satisfied_count} satisfied</span>
                    <span>{satStats.unsatisfied_count} not satisfied</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Team satisfaction */}
          <div className="card p-5">
            <h3 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
              <Wrench size={15} className="text-slate-500" /> By Team
            </h3>
            {teamSat.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No team feedback yet</p>
            ) : (
              <div className="space-y-3">
                {teamSat.map(t => (
                  <div key={t.team}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-medium text-slate-800 truncate max-w-[120px]">{t.team}</span>
                      <div className="flex items-center gap-1.5">
                        <StarDisplay rating={t.avg_rating} />
                        <span className="text-xs text-slate-500">{t.avg_rating.toFixed(1)}</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-400">
                      {t.feedback_count} review{t.feedback_count !== 1 ? "s" : ""} · {t.satisfaction_pct}% satisfied
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top complaints */}
          <div className="card p-5">
            <h3 className="font-semibold text-slate-800 mb-3">Top Complaint Categories</h3>
            {topComplaints.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No data yet</p>
            ) : (
              <div className="space-y-3">
                {topComplaints.map((c, i) => (
                  <div key={c.category} className="flex items-center gap-3">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                      i === 0 ? "bg-red-100 text-red-700" :
                      i === 1 ? "bg-orange-100 text-orange-700" :
                      "bg-slate-100 text-slate-600"
                    }`}>{i+1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{c.category}</p>
                      <div className="h-1.5 bg-slate-100 rounded-full mt-1 overflow-hidden">
                        <div className="h-full rounded-full bg-blue-500"
                          style={{ width: `${Math.round((c.count / (topComplaints[0]?.count || 1)) * 100)}%` }} />
                      </div>
                    </div>
                    <span className="text-sm font-bold text-slate-900">{c.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Team Performance & Workload ──────────────────────────────── */}
      <div>
        <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
          <Users size={18} className="text-slate-600" /> Team Performance & Workload
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">

          {/* Performance table */}
          <div className="card p-5">
            <h3 className="font-semibold text-slate-800 mb-4">Resolution Performance</h3>
            {teamPerf.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No assignment data yet</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="text-left pb-2">Team</th>
                    <th className="text-right pb-2">Done</th>
                    <th className="text-right pb-2">Rate</th>
                    <th className="text-right pb-2">Avg hrs</th>
                  </tr>
                </thead>
                <tbody>
                  {teamPerf.map(t => {
                    const rate = t.total_assigned > 0 ? Math.round((t.completed / t.total_assigned) * 100) : 0;
                    return (
                      <tr key={t.team} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 font-medium text-slate-900 max-w-[110px] truncate">{t.team}</td>
                        <td className="py-2.5 text-right text-slate-600">{t.completed}/{t.total_assigned}</td>
                        <td className="py-2.5 text-right">
                          <span className={`font-semibold ${rate>=80?"text-green-600":rate>=50?"text-yellow-600":"text-red-600"}`}>
                            {rate}%
                          </span>
                        </td>
                        <td className="py-2.5 text-right text-slate-500">
                          {t.avg_resolution_hours > 0 ? `${t.avg_resolution_hours}h` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Workload gauge */}
          <div className="card p-5">
            <h3 className="font-semibold text-slate-800 mb-4">Current Workload</h3>
            {teamWorkload.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">No teams yet</p>
            ) : (
              <div className="space-y-4">
                {teamWorkload.map(t => {
                  const pct = Math.min(t.utilization_pct, 100);
                  const barColor = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-orange-500" : pct >= 40 ? "bg-yellow-500" : "bg-green-500";
                  return (
                    <div key={t.team}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium text-slate-800 truncate max-w-[140px]">{t.team}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-500">{t.active_tasks}/{t.max_workload} tasks</span>
                          <span className={`w-2 h-2 rounded-full ${t.available ? "bg-green-500" : "bg-red-400"}`} />
                        </div>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.max(2, pct)}%` }} />
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{pct.toFixed(0)}% utilized</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
