import uuid
from sqlalchemy import Column, String, Boolean, Integer, Float, Text
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class Team(Base):
    __tablename__ = "teams"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(100), nullable=False, unique=True)
    specialty = Column(String(100), nullable=True)   # maps to category names
    description = Column(Text, nullable=True)
    available = Column(Boolean, default=True)
    max_workload = Column(Integer, default=5)         # max active assignments

    # Location for distance-based assignment
    base_latitude = Column(Float, nullable=True)
    base_longitude = Column(Float, nullable=True)

    assignments = relationship("Assignment", back_populates="team")

    def __repr__(self):
        return f"<Team {self.name}>"
