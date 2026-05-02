from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.user import User
from app.core.deps import require_admin
from app.services import analytics

router = APIRouter(tags=["analytics"])


@router.get("/summary")
def summary(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.dashboard_summary(db)


@router.get("/by-status")
def by_status(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.reports_by_status(db)


@router.get("/by-category")
def by_category(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.reports_by_category(db)


@router.get("/by-priority")
def by_priority(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.reports_by_priority(db)


@router.get("/by-district")
def by_district(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.reports_by_district(db)


@router.get("/team-performance")
def team_perf(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.team_performance(db)


@router.get("/team-workload")
def team_workload(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.team_workload(db)


@router.get("/sla-breaches")
def sla_breaches(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.sla_breaches(db)


@router.get("/heatmap")
def heatmap(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.heatmap_data(db)


@router.get("/over-time")
def over_time(
    days: int = Query(30, ge=7, le=365),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return analytics.reports_over_time(db, days)


@router.get("/satisfaction")
def satisfaction(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.satisfaction_stats(db)


@router.get("/team-satisfaction")
def team_satisfaction(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return analytics.team_satisfaction(db)


@router.get("/top-complaints")
def top_complaints(
    limit: int = Query(5, ge=1, le=20),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return analytics.top_complaint_categories(db, limit)
