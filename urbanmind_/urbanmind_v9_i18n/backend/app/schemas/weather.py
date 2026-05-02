from pydantic import BaseModel, field_validator
from typing import Optional, List
from datetime import date, datetime
from uuid import UUID
from app.models.weather import WeatherType, RiskLevel


class WeatherForecastCreate(BaseModel):
    weather_type: WeatherType
    severity: RiskLevel = RiskLevel.moderate
    title: str
    description: Optional[str] = None
    start_date: date
    end_date: date
    affected_districts: Optional[str] = None
    is_citywide: bool = True

    @field_validator("end_date")
    @classmethod
    def end_after_start(cls, v: date, info) -> date:
        if "start_date" in info.data and v < info.data["start_date"]:
            raise ValueError("end_date must be on or after start_date")
        return v


class WeatherForecastOut(BaseModel):
    id: UUID
    weather_type: WeatherType
    severity: RiskLevel
    title: str
    description: Optional[str] = None
    start_date: date
    end_date: date
    affected_districts: Optional[str] = None
    is_citywide: bool
    created_at: datetime
    is_active: bool
    model_config = {"from_attributes": True}


class ScoreBreakdown(BaseModel):
    base_risk: float
    severity_bonus: float
    duration_bonus: float
    combination_bonus: float
    total: float


class TeamAlert(BaseModel):
    specialty: str
    label: str
    reason: str
    urgency: str  # immediate | standby | monitor


class ActionRecommendation(BaseModel):
    action: str
    priority: str  # urgent | high | medium
    district: Optional[str] = None
    specialty: Optional[str] = None


class RiskAssessment(BaseModel):
    district: str
    risk_level: RiskLevel
    risk_score: float
    score_breakdown: ScoreBreakdown
    risk_explanation: str
    risk_reasons: List[str]
    triggered_by: List[str]
    likely_categories: List[str]
    recommended_specialties: List[str]
    team_alerts: List[TeamAlert]
    action_recommendations: List[ActionRecommendation]
    affected_forecasts: int
    # Optional real-weather coordinates for map marker positioning
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class CityRiskSummary(BaseModel):
    active_forecasts: int
    highest_risk_district: Optional[str]
    districts_at_risk: List[RiskAssessment]
    specialties_on_alert: List[str]
    team_alerts: List[TeamAlert]
    citywide_risk: RiskLevel
    citywide_explanation: str
    top_actions: List[ActionRecommendation]


# ── Real-weather fetch request / response ────────────────────────────────────

class FetchWeatherRequest(BaseModel):
    """
    Admin requests live weather data for a location.
    The backend geocodes + fetches from Open-Meteo, then returns
    pre-filled forecast fields that admin can review before saving.
    """
    location: str          # "Casablanca", "Downtown Los Angeles", etc.
    district_name: str     # how the district should be named in the system
    days: int = 7
    is_citywide: bool = False


class FetchedDayForecast(BaseModel):
    date: date
    weather_type: str      # heavy_rain | snow | storm | none
    severity: str
    precipitation_mm: float
    windspeed_kmh: float
    description: str


class FetchWeatherResponse(BaseModel):
    """Returned to admin for review before they confirm saving."""
    location_name: str
    latitude: float
    longitude: float
    district_name: str
    days: List[FetchedDayForecast]
    dominant_weather_type: str
    dominant_severity: str
    suggested_title: str
    suggested_start_date: date
    suggested_end_date: date
    error: Optional[str] = None
