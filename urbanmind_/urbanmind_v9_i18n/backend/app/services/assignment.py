"""
Assignment algorithm + smart-dispatch recommendations for UrbanMind.

Scoring weights:
  specialty_match  40 pts  — team specialty matches report category
  availability     30 pts  — team is marked available
  workload         20 pts  — inverse of active_tasks / max_workload
  distance         10 pts  — inverse of km to report (critical: 20 pts)
"""
import math
from typing import Optional
from sqlalchemy.orm import Session
from app.models.team import Team
from app.models.report import Report
from app.models.assignment import Assignment, AssignmentStatus

SPECIALTY_MAP: dict[str, str] = {
    "Road Damage":          "roads",
    "Broken Street Light":  "electrical",
    "Flooding / Drainage":  "drainage",
    "Waste Issue":          "sanitation",
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2
         + math.cos(math.radians(lat1))
         * math.cos(math.radians(lat2))
         * math.sin(dlon / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def active_count(db: Session, team_id) -> int:
    return (
        db.query(Assignment)
        .filter(
            Assignment.team_id == team_id,
            Assignment.status.in_([AssignmentStatus.assigned, AssignmentStatus.in_progress]),
        )
        .count()
    )


def score_team(
    db: Session,
    team: Team,
    report: Report,
    category_name: str,
    is_critical: bool = False,
) -> dict:
    """
    Returns a dict with score breakdown for display in recommendations.
    """
    required_specialty = SPECIALTY_MAP.get(category_name)
    specialty_match = bool(required_specialty and team.specialty == required_specialty)

    spec_pts = 40 if specialty_match else (10 if team.specialty is None else 0)
    avail_pts = 30 if team.available else 0

    n_active = active_count(db, team.id)
    if team.max_workload > 0:
        ratio = n_active / team.max_workload
        workload_pts = max(0, 20 * (1 - ratio))
    else:
        workload_pts = 0

    # Distance — weight more heavily for critical reports
    dist_km: Optional[float] = None
    dist_pts = 0.0
    dist_cap = 20.0 if is_critical else 10.0
    if (team.base_latitude and team.base_longitude
            and report.latitude and report.longitude):
        dist_km = haversine_km(
            team.base_latitude, team.base_longitude,
            report.latitude, report.longitude,
        )
        dist_pts = max(0.0, dist_cap - dist_km)

    total = spec_pts + avail_pts + workload_pts + dist_pts

    return {
        "team": team,
        "score": round(total, 1),
        "specialty_match": specialty_match,
        "active_assignments": n_active,
        "distance_km": round(dist_km, 2) if dist_km is not None else None,
    }


def get_recommendations(
    db: Session,
    report: Report,
    top_n: int = 3,
) -> list[dict]:
    """
    Return up to top_n teams ranked by score, with human-readable reasons.
    Used by the frontend smart-dispatch panel.
    """
    teams = db.query(Team).all()
    if not teams:
        return []

    category_name = report.category.name if report.category else ""
    is_critical = report.priority_label in ("critical", "high")

    scored = [
        score_team(db, t, report, category_name, is_critical)
        for t in teams
    ]
    scored.sort(key=lambda x: x["score"], reverse=True)

    result = []
    for s in scored[:top_n]:
        reasons = []
        if s["specialty_match"]:
            reasons.append("specialty match")
        if s["team"].available:
            reasons.append("available")
        if s["distance_km"] is not None:
            reasons.append(f"{s['distance_km']:.1f} km away")
        if s["active_assignments"] == 0:
            reasons.append("no active tasks")
        elif s["active_assignments"] < s["team"].max_workload:
            reasons.append(f"{s['active_assignments']}/{s['team'].max_workload} tasks")

        s["recommendation_reason"] = " · ".join(reasons) if reasons else "general availability"
        result.append(s)

    return result


def find_best_team(db: Session, report: Report) -> Optional[Team]:
    """Return the single best available team, or None."""
    teams = db.query(Team).all()
    if not teams:
        return None

    category_name = report.category.name if report.category else ""
    is_critical = report.priority_label in ("critical", "high")

    scored = [
        score_team(db, t, report, category_name, is_critical)
        for t in teams
    ]
    scored.sort(key=lambda x: x["score"], reverse=True)

    best = scored[0]
    n_active = best["active_assignments"]
    if n_active >= best["team"].max_workload and best["score"] < 30:
        return None

    return best["team"]


def auto_assign(db: Session, report: Report, admin_id) -> Optional[Assignment]:
    """Run algorithm and persist an assignment. Returns the new Assignment or None."""
    from datetime import datetime, timezone
    from app.models.report import ReportStatus

    team = find_best_team(db, report)
    if not team:
        return None

    assignment = Assignment(
        report_id=report.id,
        team_id=team.id,
        admin_id=admin_id,
        notes="Auto-assigned by system",
    )
    db.add(assignment)
    report.status = ReportStatus.assigned
    db.commit()
    db.refresh(assignment)
    return assignment
