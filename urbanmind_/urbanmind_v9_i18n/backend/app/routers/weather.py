from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.weather import WeatherForecast, WeatherType, RiskLevel
from app.models.user import User
from app.schemas.weather import (
    WeatherForecastCreate, WeatherForecastOut, CityRiskSummary,
    FetchWeatherRequest, FetchWeatherResponse, FetchedDayForecast,
)
from app.core.deps import require_admin
from app.services.weather_risk import compute_risk_summary
from app.services.open_meteo import get_location_forecast, SEVERITY_ORDER

router = APIRouter(tags=["weather"])


@router.get("/forecasts", response_model=List[WeatherForecastOut])
def list_forecasts(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return db.query(WeatherForecast).order_by(WeatherForecast.start_date.desc()).all()


@router.post("/forecasts", response_model=WeatherForecastOut, status_code=201)
def create_forecast(
    payload: WeatherForecastCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    forecast = WeatherForecast(
        weather_type=payload.weather_type,
        severity=payload.severity,
        title=payload.title,
        description=payload.description,
        start_date=payload.start_date,
        end_date=payload.end_date,
        affected_districts=payload.affected_districts,
        is_citywide=payload.is_citywide,
        created_by=current_user.id,
    )
    db.add(forecast)
    db.commit()
    db.refresh(forecast)
    return forecast


@router.patch("/forecasts/{forecast_id}/deactivate", response_model=WeatherForecastOut)
def deactivate_forecast(
    forecast_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    forecast = db.query(WeatherForecast).filter(WeatherForecast.id == forecast_id).first()
    if not forecast:
        raise HTTPException(404, "Forecast not found")
    forecast.is_active = False
    db.commit()
    db.refresh(forecast)
    return forecast


@router.delete("/forecasts/{forecast_id}", status_code=204)
def delete_forecast(
    forecast_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    forecast = db.query(WeatherForecast).filter(WeatherForecast.id == forecast_id).first()
    if not forecast:
        raise HTTPException(404, "Forecast not found")
    db.delete(forecast)
    db.commit()


@router.get("/risk-summary", response_model=CityRiskSummary)
def risk_summary(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return compute_risk_summary(db)


@router.post("/fetch-real-weather", response_model=FetchWeatherResponse)
async def fetch_real_weather(
    payload: FetchWeatherRequest,
    _: User = Depends(require_admin),
):
    """
    Fetch live forecast from Open-Meteo for a given location.
    Returns a preview for admin to review before saving as a forecast event.

    Open-Meteo is free, no API key needed.
    Geocoding: https://geocoding-api.open-meteo.com
    Forecast:  https://api.open-meteo.com
    """
    result = await get_location_forecast(payload.location, payload.days)

    if result.error:
        return FetchWeatherResponse(
            location_name=payload.location,
            latitude=0, longitude=0,
            district_name=payload.district_name,
            days=[], dominant_weather_type="none",
            dominant_severity="low",
            suggested_title="",
            suggested_start_date=__import__("datetime").date.today(),
            suggested_end_date=__import__("datetime").date.today(),
            error=result.error,
        )

    # Filter to significant weather days only
    significant = [d for d in result.days if d.weather_type != "none"]

    # Compute dominant weather type and severity across all days
    type_counts: dict[str, int] = {}
    for d in significant:
        type_counts[d.weather_type] = type_counts.get(d.weather_type, 0) + 1

    dominant_type = max(type_counts, key=type_counts.get) if type_counts else "none"
    dom_sev = "low"
    for d in significant:
        if d.weather_type == dominant_type:
            if SEVERITY_ORDER.index(d.severity) > SEVERITY_ORDER.index(dom_sev):
                dom_sev = d.severity

    # Build suggested title
    from datetime import date as _date
    weather_labels = {
        "heavy_rain": "Heavy Rain", "snow": "Snow",
        "storm": "Storm", "heatwave": "Heatwave",
        "flood": "Flood", "drought": "Drought",
    }
    wlabel = weather_labels.get(dominant_type, "Weather Event")
    n_sig_days = len(significant)
    title = f"{n_sig_days}-day {wlabel} forecast — {payload.district_name or result.location_name}"

    start_d = significant[0].date if significant else result.days[0].date if result.days else _date.today()
    end_d   = significant[-1].date if significant else start_d

    return FetchWeatherResponse(
        location_name=result.location_name,
        latitude=result.latitude,
        longitude=result.longitude,
        district_name=payload.district_name or result.location_name,
        days=[
            FetchedDayForecast(
                date=d.date,
                weather_type=d.weather_type,
                severity=d.severity,
                precipitation_mm=d.max_precipitation_mm,
                windspeed_kmh=d.max_windspeed_kmh,
                description=d.description,
            )
            for d in result.days
        ],
        dominant_weather_type=dominant_type,
        dominant_severity=dom_sev,
        suggested_title=title,
        suggested_start_date=start_d,
        suggested_end_date=end_d,
        error=None,
    )
