import uuid
from sqlalchemy import Column, String, Boolean, DateTime, Enum
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime, timezone
from app.database import Base
import enum


class UserRole(str, enum.Enum):
    citizen = "citizen"
    admin = "admin"
    maintenance = "maintenance"


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False)
    email = Column(String(100), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.citizen)
    phone = Column(String(20), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc),
                        onupdate=lambda: datetime.now(timezone.utc))

    # Relationships
    reports = relationship("Report", back_populates="citizen", foreign_keys="Report.citizen_id")
    assignments_made = relationship("Assignment", back_populates="assigned_by",
                                    foreign_keys="Assignment.admin_id")

    def __repr__(self):
        return f"<User {self.email} ({self.role})>"
