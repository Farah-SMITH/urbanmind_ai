from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models.feedback import Feedback
from app.models.report import Report, ReportStatus
from app.models.user import User
from app.schemas.feedback import FeedbackCreate, FeedbackOut
from app.core.deps import get_current_user, require_admin

router = APIRouter(tags=["feedback"])


@router.post("/reports/{report_id}/feedback", response_model=FeedbackOut, status_code=201)
def submit_feedback(
    report_id: str,
    payload: FeedbackCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Citizen submits satisfaction feedback after their report is resolved."""
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")

    # Only the citizen who submitted the report can rate it
    if str(report.citizen_id) != str(current_user.id):
        raise HTTPException(403, "You can only rate your own reports")

    # Only allowed when resolved or closed
    if report.status not in (ReportStatus.resolved, ReportStatus.closed):
        raise HTTPException(400, "Feedback can only be submitted after the report is resolved")

    # One feedback per report
    if report.feedback:
        raise HTTPException(400, "You have already submitted feedback for this report")

    fb = Feedback(
        report_id=report.id,
        citizen_id=current_user.id,
        rating=payload.rating,
        comment=payload.comment,
        resolved_satisfactorily=payload.resolved_satisfactorily,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)

    out = FeedbackOut.model_validate(fb)
    out.citizen_name = current_user.name
    return out


@router.get("/reports/{report_id}/feedback", response_model=FeedbackOut)
def get_feedback(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get feedback for a specific report."""
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")

    # Citizens only see their own; admins see all
    if current_user.role == "citizen" and str(report.citizen_id) != str(current_user.id):
        raise HTTPException(403, "Access denied")

    if not report.feedback:
        raise HTTPException(404, "No feedback submitted for this report")

    out = FeedbackOut.model_validate(report.feedback)
    out.citizen_name = report.citizen.name if report.citizen else None
    return out


@router.get("/feedback", response_model=List[FeedbackOut])
def list_all_feedback(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Admin: list all feedback entries."""
    items = (
        db.query(Feedback)
        .options(joinedload(Feedback.citizen))
        .order_by(Feedback.created_at.desc())
        .all()
    )
    result = []
    for fb in items:
        out = FeedbackOut.model_validate(fb)
        out.citizen_name = fb.citizen.name if fb.citizen else None
        result.append(out)
    return result
