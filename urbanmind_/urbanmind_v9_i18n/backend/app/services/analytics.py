from sqlalchemy.orm import Session
from sqlalchemy import func, case
from datetime import datetime, timezone, timedelta
from app.models.report import Report, ReportStatus
from app.models.assignment import Assignment, AssignmentStatus
from app.models.category import Category
from app.models.team import Team
from app.models.feedback import Feedback


def reports_by_status(db: Session) -> dict:
    rows = db.query(Report.status, func.count(Report.id)).group_by(Report.status).all()
    return {str(s): c for s, c in rows}


def reports_by_category(db: Session) -> list[dict]:
    rows = (
        db.query(Category.name, func.count(Report.id))
        .join(Report, Report.category_id == Category.id)
        .group_by(Category.name)
        .all()
    )
    return [{"category": name, "count": cnt} for name, cnt in rows]


def reports_by_priority(db: Session) -> dict:
    rows = db.query(Report.priority_label, func.count(Report.id)).group_by(Report.priority_label).all()
    return {label: cnt for label, cnt in rows}


def reports_by_district(db: Session) -> list[dict]:
    rows = (
        db.query(Report.borough, func.count(Report.id))
        .filter(Report.borough.isnot(None), Report.borough != "")
        .group_by(Report.borough)
        .order_by(func.count(Report.id).desc())
        .all()
    )
    return [{"district": b, "count": c} for b, c in rows]


def avg_resolution_hours(db: Session) -> float:
    result = (
        db.query(func.avg(func.extract("epoch", Report.resolved_at - Report.created_at) / 3600))
        .filter(Report.resolved_at.isnot(None))
        .scalar()
    )
    return round(float(result or 0), 1)


def avg_response_hours(db: Session) -> float:
    result = (
        db.query(func.avg(func.extract("epoch", Assignment.assigned_at - Report.created_at) / 3600))
        .join(Report, Report.id == Assignment.report_id)
        .scalar()
    )
    return round(float(result or 0), 1)


def team_performance(db: Session) -> list[dict]:
    rows = (
        db.query(
            Team.name,
            func.count(Assignment.id).label("total"),
            func.count(case((Assignment.status == AssignmentStatus.done, Assignment.id))).label("completed"),
            func.avg(func.extract("epoch", Assignment.resolved_at - Assignment.assigned_at) / 3600).label("avg_hours"),
        )
        .join(Assignment, Assignment.team_id == Team.id)
        .group_by(Team.name)
        .all()
    )
    return [
        {
            "team": r.name,
            "total_assigned": r.total,
            "completed": r.completed,
            "avg_resolution_hours": round(float(r.avg_hours or 0), 1),
        }
        for r in rows
    ]


def sla_breaches(db: Session) -> list[dict]:
    now = datetime.now(timezone.utc)
    reports = (
        db.query(Report).join(Category)
        .filter(Report.status.notin_([ReportStatus.resolved, ReportStatus.closed]))
        .all()
    )
    breached = []
    for r in reports:
        age_hours = (now - r.created_at).total_seconds() / 3600
        if age_hours > r.category.sla_hours:
            breached.append({
                "report_id": str(r.id), "title": r.title, "category": r.category.name,
                "status": r.status, "age_hours": round(age_hours, 1),
                "sla_hours": r.category.sla_hours,
                "overdue_by": round(age_hours - r.category.sla_hours, 1),
            })
    return breached


def heatmap_data(db: Session) -> list[dict]:
    rows = (
        db.query(Report.latitude, Report.longitude, Report.priority_score)
        .filter(Report.latitude.isnot(None), Report.longitude.isnot(None))
        .all()
    )
    return [{"lat": r.latitude, "lng": r.longitude, "weight": r.priority_score} for r in rows]


def reports_over_time(db: Session, days: int = 30) -> list[dict]:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(func.date_trunc("day", Report.created_at).label("day"), func.count(Report.id).label("count"))
        .filter(Report.created_at >= since)
        .group_by("day").order_by("day")
        .all()
    )
    return [{"day": str(r.day.date()), "count": r.count} for r in rows]


# ── Feedback / Satisfaction analytics ────────────────────────────────────────

def satisfaction_stats(db: Session) -> dict:
    """Overall feedback statistics."""
    total = db.query(func.count(Feedback.id)).scalar() or 0
    avg_rating = db.query(func.avg(Feedback.rating)).scalar()
    satisfied = (
        db.query(func.count(Feedback.id))
        .filter(Feedback.resolved_satisfactorily == True)
        .scalar() or 0
    )
    return {
        "total_feedback": total,
        "avg_rating": round(float(avg_rating or 0), 2),
        "satisfied_count": satisfied,
        "unsatisfied_count": total - satisfied,
        "satisfaction_pct": round((satisfied / total * 100) if total else 0, 1),
    }


def team_satisfaction(db: Session) -> list[dict]:
    """Per-team average rating from citizen feedback."""
    rows = (
        db.query(
            Team.name,
            func.avg(Feedback.rating).label("avg_rating"),
            func.count(Feedback.id).label("feedback_count"),
            func.count(case((Feedback.resolved_satisfactorily == True, Feedback.id))).label("satisfied"),
        )
        .join(Assignment, Assignment.team_id == Team.id)
        .join(Report, Report.id == Assignment.report_id)
        .join(Feedback, Feedback.report_id == Report.id)
        .group_by(Team.name)
        .all()
    )
    return [
        {
            "team": r.name,
            "avg_rating": round(float(r.avg_rating or 0), 2),
            "feedback_count": r.feedback_count,
            "satisfied": r.satisfied,
            "satisfaction_pct": round((r.satisfied / r.feedback_count * 100) if r.feedback_count else 0, 1),
        }
        for r in rows
    ]


def top_complaint_categories(db: Session, limit: int = 5) -> list[dict]:
    rows = (
        db.query(Category.name, func.count(Report.id).label("count"))
        .join(Report, Report.category_id == Category.id)
        .group_by(Category.name)
        .order_by(func.count(Report.id).desc())
        .limit(limit)
        .all()
    )
    return [{"category": name, "count": cnt} for name, cnt in rows]


def team_workload(db: Session) -> list[dict]:
    rows = (
        db.query(
            Team.name,
            Team.max_workload,
            Team.available,
            func.count(case((
                Assignment.status.in_([AssignmentStatus.assigned, AssignmentStatus.in_progress]),
                Assignment.id
            ))).label("active"),
        )
        .outerjoin(Assignment, Assignment.team_id == Team.id)
        .group_by(Team.id, Team.name, Team.max_workload, Team.available)
        .all()
    )
    return [
        {
            "team": r.name,
            "active_tasks": r.active,
            "max_workload": r.max_workload,
            "available": r.available,
            "utilization_pct": round((r.active / r.max_workload * 100) if r.max_workload else 0, 1),
        }
        for r in rows
    ]


def dashboard_summary(db: Session) -> dict:
    total = db.query(func.count(Report.id)).scalar()
    open_count = (
        db.query(func.count(Report.id))
        .filter(Report.status.notin_([ReportStatus.resolved, ReportStatus.closed]))
        .scalar()
    )
    critical = db.query(func.count(Report.id)).filter(Report.priority_label == "critical").scalar()
    resolved_today = (
        db.query(func.count(Report.id))
        .filter(
            Report.status == ReportStatus.resolved,
            Report.resolved_at >= datetime.now(timezone.utc).replace(hour=0, minute=0),
        )
        .scalar()
    )
    sat = satisfaction_stats(db)
    return {
        "total_reports": total,
        "open_reports": open_count,
        "critical_reports": critical,
        "resolved_today": resolved_today,
        "avg_resolution_hours": avg_resolution_hours(db),
        "avg_response_hours": avg_response_hours(db),
        "avg_citizen_rating": sat["avg_rating"],
        "total_feedback": sat["total_feedback"],
        "satisfaction_pct": sat["satisfaction_pct"],
    }
