import uuid
from sqlalchemy import Column, String, Text, DateTime, Enum, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime, timezone
from app.database import Base
import enum


class AssignmentStatus(str, enum.Enum):
    assigned = "assigned"
    in_progress = "in_progress"
    done = "done"
    rejected = "rejected"


class Assignment(Base):
    __tablename__ = "assignments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_id = Column(UUID(as_uuid=True), ForeignKey("reports.id"), unique=True, nullable=False)
    team_id = Column(UUID(as_uuid=True), ForeignKey("teams.id"), nullable=False)
    admin_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)

    status = Column(Enum(AssignmentStatus), default=AssignmentStatus.assigned)
    notes = Column(Text, nullable=True)           # admin instructions
    progress_notes = Column(Text, nullable=True)  # maintenance updates

    assigned_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    started_at = Column(DateTime(timezone=True), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    report = relationship("Report", back_populates="assignment")
    team = relationship("Team", back_populates="assignments")
    assigned_by = relationship("User", back_populates="assignments_made",
                               foreign_keys=[admin_id])

    def __repr__(self):
        return f"<Assignment report={self.report_id} team={self.team_id} [{self.status}]>"
