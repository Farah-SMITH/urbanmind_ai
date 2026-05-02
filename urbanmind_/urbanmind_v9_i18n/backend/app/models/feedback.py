import uuid
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, CheckConstraint
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime, timezone
from app.database import Base


class Feedback(Base):
    """
    Citizen satisfaction feedback submitted after a report is resolved.
    One feedback per report per citizen.
    """
    __tablename__ = "feedback"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    report_id   = Column(UUID(as_uuid=True), ForeignKey("reports.id"), unique=True, nullable=False)
    citizen_id  = Column(UUID(as_uuid=True), ForeignKey("users.id"),   nullable=False)

    # 1–5 star rating
    rating      = Column(Integer, nullable=False)
    # Free-form comment
    comment     = Column(Text, nullable=True)
    # Was the issue fully fixed?
    resolved_satisfactorily = Column(Boolean, nullable=False, default=True)

    created_at  = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        CheckConstraint("rating >= 1 AND rating <= 5", name="rating_range"),
    )

    # Relationships
    report  = relationship("Report",  back_populates="feedback")
    citizen = relationship("User",    foreign_keys=[citizen_id])

    def __repr__(self):
        return f"<Feedback report={self.report_id} rating={self.rating}>"
