"use client";
import { cn, statusColor, priorityColor, priorityDot } from "@/lib/utils";
import { ReportStatus, PriorityLabel } from "@/types";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";

export function StatusBadge({ status }: { status: ReportStatus }) {
  const { locale } = useLang();
  const node = tx.status[status as keyof typeof tx.status];
  const label = node ? t(node, locale) : status;
  return <span className={cn("badge", statusColor(status))}>{label}</span>;
}

export function PriorityBadge({ priority }: { priority: PriorityLabel }) {
  const { locale } = useLang();
  const node = tx.priority[priority as keyof typeof tx.priority];
  const label = node ? t(node, locale) : priority.charAt(0).toUpperCase() + priority.slice(1);
  return (
    <span className={cn("badge", priorityColor(priority))}>
      <span className={cn("w-1.5 h-1.5 rounded-full", priorityDot(priority))} />
      {label}
    </span>
  );
}

export function ScorePill({ score }: { score: number }) {
  const color =
    score >= 40 ? "bg-red-100 text-red-700" :
    score >= 25 ? "bg-orange-100 text-orange-700" :
    score >= 12 ? "bg-yellow-100 text-yellow-700" :
    "bg-green-100 text-green-700";
  return <span className={cn("badge font-mono", color)}>{score} pts</span>;
}
