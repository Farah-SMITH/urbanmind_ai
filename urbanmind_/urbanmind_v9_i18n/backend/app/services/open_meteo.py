"""
Open-Meteo weather API integration for UrbanMind.

Open-Meteo (https://open-meteo.com) is:
  - Completely free, no API key needed
  - Returns 7-day hourly forecasts
  - Uses WMO weather codes (standard)

Flow:
  1. Admin enters a location string (e.g. "Casablanca" or "Downtown Los Angeles")
  2. We geocode it via Open-Meteo's geocoding API (also free)
  3. We fetch the 7-day forecast for those coordinates
  4. We interpret WMO codes → WeatherType + severity
  5. We return structured forecast data the risk engine can use
"""
import httpx
from datetime import date, timedelta
from typing import Optional
from dataclasses import dataclass

# ── WMO weather code → (WeatherType, severity label) ─────────────────────────
# Reference: https://open-meteo.com/en/docs#weathervariables
WMO_TO_IMPACT: dict[int, tuple[str, str]] = {
    # Clear / partly cloudy — no significant risk
    0:  ("none",       "low"),
    1:  ("none",       "low"),
    2:  ("none",       "low"),
    3:  ("none",       "low"),
    # Fog
    45: ("none",       "low"),
    48: ("none",       "low"),
    # Drizzle
    51: ("heavy_rain", "low"),
    53: ("heavy_rain", "low"),
    55: ("heavy_rain", "moderate"),
    # Rain
    61: ("heavy_rain", "low"),
    63: ("heavy_rain", "moderate"),
    65: ("heavy_rain", "high"),
    # Freezing rain
    66: ("snow",       "moderate"),
    67: ("snow",       "high"),
    # Snow
    71: ("snow",       "low"),
    73: ("snow",       "moderate"),
    75: ("snow",       "high"),
    77: ("snow",       "moderate"),
    # Showers
    80: ("heavy_rain", "low"),
    81: ("heavy_rain", "moderate"),
    82: ("heavy_rain", "high"),
    # Snow showers
    85: ("snow",       "moderate"),
    86: ("snow",       "high"),
    # Thunderstorm
    95: ("storm",      "high"),
    96: ("storm",      "high"),
    99: ("storm",      "critical"),
}

# Aggregation: worst WMO code seen over N hours qualifies the day
SEVERITY_ORDER = ["low", "moderate", "high", "critical"]


def _dominant_impact(codes: list[int]) -> tuple[str, str]:
    """Return the worst (weather_type, severity) seen across a list of hourly codes."""
    best_type = "none"
    best_sev = "low"
    for code in codes:
        wtype, sev = WMO_TO_IMPACT.get(code, ("none", "low"))
        if wtype == "none":
            continue
        if best_type == "none":
            best_type = wtype
        # Escalate severity
        if SEVERITY_ORDER.index(sev) > SEVERITY_ORDER.index(best_sev):
            best_sev = sev
            best_type = wtype
    return best_type, best_sev


@dataclass
class DailyWeatherRisk:
    date: date
    weather_type: str      # heavy_rain / snow / storm / none
    severity: str          # low / moderate / high / critical
    max_precipitation_mm: float
    max_windspeed_kmh: float
    wmo_code: int
    description: str       # human-readable


@dataclass
class LocationForecast:
    location_name: str
    latitude: float
    longitude: float
    days: list[DailyWeatherRisk]
    error: Optional[str] = None


async def geocode(location: str) -> Optional[dict]:
    """
    Geocode a location name using Open-Meteo's geocoding API.
    Returns {"name": ..., "lat": ..., "lon": ...} or None.
    """
    url = "https://geocoding-api.open-meteo.com/v1/search"
    params = {"name": location, "count": 1, "language": "en", "format": "json"}
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
            results = data.get("results", [])
            if not results:
                return None
            r = results[0]
            return {
                "name": r.get("name", location),
                "country": r.get("country", ""),
                "lat": r["latitude"],
                "lon": r["longitude"],
            }
    except Exception as e:
        return None


async def fetch_forecast(lat: float, lon: float, days: int = 7) -> Optional[dict]:
    """
    Fetch daily + hourly forecast from Open-Meteo.
    Returns raw JSON or None on error.
    """
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "daily": "weathercode,precipitation_sum,windspeed_10m_max,precipitation_probability_max",
        "hourly": "weathercode",
        "forecast_days": days,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            return resp.json()
    except Exception as e:
        return None


def _wmo_description(code: int, severity: str) -> str:
    descriptions = {
        "none":       "Clear or partly cloudy — no significant risk",
        "heavy_rain": {
            "low":      "Light rain expected",
            "moderate": "Moderate rain — drainage systems under mild stress",
            "high":     "Heavy rain — flooding and drainage risk",
            "critical": "Extreme precipitation — emergency drainage response needed",
        },
        "snow": {
            "low":      "Light snow — monitor road conditions",
            "moderate": "Moderate snow — road hazard and electrical risk",
            "high":     "Heavy snow — significant road and electrical infrastructure risk",
            "critical": "Extreme snow — emergency conditions",
        },
        "storm": {
            "low":      "Mild storm — monitor electrical systems",
            "moderate": "Storm conditions — electrical and road debris risk",
            "high":     "Severe storm — electrical failures and road blockages likely",
            "critical": "Extreme storm — emergency conditions, immediate action required",
        },
    }
    wtype, _ = WMO_TO_IMPACT.get(code, ("none", "low"))
    d = descriptions.get(wtype, "Weather event")
    if isinstance(d, dict):
        return d.get(severity, d.get("moderate", "Weather event"))
    return d


async def get_location_forecast(location: str, days: int = 7) -> LocationForecast:
    """
    Full pipeline: geocode → fetch → parse → return structured forecast.
    """
    # Step 1: Geocode
    geo = await geocode(location)
    if not geo:
        return LocationForecast(
            location_name=location, latitude=0, longitude=0, days=[],
            error=f"Could not find location: '{location}'. Try a more specific name (e.g. city + country)."
        )

    # Step 2: Fetch forecast
    raw = await fetch_forecast(geo["lat"], geo["lon"], days)
    if not raw:
        return LocationForecast(
            location_name=geo["name"], latitude=geo["lat"], longitude=geo["lon"],
            days=[], error="Failed to fetch weather forecast. Please try again."
        )

    # Step 3: Parse daily data
    daily = raw.get("daily", {})
    dates_str  = daily.get("time", [])
    wmo_codes  = daily.get("weathercode", [])
    precip     = daily.get("precipitation_sum", [])
    wind       = daily.get("windspeed_10m_max", [])

    result_days: list[DailyWeatherRisk] = []
    for i, d_str in enumerate(dates_str):
        code   = int(wmo_codes[i]) if i < len(wmo_codes) else 0
        prec   = float(precip[i])  if i < len(precip) and precip[i] is not None else 0.0
        wspd   = float(wind[i])    if i < len(wind) and wind[i] is not None else 0.0
        wtype, sev = WMO_TO_IMPACT.get(code, ("none", "low"))

        # ── Precipitation thresholds (mm/day) ─────────────────────────────
        # Based on WMO infrastructure risk standards:
        #   > 60 mm/day  → critical (flash flood risk)
        #   > 30 mm/day  → high    (significant drainage stress)
        #   > 15 mm/day  → moderate (elevated road and drainage risk)
        #   > 5  mm/day  → low     (minor impact)
        if prec > 60:
            sev = "critical"; wtype = "flood" if wtype == "heavy_rain" else wtype
        elif prec > 30:
            sev = max(sev, "high",     key=SEVERITY_ORDER.index)
        elif prec > 15:
            sev = max(sev, "moderate", key=SEVERITY_ORDER.index)
        elif prec > 5 and wtype == "heavy_rain":
            sev = max(sev, "low",      key=SEVERITY_ORDER.index)

        # ── Wind speed thresholds (km/h) ────────────────────────────────
        # > 80 km/h  → critical storm conditions
        # > 60 km/h  → high wind, electrical hazard likely
        # > 40 km/h  → moderate, monitor infrastructure
        if wspd > 80:
            sev = "critical"; wtype = "storm" if wtype != "storm" else wtype
        elif wspd > 60:
            sev = max(sev, "high",     key=SEVERITY_ORDER.index)
            if wtype not in ("storm",): wtype = "storm"
        elif wspd > 40:
            sev = max(sev, "moderate", key=SEVERITY_ORDER.index)

        result_days.append(DailyWeatherRisk(
            date=date.fromisoformat(d_str),
            weather_type=wtype,
            severity=sev,
            max_precipitation_mm=prec,
            max_windspeed_kmh=wspd,
            wmo_code=code,
            description=_wmo_description(code, sev),
        ))

    display_name = geo["name"]
    if geo.get("country"):
        display_name = f"{geo['name']}, {geo['country']}"

    return LocationForecast(
        location_name=display_name,
        latitude=geo["lat"],
        longitude=geo["lon"],
        days=result_days,
    )
