from sqlalchemy import Column, String, Integer, Float, Text
from sqlalchemy.orm import relationship
from app.database import Base


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    base_priority_weight = Column(Integer, default=5)   # 1–10, used in scoring
    sla_hours = Column(Integer, default=48)              # expected resolution window
    agency = Column(String(100), nullable=True)          # responsible dept
    icon = Column(String(50), default="alert-circle")    # lucide icon name

    reports = relationship("Report", back_populates="category")

    def __repr__(self):
        return f"<Category {self.name}>"
