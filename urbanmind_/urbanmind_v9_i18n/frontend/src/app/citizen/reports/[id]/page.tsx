"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import { reportsApi, feedbackApi, getErrorMessage, getPhotoUrl } from "@/lib/api";
import { Report, Feedback } from "@/types";
import { StatusBadge, PriorityBadge, ScorePill } from "@/components/ui/Badges";
import { PageLoader } from "@/components/ui/States";
import AIUrgencyPanel from "@/components/ui/AIUrgencyPanel";
import { fmtDateTime, severityColor } from "@/lib/utils";
import {
  ArrowLeft, MapPin, Calendar, Zap, Wrench,
  Star, MessageSquare, CheckCircle2, XCircle,
} from "lucide-react";

const TIMELINE = [
  { status: "submitted",    label: "Submitted" },
  { status: "under_review", label: "Under Review" },
  { status: "assigned",     label: "Assigned" },
  { status: "in_progress",  label: "In Progress" },
  { status: "resolved",     label: "Resolved" },
];
const ORDER = ["submitted","under_review","assigned","in_progress","resolved","closed"];

function StarRating({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  const [hovered, setHovered] = useState(0);
  return (
    <div className="flex gap-1">
      {[1,2,3,4,5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange?.(n)}
          onMouseEnter={() => onChange && setHovered(n)}
          onMouseLeave={() => onChange && setHovered(0)}
          className={`transition-colors ${onChange ? "cursor-pointer" : "cursor-default"}`}
        >
          <Star
            size={28}
            className={`transition-colors ${
              n <= (hovered || value) ? "text-amber-400 fill-amber-400" : "text-slate-300"
            }`}
          />
        </button>
      ))}
    </div>
  );
}

export default function CitizenReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<Report | null>(null);
  const [existingFeedback, setExistingFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(true);
  const [showFeedbackForm, setShowFeedbackForm] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [fbForm, setFbForm] = useState({ rating: 0, comment: "", resolved_satisfactorily: true });

  const load = async () => {
    const r = await reportsApi.get(id);
    setReport(r);
    // Try loading existing feedback
    try {
      const fb = await feedbackApi.get(id);
      setExistingFeedback(fb);
    } catch {
      // No feedback yet — that's fine
    }
  };

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [id]); // eslint-disable-line

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fbForm.rating === 0) { toast.error("Please select a star rating"); return; }
    setSubmittingFeedback(true);
    try {
      const fb = await feedbackApi.submit(id, fbForm);
      setExistingFeedback(fb);
      setShowFeedbackForm(false);
      toast.success("Thank you for your feedback!");
    } catch (err) {
      toast.error(getErrorMessage(err, "Failed to submit feedback"));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (loading) return <div className="p-6"><PageLoader /></div>;
  if (!report) return <div className="p-6 text-red-600">Report not found.</div>;

  const currentIdx = ORDER.indexOf(report.status);
  const isResolved = ["resolved", "closed"].includes(report.status);
  const canLeaveFeedback = isResolved && !existingFeedback;

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <Link href="/citizen" className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800 mb-6">
        <ArrowLeft size={16} /> Back to my reports
      </Link>

      <div className="space-y-5">
        {/* Header */}
        <div className="card p-5">
          <div className="flex flex-wrap gap-2 mb-3">
            <StatusBadge status={report.status} />
            <PriorityBadge priority={report.priority_label} />
            <ScorePill score={report.priority_score} />
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-1">{report.title}</h1>
          <p className="text-sm text-slate-500">{report.category.name}</p>
        </div>

        {/* AI Urgency — read-only for citizen */}
        {report.ai_urgency_label && (
          <AIUrgencyPanel report={report} isAdmin={false} />
        )}

        {/* Progress timeline */}
        <div className="card p-5">
          <h3 className="font-semibold text-slate-800 mb-4">Progress</h3>
          <div className="flex items-start gap-0">
            {TIMELINE.map((step, i) => {
              const done   = ORDER.indexOf(step.status) <= currentIdx;
              const active = step.status === report.status;
              return (
                <div key={step.status} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
                      active ? "bg-blue-600 text-white"
                      : done  ? "bg-blue-200 text-blue-700"
                      : "bg-slate-100 text-slate-400"
                    }`}>{i + 1}</div>
                    <p className={`text-xs mt-1 text-center whitespace-nowrap ${
                      active ? "text-blue-700 font-medium" : done ? "text-slate-600" : "text-slate-400"
                    }`}>{step.label}</p>
                  </div>
                  {i < TIMELINE.length - 1 && (
                    <div className={`flex-1 h-0.5 mx-1 mb-4 ${
                      ORDER.indexOf(TIMELINE[i + 1].status) <= currentIdx ? "bg-blue-300" : "bg-slate-200"
                    }`} />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Details */}
        <div className="card p-5 space-y-4">
          <h3 className="font-semibold text-slate-800 border-b border-slate-100 pb-2">Details</h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-slate-400 text-xs mb-1">Severity</p>
              <p className={`font-medium capitalize ${severityColor(report.severity)}`}>{report.severity}</p>
            </div>
            <div>
              <p className="text-slate-400 text-xs mb-1">Agency</p>
              <p className="font-medium text-slate-800">{report.category.agency || "—"}</p>
            </div>
            <div>
              <p className="text-slate-400 text-xs mb-1">SLA</p>
              <p className="font-medium text-slate-800">{report.category.sla_hours}h expected</p>
            </div>
            <div>
              <p className="text-slate-400 text-xs mb-1">Weather risk</p>
              <p className="font-medium text-slate-800">{report.weather_risk ? "Yes" : "No"}</p>
            </div>
          </div>
          <div>
            <p className="text-slate-400 text-xs mb-1">Description</p>
            <p className="text-sm text-slate-800">{report.description}</p>
          </div>
          {report.address && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <MapPin size={14} className="text-slate-400" />
              {report.address}{report.borough && `, ${report.borough}`}
            </div>
          )}
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Calendar size={14} className="text-slate-400" />
            Submitted {fmtDateTime(report.created_at)}
          </div>
          {report.resolved_at && (
            <div className="flex items-center gap-2 text-sm text-green-700">
              <Zap size={14} /> Resolved {fmtDateTime(report.resolved_at)}
            </div>
          )}
        </div>

        {/* Assignment */}
        {report.assignment && (
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <Wrench size={16} className="text-blue-600" />
              <h3 className="font-semibold text-slate-800">Assigned Team</h3>
            </div>
            <p className="font-medium text-slate-900">{report.assignment.team.name}</p>
            <p className="text-sm text-slate-500 capitalize">{report.assignment.team.specialty || "General"}</p>
            {report.assignment.progress_notes && (
              <div className="mt-3 p-3 bg-slate-50 rounded-lg">
                <p className="text-xs text-slate-400 mb-1">Team update</p>
                <p className="text-sm text-slate-700">{report.assignment.progress_notes}</p>
              </div>
            )}
          </div>
        )}

        {/* Photo */}
        {report.photo_url && (
          <div className="card overflow-hidden">
            <img src={getPhotoUrl(report.photo_url) ?? ""} onError={(e) => { (e.target as HTMLImageElement).style.display="none"; }} alt="Report photo"
              className="w-full h-64 object-cover" />
          </div>
        )}

        {/* ── Feedback Section ───────────────────────────────────────── */}
        {isResolved && (
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <Star size={16} className="text-amber-500" />
              <h3 className="font-semibold text-slate-800">Service Feedback</h3>
            </div>

            {/* Already submitted */}
            {existingFeedback ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <StarRating value={existingFeedback.rating} />
                  <span className="text-slate-600 text-sm">{existingFeedback.rating}/5</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  {existingFeedback.resolved_satisfactorily ? (
                    <span className="flex items-center gap-1 text-green-700">
                      <CheckCircle2 size={14} /> Issue fully resolved
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-orange-700">
                      <XCircle size={14} /> Issue not fully resolved
                    </span>
                  )}
                </div>
                {existingFeedback.comment && (
                  <div className="p-3 bg-slate-50 rounded-lg">
                    <p className="text-xs text-slate-400 mb-1">Your comment</p>
                    <p className="text-sm text-slate-700">{existingFeedback.comment}</p>
                  </div>
                )}
                <p className="text-xs text-slate-400">Submitted {fmtDateTime(existingFeedback.created_at)}</p>
              </div>

            ) : canLeaveFeedback && !showFeedbackForm ? (
              // Prompt to leave feedback
              <div className="text-center py-4">
                <p className="text-sm text-slate-600 mb-3">
                  Your report has been resolved. How did we do?
                </p>
                <button
                  onClick={() => setShowFeedbackForm(true)}
                  className="btn-primary flex items-center gap-2 mx-auto"
                >
                  <MessageSquare size={15} /> Leave Feedback
                </button>
              </div>

            ) : showFeedbackForm ? (
              // Feedback form
              <form onSubmit={handleSubmitFeedback} className="space-y-4">
                <div>
                  <label className="label">Rating *</label>
                  <StarRating value={fbForm.rating} onChange={(v) => setFbForm({ ...fbForm, rating: v })} />
                  {fbForm.rating > 0 && (
                    <p className="text-xs text-slate-500 mt-1">
                      {["","Poor","Fair","Good","Very Good","Excellent"][fbForm.rating]}
                    </p>
                  )}
                </div>

                <div>
                  <label className="label">Was the issue fully resolved?</label>
                  <div className="flex gap-3">
                    {[true, false].map((val) => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => setFbForm({ ...fbForm, resolved_satisfactorily: val })}
                        className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
                          fbForm.resolved_satisfactorily === val
                            ? val ? "border-green-500 bg-green-50 text-green-700"
                                  : "border-orange-500 bg-orange-50 text-orange-700"
                            : "border-slate-200 text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        {val ? <><CheckCircle2 size={15} /> Yes, fully resolved</>
                              : <><XCircle size={15} /> Not fully resolved</>}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="label">Comment (optional)</label>
                  <textarea
                    className="input resize-none"
                    rows={3}
                    placeholder="Share your experience — response time, quality of work, etc."
                    value={fbForm.comment}
                    onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })}
                  />
                </div>

                <div className="flex gap-3">
                  <button type="submit" className="btn-primary flex items-center gap-2"
                    disabled={submittingFeedback}>
                    {submittingFeedback ? "Submitting…" : "Submit Feedback"}
                  </button>
                  <button type="button" className="btn-secondary"
                    onClick={() => setShowFeedbackForm(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
