"""
Report schemas.

ReportOut includes optional assignment and feedback so the frontend
gets all related data in a single API call without extra requests.
"""
from pydantic import BaseModel
from typing import Optional, Any
from datetime import datetime
from uuid import UUID
from app.models.report import ReportStatus, SeverityLevel
from app.schemas.user import UserOut
from app.schemas.category import CategoryOut


# ── Minimal inline schemas to avoid circular imports ─────────────────────────

class _TeamMini(BaseModel):
    id: UUID
    name: str
    specialty: Optional[str] = None
    available: bool = True
    max_workload: int = 5
    base_latitude: Optional[float] = None
    base_longitude: Optional[float] = None
    model_config = {"from_attributes": True}


class _AssignmentMini(BaseModel):
    id: UUID
    team_id: UUID
    status: str
    notes: Optional[str] = None
    progress_notes: Optional[str] = None
    assigned_at: datetime
    started_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    team: _TeamMini
    model_config = {"from_attributes": True}


class _FeedbackMini(BaseModel):
    id: UUID
    rating: int
    comment: Optional[str] = None
    resolved_satisfactorily: bool = True
    created_at: datetime
    model_config = {"from_attributes": True}


# ── Main schemas ──────────────────────────────────────────────────────────────

class ReportCreate(BaseModel):
    title: str
    description: str
    category_id: int
    severity: SeverityLevel = SeverityLevel.medium
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    address: Optional[str] = None
    borough: Optional[str] = None
    weather_risk: bool = False


class ReportUpdate(BaseModel):
    status: Optional[ReportStatus] = None
    priority_score: Optional[int] = None
    priority_label: Optional[str] = None


class ReportOut(BaseModel):
    id: UUID
    title: str
    description: str
    severity: SeverityLevel
    status: ReportStatus
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    address: Optional[str] = None
    borough: Optional[str] = None
    photo_url: Optional[str] = None
    priority_score: int   = 0
    priority_label: str   = "low"
    weather_risk: bool    = False
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None
    citizen: UserOut
    category: CategoryOut
    # These are optional — None when not yet assigned / no feedback yet
    assignment: Optional[_AssignmentMini] = None
    feedback: Optional[_FeedbackMini] = None
    # AI Urgency Agent output (None until agent has run)
    ai_urgency_score: Optional[int]  = None
    ai_urgency_label: Optional[str]  = None
    ai_explanation:   Optional[str]  = None
    ai_components:    Optional[str]  = None   # raw JSON string

    model_config = {"from_attributes": True}


class ReportListOut(BaseModel):
    id: UUID
    title: str
    severity: SeverityLevel
    status: ReportStatus
    priority_score: int
    priority_label: str
    address: Optional[str] = None
    borough: Optional[str] = None
    photo_url: Optional[str] = None
    created_at: datetime
    category: CategoryOut
    citizen_name: Optional[str] = None

    model_config = {"from_attributes": True}


class MapPoint(BaseModel):
    id: UUID
    latitude: float
    longitude: float
    priority_score: int
    priority_label: str
    status: ReportStatus
    category_name: str

    model_config = {"from_attributes": True}
