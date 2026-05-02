"""
Priority scoring engine for UrbanMind.
Score = category_weight(×3) + severity_bonus + age_bonus + cluster_bonus + sla_urgency + weather_risk
"""
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models.report import Report, SeverityLevel
from app.models.category import Category

CATEGORY_WEIGHTS: dict[str, int] = {
    "Flooding / Drainage": 10,
    "Road Damage": 8,
    "Broken Street Light": 6,
    "Waste Issue": 5,
}

SEVERITY_BONUS: dict[str, int] = {
    SeverityLevel.critical: 8,
    SeverityLevel.high: 5,
    SeverityLevel.medium: 2,
    SeverityLevel.low: 0,
}

CLUSTER_RADIUS_DEG = 0.01   # ~1 km in lat/lng degrees


def _age_bonus(created_at: datetime) -> int:
    """Each full day unresolved adds 1 point, capped at 7."""
    delta = datetime.now(timezone.utc) - created_at
    return min(int(delta.total_seconds() / 86400), 7)


def _cluster_bonus(db: Session, report: Report) -> int:
    """If 3+ similar reports are nearby, add urgency."""
    if report.latitude is None or report.longitude is None:
        return 0
    nearby = (
        db.query(func.count(Report.id))
        .filter(
            Report.category_id == report.category_id,
            Report.id != report.id,
            Report.status.notin_(["resolved", "closed"]),
            Report.latitude.between(
                report.latitude - CLUSTER_RADIUS_DEG,
                report.latitude + CLUSTER_RADIUS_DEG,
            ),
            Report.longitude.between(
                report.longitude - CLUSTER_RADIUS_DEG,
                report.longitude + CLUSTER_RADIUS_DEG,
            ),
        )
        .scalar()
    )
    if nearby >= 6:
        return 5
    if nearby >= 3:
        return 3
    return 0


def _sla_urgency(category: Category, created_at: datetime) -> int:
    """Add 4 pts if SLA deadline is within 12 hours."""
    age_hours = (datetime.now(timezone.utc) - created_at).total_seconds() / 3600
    remaining = category.sla_hours - age_hours
    if remaining <= 0:
        return 6   # overdue — maximum urgency
    if remaining <= 12:
        return 4
    if remaining <= 24:
        return 2
    return 0


def compute_priority(db: Session, report: Report, category: Category) -> tuple[int, str]:
    """
    Returns (score: int, label: str)
    label: "low" | "medium" | "high" | "critical"
    """
    base = CATEGORY_WEIGHTS.get(category.name, category.base_priority_weight) * 3
    severity = SEVERITY_BONUS.get(report.severity, 0)
    age = _age_bonus(report.created_at)
    cluster = _cluster_bonus(db, report)
    sla = _sla_urgency(category, report.created_at)
    weather = 3 if report.weather_risk else 0

    score = base + severity + age + cluster + sla + weather

    if score >= 40:
        label = "critical"
    elif score >= 25:
        label = "high"
    elif score >= 12:
        label = "medium"
    else:
        label = "low"

    return score, label


def recalculate_all(db: Session) -> int:
    """Batch recalculate scores for all open reports. Returns count updated."""
    from app.models.report import ReportStatus
    reports = (
        db.query(Report)
        .filter(Report.status.notin_([ReportStatus.resolved, ReportStatus.closed]))
        .all()
    )
    updated = 0
    for r in reports:
        score, label = compute_priority(db, r, r.category)
        r.priority_score = score
        r.priority_label = label
        updated += 1
    db.commit()
    return updated
