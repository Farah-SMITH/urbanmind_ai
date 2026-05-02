"""
Reports router — UrbanMind v2
Includes AI Urgency Agent integration after report creation.
"""
import os, uuid, shutil, json, logging
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, Body
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_
from app.database import get_db
from app.models.report import Report, ReportStatus, SeverityLevel
from app.models.assignment import Assignment
from app.models.category import Category
from app.models.user import User
from app.schemas.report import ReportOut, ReportListOut, MapPoint
from app.core.deps import get_current_user, require_admin
from app.services.priority import compute_priority
from app.services.urgency_agent import run_urgency_agent
from app.core.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(tags=["reports"])

ALLOWED_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


def _save_photo(file: UploadFile) -> str:
    ext = os.path.splitext(file.filename or "")[-1].lower()
    if ext not in ALLOWED_EXTS:
        raise HTTPException(400, "Unsupported image format")
    filename  = f"{uuid.uuid4()}{ext}"
    # Use absolute path — same as main.py mount to ensure the file is found
    upload_dir = os.path.abspath(settings.UPLOAD_DIR)
    os.makedirs(upload_dir, exist_ok=True)
    dest = os.path.join(upload_dir, filename)
    with open(dest, "wb") as fh:
        shutil.copyfileobj(file.file, fh)
    # Return the URL path that StaticFiles serves at /uploads/<filename>
    return f"/uploads/{filename}"


def _base_query(db: Session):
    """Eager-loads all relationships needed for ReportOut."""
    return (
        db.query(Report)
        .options(
            joinedload(Report.citizen),
            joinedload(Report.category),
            joinedload(Report.assignment).joinedload(Assignment.team),
            joinedload(Report.feedback),
        )
    )


# ── Create report ─────────────────────────────────────────────────────────────
@router.post("/", response_model=ReportOut, status_code=201)
async def create_report(
    title: str = Form(...),
    description: str = Form(...),
    category_id: int = Form(...),
    severity: SeverityLevel = Form(SeverityLevel.medium),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    address: Optional[str] = Form(None),
    borough: Optional[str] = Form(None),
    weather_risk: bool = Form(False),
    photo: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    category = db.query(Category).filter(Category.id == category_id).first()
    if not category:
        raise HTTPException(404, "Category not found")

    photo_url = None
    if photo and photo.filename:
        photo_url = _save_photo(photo)

    report = Report(
        citizen_id=current_user.id,
        category_id=category_id,
        title=title,
        description=description,
        severity=severity,
        latitude=latitude,
        longitude=longitude,
        address=address,
        borough=borough,
        weather_risk=weather_risk,
        photo_url=photo_url,
    )
    db.add(report)
    db.flush()  # assign PK without closing transaction

    # Rule-based priority score (existing logic)
    score, label = compute_priority(db, report, category)
    report.priority_score = score
    report.priority_label = label
    db.commit()

    # ── AI Urgency Agent ──────────────────────────────────────────────────
    # Runs after first commit. Failures are logged but never crash the endpoint.
    try:
        full = _base_query(db).filter(Report.id == report.id).first()
        result = run_urgency_agent(db, full)
        full.ai_urgency_score = result["ai_urgency_score"]
        full.ai_urgency_label = result["ai_urgency_label"]
        full.ai_explanation   = result["explanation"]
        full.ai_components    = json.dumps(result["components"])
        db.commit()
    except Exception as exc:
        logger.warning("Urgency agent failed for report %s: %s", report.id, exc)

    return _base_query(db).filter(Report.id == report.id).first()


# ── Re-analyze existing report (admin only) ────────────────────────────────
@router.post("/{report_id}/analyze", response_model=ReportOut)
def analyze_report(
    report_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Force-run the AI Urgency Agent on an existing report."""
    report = _base_query(db).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")

    result = run_urgency_agent(db, report)
    report.ai_urgency_score = result["ai_urgency_score"]
    report.ai_urgency_label = result["ai_urgency_label"]
    report.ai_explanation   = result["explanation"]
    report.ai_components    = json.dumps(result["components"])
    db.commit()
    return _base_query(db).filter(Report.id == report.id).first()


# ── Admin override AI urgency ─────────────────────────────────────────────
@router.patch("/{report_id}/ai-urgency")
def override_ai_urgency(
    report_id: str,
    urgency_label: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Allow admin to override the AI-suggested urgency label."""
    valid = {"low", "medium", "high", "critical"}
    if urgency_label not in valid:
        raise HTTPException(400, f"urgency_label must be one of: {valid}")

    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")

    report.ai_urgency_label = urgency_label
    # Mark as admin-overridden in the explanation
    existing = report.ai_explanation or ""
    if "Admin override" not in existing:
        report.ai_explanation = (
            existing + f"\n\n✏️ Admin override: urgency set to '{urgency_label}'."
        )
    db.commit()
    return {"message": "AI urgency overridden", "ai_urgency_label": urgency_label}


# ── Citizen: my reports ───────────────────────────────────────────────────
@router.get("/my", response_model=List[ReportOut])
def my_reports(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        _base_query(db)
        .filter(Report.citizen_id == current_user.id)
        .order_by(Report.created_at.desc())
        .all()
    )


# ── Map points ────────────────────────────────────────────────────────────
@router.get("/map-points", response_model=List[MapPoint])
def map_points(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    rows = (
        db.query(Report)
        .options(joinedload(Report.category))
        .filter(Report.latitude.isnot(None), Report.longitude.isnot(None))
        .all()
    )
    return [
        MapPoint(
            id=r.id,
            latitude=r.latitude,
            longitude=r.longitude,
            priority_score=r.priority_score,
            priority_label=r.priority_label,
            status=r.status,
            category_name=r.category.name if r.category else "",
        )
        for r in rows
    ]


# ── List reports ──────────────────────────────────────────────────────────
@router.get("/", response_model=List[ReportOut])
def list_reports(
    status: Optional[str] = Query(None),
    priority_label: Optional[str] = Query(None),
    borough: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    order: str = Query("desc"),
    limit: int = Query(50, le=500),
    offset: int = Query(0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = _base_query(db)

    if current_user.role == "citizen":
        q = q.filter(Report.citizen_id == current_user.id)

    if status:
        try:
            q = q.filter(Report.status == ReportStatus(status))
        except ValueError:
            pass

    if priority_label:
        q = q.filter(Report.priority_label == priority_label)

    if borough:
        q = q.filter(Report.borough.ilike(f"%{borough}%"))

    if search:
        q = q.filter(
            or_(
                Report.title.ilike(f"%{search}%"),
                Report.description.ilike(f"%{search}%"),
            )
        )

    valid_sort_cols = {"created_at", "priority_score", "updated_at"}
    col = getattr(Report, sort_by if sort_by in valid_sort_cols else "created_at")
    q = q.order_by(col.desc() if order == "desc" else col.asc())
    return q.offset(offset).limit(limit).all()


# ── Get single report ─────────────────────────────────────────────────────
@router.get("/{report_id}", response_model=ReportOut)
def get_report(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = _base_query(db).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")
    if current_user.role == "citizen" and str(report.citizen_id) != str(current_user.id):
        raise HTTPException(403, "Access denied")
    return report


# ── Update status ─────────────────────────────────────────────────────────
@router.patch("/{report_id}/status")
def update_status(
    report_id: str,
    new_status: ReportStatus = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(404, "Report not found")
    if current_user.role not in ("admin", "maintenance"):
        raise HTTPException(403, "Admins and maintenance only")

    from datetime import datetime, timezone
    report.status = new_status
    if new_status == ReportStatus.resolved:
        report.resolved_at = datetime.now(timezone.utc)

    db.commit()
    return {"message": "Status updated", "status": new_status}
