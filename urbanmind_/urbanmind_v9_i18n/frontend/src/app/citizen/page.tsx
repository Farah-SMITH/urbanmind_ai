"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { reportsApi, getErrorMessage } from "@/lib/api";
import { Report } from "@/types";
import ReportCard from "@/components/ui/ReportCard";
import { PageLoader, EmptyState } from "@/components/ui/States";
import { Plus, ClipboardList, AlertTriangle } from "lucide-react";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";

export default function CitizenHomePage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const { locale } = useLang();

  useEffect(() => {
    reportsApi.my()
      .then(setReports)
      .catch(err => setError(getErrorMessage(err, t(tx.citizen.loadFailed, locale))))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  const count = reports.length;
  const countLabel = `${count} ${count === 1 ? t(tx.citizen.submitted, locale) : t(tx.citizen.submittedPl, locale)}`;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t(tx.citizen.myReports, locale)}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{countLabel}</p>
        </div>
        <Link href="/citizen/report" className="btn-primary flex items-center gap-2">
          <Plus size={16}/> {t(tx.citizen.newReport, locale)}
        </Link>
      </div>

      {error && (
        <div className="card p-4 bg-red-50 border-red-200 mb-4 flex items-start gap-2">
          <AlertTriangle size={15} className="text-red-500 flex-shrink-0 mt-0.5"/>
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {reports.length > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          {[
            { labelKey: "open"     as const, statuses: ["submitted","under_review","assigned","in_progress"], color: "text-blue-700 bg-blue-50" },
            { labelKey: "resolved" as const, statuses: ["resolved"], color: "text-green-700 bg-green-50" },
            { labelKey: "closed"   as const, statuses: ["closed"],   color: "text-slate-600 bg-slate-100" },
          ].map(g => (
            <div key={g.labelKey} className={`rounded-xl p-4 ${g.color}`}>
              <p className="text-2xl font-bold">{reports.filter(r => g.statuses.includes(r.status)).length}</p>
              <p className="text-sm font-medium mt-0.5">{t(tx.citizen[g.labelKey], locale)}</p>
            </div>
          ))}
        </div>
      )}

      {loading ? <PageLoader/> : reports.length === 0 && !error ? (
        <EmptyState
          icon={ClipboardList}
          title={t(tx.citizen.noReports, locale)}
          description={t(tx.citizen.noReportsDesc, locale)}
          action={<Link href="/citizen/report" className="btn-primary">{t(tx.citizen.submitFirst, locale)}</Link>}
        />
      ) : (
        <div className="space-y-3">
          {reports.map(r => <ReportCard key={r.id} report={r} href={`/citizen/reports/${r.id}`}/>)}
        </div>
      )}
    </div>
  );
}
