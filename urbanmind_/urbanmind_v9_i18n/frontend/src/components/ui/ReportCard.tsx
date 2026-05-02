import Link from "next/link";
import { Report } from "@/types";
import { StatusBadge, PriorityBadge, ScorePill } from "./Badges";
import { timeAgo } from "@/lib/utils";
import { getPhotoUrl } from "@/lib/api";
import { MapPin, Calendar, User } from "lucide-react";

export default function ReportCard({
  report,
  href,
  showCitizen = false,
}: {
  report: Report;
  href: string;
  showCitizen?: boolean;
}) {
  return (
    <Link href={href}>
      <div className="card p-4 hover:shadow-md transition-shadow cursor-pointer group">
        {/* Header row */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-slate-900 group-hover:text-brand-700 transition-colors truncate">
              {report.title}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{report.category.name}</p>
          </div>
          {report.photo_url && (
            <img
              src={getPhotoUrl(report.photo_url) ?? ""} onError={(e) => { (e.target as HTMLImageElement).style.display="none"; }}
              alt="Report photo"
              className="w-14 h-14 rounded-lg object-cover flex-shrink-0"
            />
          )}
        </div>

        {/* Description */}
        <p className="text-sm text-slate-600 line-clamp-2 mb-3">{report.description}</p>

        {/* Badges */}
        <div className="flex flex-wrap gap-2 mb-3">
          <StatusBadge status={report.status} />
          <PriorityBadge priority={report.priority_label} />
          <ScorePill score={report.priority_score} />
        </div>

        {/* Meta */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          {report.address && (
            <span className="flex items-center gap-1">
              <MapPin size={12} />
              {report.address}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Calendar size={12} />
            {timeAgo(report.created_at)}
          </span>
          {showCitizen && (
            <span className="flex items-center gap-1">
              <User size={12} />
              {report.citizen.name}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
