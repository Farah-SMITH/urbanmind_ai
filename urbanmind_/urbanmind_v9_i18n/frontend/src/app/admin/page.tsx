"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { analyticsApi, reportsApi, weatherApi, getErrorMessage } from "@/lib/api";
import { DashboardSummary, Report, CityRiskSummary } from "@/types";
import { StatusBadge, PriorityBadge } from "@/components/ui/Badges";
import { PageLoader } from "@/components/ui/States";
import { timeAgo } from "@/lib/utils";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import {
  FileText, AlertTriangle, CheckCircle, Clock,
  TrendingUp, ArrowRight, Star, CloudRain,
} from "lucide-react";

const RISK_COLORS = {
  low:      "bg-emerald-50 border-emerald-200 text-emerald-800",
  moderate: "bg-amber-50 border-amber-200 text-amber-800",
  high:     "bg-orange-50 border-orange-200 text-orange-800",
  critical: "bg-red-50 border-red-200 text-red-800",
};

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {[1,2,3,4,5].map(n => (
        <svg key={n} width="12" height="12" viewBox="0 0 24 24"
          fill={n <= Math.round(rating) ? "#f59e0b" : "#e2e8f0"}>
          <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
        </svg>
      ))}
    </span>
  );
}

export default function AdminDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [recent,  setRecent]  = useState<Report[]>([]);
  const [risk,    setRisk]    = useState<CityRiskSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const { locale } = useLang();

  useEffect(() => {
    Promise.allSettled([
      analyticsApi.summary(),
      reportsApi.list({ limit: "5", sort_by: "created_at", order: "desc" }),
      weatherApi.riskSummary(),
    ]).then(([s, r, w]) => {
      if (s.status === "fulfilled") setSummary(s.value);
      if (r.status === "fulfilled") setRecent(r.value);
      if (w.status === "fulfilled") setRisk(w.value);
      if (s.status === "rejected" && r.status === "rejected")
        setError(getErrorMessage(s.reason, t(tx.admin.loadFailed, locale)));
    }).finally(() => setLoading(false));
  }, []); // eslint-disable-line

  if (loading) return <div className="p-6"><PageLoader /></div>;

  const cityRisk   = risk?.citywide_risk ?? "low";
  const hasWeather = risk && risk.active_forecasts > 0 && cityRisk !== "low";

  const stats = [
    { label: t(tx.admin.totalReports,  locale), value: summary?.total_reports    ?? 0, icon: FileText,      color: "text-blue-600 bg-blue-50"   },
    { label: t(tx.admin.openIssues,    locale), value: summary?.open_reports     ?? 0, icon: AlertTriangle, color: "text-orange-600 bg-orange-50" },
    { label: t(tx.admin.critical,      locale), value: summary?.critical_reports ?? 0, icon: AlertTriangle, color: "text-red-600 bg-red-50"      },
    { label: t(tx.admin.resolvedToday, locale), value: summary?.resolved_today   ?? 0, icon: CheckCircle,   color: "text-green-600 bg-green-50"  },
  ];

  const quickLinks = [
    { label: t(tx.nav.allReports,  locale), href: "/admin/reports",   icon: "📋", desc: t(tx.admin.reviewAssign, locale) },
    { label: t(tx.nav.teams,       locale), href: "/admin/teams",     icon: "👥", desc: t(tx.admin.manageTeams, locale) },
    { label: t(tx.nav.mapView,     locale), href: "/admin/map",       icon: "🗺️", desc: t(tx.admin.issueLocations, locale) },
    { label: t(tx.nav.weatherRisk, locale), href: "/admin/weather",   icon: "🌧️", desc: t(tx.admin.riskPlanning, locale) },
    { label: t(tx.nav.analytics,   locale), href: "/admin/analytics", icon: "📊", desc: t(tx.admin.performance, locale) },
  ];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t(tx.admin.dashboard, locale)}</h1>
        <p className="text-sm text-slate-500 mt-0.5">{t(tx.admin.overview, locale)}</p>
      </div>

      {error && <div className="card p-4 bg-red-50 border-red-200 text-sm text-red-700">{error}</div>}

      {/* Weather alert banner */}
      {hasWeather && (
        <Link href="/admin/weather">
          <div className={`card p-4 border-2 cursor-pointer hover:shadow-md transition-shadow ${RISK_COLORS[cityRisk as keyof typeof RISK_COLORS]}`}>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CloudRain size={20} className="flex-shrink-0"/>
                <div>
                  <p className="font-bold text-sm">
                    {t(tx.admin.weatherAlert, locale)} — {cityRisk.charAt(0).toUpperCase() + cityRisk.slice(1)}
                  </p>
                  <p className="text-xs mt-0.5 opacity-80">
                    {risk?.active_forecasts} {(risk?.active_forecasts ?? 0) > 1 ? t(tx.admin.activeForecasts, locale) : t(tx.admin.activeForecast, locale)}
                    {risk?.highest_risk_district && <> · {t(tx.admin.highestRisk, locale)}: {risk.highest_risk_district}</>}
                    {risk?.specialties_on_alert?.length ? <> · {t(tx.admin.teamsAlert, locale)}: {risk.specialties_on_alert.join(", ")}</> : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-sm font-medium flex-shrink-0">
                {t(tx.admin.viewDetails, locale)} <ArrowRight size={14}/>
              </div>
            </div>
          </div>
        </Link>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(s => (
          <div key={s.label} className="stat-card">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${s.color} mb-2`}>
              <s.icon size={18}/>
            </div>
            <p className="text-2xl font-bold text-slate-900">{s.value}</p>
            <p className="text-sm text-slate-500">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="card p-4 flex items-center gap-4">
          <div className="w-10 h-10 bg-purple-50 rounded-xl flex items-center justify-center">
            <Clock size={18} className="text-purple-600"/>
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900">{summary?.avg_response_hours ?? "—"}{t(tx.common.h, locale)}</p>
            <p className="text-sm text-slate-500">{t(tx.admin.avgResponse, locale)}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-4">
          <div className="w-10 h-10 bg-teal-50 rounded-xl flex items-center justify-center">
            <TrendingUp size={18} className="text-teal-600"/>
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900">{summary?.avg_resolution_hours ?? "—"}{t(tx.common.h, locale)}</p>
            <p className="text-sm text-slate-500">{t(tx.admin.avgResolution, locale)}</p>
          </div>
        </div>
        <div className="card p-4 flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center">
            <Star size={18} className="text-amber-500"/>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-xl font-bold text-slate-900">
                {(summary?.avg_citizen_rating ?? 0) > 0 ? summary!.avg_citizen_rating.toFixed(1) : "—"}
              </p>
              {(summary?.avg_citizen_rating ?? 0) > 0 && <StarRow rating={summary!.avg_citizen_rating}/>}
            </div>
            <p className="text-sm text-slate-500">
              {t(tx.admin.citizenRating, locale)}{summary?.total_feedback
                ? ` (${summary.total_feedback} ${t(tx.admin.reviews, locale)})`
                : ` — ${t(tx.admin.noFeedback, locale)}`}
            </p>
          </div>
        </div>
      </div>

      {/* Recent + quick nav */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 card">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <h3 className="font-semibold text-slate-900">{t(tx.admin.recentReports, locale)}</h3>
            <Link href="/admin/reports" className="text-sm text-blue-600 hover:underline flex items-center gap-1">
              {t(tx.admin.viewAll, locale)} <ArrowRight size={14}/>
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {recent.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">{t(tx.admin.noReports, locale)}</p>
            ) : recent.map(r => (
              <Link key={r.id} href={`/admin/reports/${r.id}`}>
                <div className="flex items-center justify-between px-5 py-3 hover:bg-slate-50 transition-colors">
                  <div className="flex-1 min-w-0 mr-4">
                    <p className="font-medium text-slate-900 truncate text-sm">{r.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{r.category.name} · {timeAgo(r.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <PriorityBadge priority={r.priority_label}/>
                    <StatusBadge status={r.status}/>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          {quickLinks.map(l => (
            <Link key={l.href} href={l.href}>
              <div className="card p-3 flex items-center gap-3 hover:shadow-md transition-shadow cursor-pointer">
                <span className="text-lg w-8 text-center flex-shrink-0">{l.icon}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{l.label}</p>
                  <p className="text-xs text-slate-400">{l.desc}</p>
                </div>
                <ArrowRight size={14} className="text-slate-300 flex-shrink-0"/>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
