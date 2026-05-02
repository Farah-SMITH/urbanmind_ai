"""
Assignment schemas.

AssignmentOut includes a fully serialised ReportOut so the maintenance
dashboard gets all the data it needs in one API call.
"""
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
from uuid import UUID
from app.models.assignment import AssignmentStatus


# ── Minimal nested schemas (avoid circular imports) ──────────────────────────

class _CategoryMini(BaseModel):
    id: int
    name: str
    sla_hours: int
    agency: Optional[str] = None
    model_config = {"from_attributes": True}


class _UserMini(BaseModel):
    id: UUID
    name: str
    email: str
    model_config = {"from_attributes": True}


class _ReportMini(BaseModel):
    id: UUID
    title: str
    description: str
    severity: str
    status: str
    priority_score: int
    priority_label: str
    address: Optional[str] = None
    borough: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    weather_risk: bool = False
    photo_url: Optional[str] = None
    created_at: datetime
    category: Optional[_CategoryMini] = None
    citizen: Optional[_UserMini] = None
    model_config = {"from_attributes": True}


# ── Team schemas ──────────────────────────────────────────────────────────────

class TeamOut(BaseModel):
    id: UUID
    name: str
    specialty: Optional[str] = None
    description: Optional[str] = None
    available: bool
    max_workload: int
    base_latitude: Optional[float] = None
    base_longitude: Optional[float] = None
    model_config = {"from_attributes": True}


class TeamCreate(BaseModel):
    name: str
    specialty: Optional[str] = None
    description: Optional[str] = None
    max_workload: int = 5
    base_latitude: Optional[float] = None
    base_longitude: Optional[float] = None


class TeamUpdate(BaseModel):
    available: Optional[bool] = None
    specialty: Optional[str] = None
    max_workload: Optional[int] = None


# ── Assignment schemas ────────────────────────────────────────────────────────

class AssignRequest(BaseModel):
    report_id: UUID
    team_id: UUID
    notes: Optional[str] = None


class AssignmentOut(BaseModel):
    id: UUID
    report_id: UUID
    team_id: UUID
    status: AssignmentStatus
    notes: Optional[str] = None
    progress_notes: Optional[str] = None
    assigned_at: datetime
    started_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    team: TeamOut
    report: Optional[_ReportMini] = None
    model_config = {"from_attributes": True}


class AssignmentProgressUpdate(BaseModel):
    status: AssignmentStatus
    progress_notes: Optional[str] = None


class TeamWithLoad(BaseModel):
    team: TeamOut
    active_assignments: int
    score: float
    model_config = {"from_attributes": True}


# ── Smart-dispatch recommendation ────────────────────────────────────────────

class TeamRecommendation(BaseModel):
    team: TeamOut
    score: float
    distance_km: Optional[float] = None
    specialty_match: bool
    active_assignments: int
    recommendation_reason: str
