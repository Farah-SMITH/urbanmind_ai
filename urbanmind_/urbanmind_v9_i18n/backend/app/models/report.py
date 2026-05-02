import uuid
from sqlalchemy import Column, String, Integer, Float, Text, DateTime, Enum, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime, timezone
from app.database import Base
import enum


class ReportStatus(str, enum.Enum):
    submitted    = "submitted"
    under_review = "under_review"
    assigned     = "assigned"
    in_progress  = "in_progress"
    resolved     = "resolved"
    closed       = "closed"


class SeverityLevel(str, enum.Enum):
    low      = "low"
    medium   = "medium"
    high     = "high"
    critical = "critical"


class Report(Base):
    __tablename__ = "reports"

    id          = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    citizen_id  = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=False)

    title       = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    severity    = Column(Enum(SeverityLevel), default=SeverityLevel.medium)
    status      = Column(Enum(ReportStatus), default=ReportStatus.submitted, index=True)

    latitude    = Column(Float, nullable=True)
    longitude   = Column(Float, nullable=True)
    address     = Column(String(300), nullable=True)
    borough     = Column(String(100), nullable=True)

    photo_url   = Column(String(500), nullable=True)

    priority_score = Column(Integer, default=0)
    priority_label = Column(String(20), default="low")

    weather_risk   = Column(Boolean, default=False)

    # ── AI Urgency Agent fields (populated automatically on report creation) ──
    ai_urgency_score = Column(Integer,     nullable=True)          # 0-100
    ai_urgency_label = Column(String(20),  nullable=True)          # low|medium|high|critical
    ai_explanation   = Column(Text,        nullable=True)          # human-readable breakdown
    ai_components    = Column(Text,        nullable=True)          # JSON string of sub-scores

    created_at  = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at  = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
                         onupdate=lambda: datetime.now(timezone.utc))
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    citizen    = relationship("User",       back_populates="reports",   foreign_keys=[citizen_id])
    category   = relationship("Category",   back_populates="reports")
    assignment = relationship("Assignment", back_populates="report",    uselist=False)
    feedback   = relationship("Feedback",   back_populates="report",    uselist=False)

    def __repr__(self):
        return f"<Report {self.id} [{self.status}] score={self.priority_score}>"
