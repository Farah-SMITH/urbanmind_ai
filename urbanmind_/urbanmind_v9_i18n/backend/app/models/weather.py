import uuid
import enum
from sqlalchemy import Column, Integer, String, Text, Date, DateTime, Enum, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime, timezone
from app.database import Base


class WeatherType(str, enum.Enum):
    heavy_rain  = "heavy_rain"
    snow        = "snow"
    storm       = "storm"
    heatwave    = "heatwave"
    flood       = "flood"
    drought     = "drought"


class RiskLevel(str, enum.Enum):
    low      = "low"
    moderate = "moderate"
    high     = "high"
    critical = "critical"


class WeatherForecast(Base):
    """
    Admin-entered weather forecast event used for preventive risk planning.
    """
    __tablename__ = "weather_forecasts"

    id           = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    weather_type = Column(Enum(WeatherType), nullable=False)
    severity     = Column(Enum(RiskLevel), nullable=False, default=RiskLevel.moderate)
    title        = Column(String(200), nullable=False)
    description  = Column(Text, nullable=True)

    start_date   = Column(Date, nullable=False)
    end_date     = Column(Date, nullable=False)

    # Affected scope — comma-separated districts, or "citywide"
    affected_districts = Column(String(500), nullable=True, default="citywide")
    is_citywide = Column(Boolean, default=True)

    created_by  = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at  = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    is_active   = Column(Boolean, default=True)

    admin = relationship("User", foreign_keys=[created_by])

    def __repr__(self):
        return f"<WeatherForecast {self.weather_type} {self.start_date}–{self.end_date}>"
