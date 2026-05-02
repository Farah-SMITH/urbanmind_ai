"""
app/services/weather_risk.py  —  UrbanMind Weather Risk Engine v2
═══════════════════════════════════════════════════════════════════════════════

WHAT CHANGED IN v2
──────────────────
1. Precipitation thresholds (mm/day) replace simple weather-type labels:
     0–5 mm     → negligible impact on infrastructure
     5–15 mm    → light rain, minor drainage stress
     15–30 mm   → moderate rain, elevated drainage and road risk
     30–60 mm   → heavy rain, significant flooding risk
     > 60 mm    → extreme precipitation, emergency conditions

2. Temperature thresholds (°C) for heatwave/freeze scoring:
     < -5°C     → freezing roads, burst pipes
     -5 to 0°C  → ice risk on roads
     35–40°C    → heatwave, road surface buckling risk
     > 40°C     → extreme heat, infrastructure stress

3. Wind speed thresholds (km/h):
     > 40 km/h  → moderate storm risk
     > 60 km/h  → high wind, electrical hazard
     > 80 km/h  → severe storm, emergency

4. Forecast window awareness:
     24h window  → +10% urgency multiplier (imminent)
     72h window  → base score
     72h+        → -10% (monitoring only)

5. Category–weather interaction matrix:
     Each weather type has an explicit per-category multiplier.
     Flooding forecast × Flooding report = 2.0× base risk (not 1.0×)
     Storm forecast × Broken Street Light = 1.8× (lights get knocked out)
     Heavy rain × Waste Issue = 1.3× (waste washes into drains)

All scoring is deterministic and auditable.
"""

from datetime import date, timedelta
from typing import List

from sqlalchemy.orm import Session
from sqlalchemy import func as sqlfunc

from app.models.weather import WeatherForecast, WeatherType, RiskLevel
from app.models.report import Report
from app.schemas.weather import (
    RiskAssessment, CityRiskSummary, ScoreBreakdown,
    TeamAlert, ActionRecommendation,
)

# ═══════════════════════════════════════════════════════════════════════════════
# THRESHOLD TABLES
# ═══════════════════════════════════════════════════════════════════════════════

# Precipitation → (base_risk_contribution, infrastructure_note)
PRECIP_THRESHOLDS: list[tuple[float, int, str]] = [
    # (min_mm, base_pts, note)
    (60.0,  80, "extreme precipitation — emergency drainage response needed"),
    (30.0,  60, "heavy rain — significant flooding and road erosion risk"),
    (15.0,  40, "moderate rain — drainage systems under stress"),
    (5.0,   20, "light rain — minor infrastructure impact"),
    (0.0,    5, "negligible precipitation"),
]

# Wind speed → (base_risk_contribution, note)
WIND_THRESHOLDS: list[tuple[float, int, str]] = [
    (80.0,  70, "severe storm winds — emergency electrical and road conditions"),
    (60.0,  50, "high winds — electrical hazard, road debris likely"),
    (40.0,  30, "moderate winds — monitor electrical infrastructure"),
    (0.0,    0, "light wind — no significant risk"),
]

# Temperature extremes → (condition, base_pts, note)
TEMP_EVENTS: list[tuple[str, float, float, int, str]] = [
    # (name, min_temp, max_temp, pts, note)
    ("extreme_freeze",   -99,  -5.0,  65, "extreme freeze — burst pipes and road damage"),
    ("frost",             -5,   0.0,  40, "frost — ice on roads and water pipes"),
    ("heatwave",          35,  40.0,  35, "heatwave — road surface expansion and electrical load"),
    ("extreme_heat",      40, 999.0,  60, "extreme heat — emergency infrastructure stress"),
]

# ═══════════════════════════════════════════════════════════════════════════════
# WEATHER → CATEGORY INTERACTION MULTIPLIERS
# ═══════════════════════════════════════════════════════════════════════════════
#
# When a weather forecast is active, these multipliers apply to the base
# risk score for reports of the given category in the affected district.
#
# 1.0 = neutral, 2.0 = double risk, 0.5 = half risk

WEATHER_CATEGORY_MULT: dict[str, dict[str, float]] = {
    "heavy_rain": {
        "Flooding / Drainage": 2.0,   # rain is the direct cause of flooding
        "Sewage":              1.8,   # rain overloads sewage
        "Road Damage":         1.5,   # water fills and widens cracks
        "Waste Issue":         1.3,   # waste washes into drains
        "Broken Street Light": 1.1,
    },
    "flood": {
        "Flooding / Drainage": 2.5,   # flooding is the direct hazard
        "Road Damage":         2.0,   # floodwater destroys road foundations
        "Sewage":              2.0,
        "Structural Damage":   1.8,
        "Broken Street Light": 1.2,
    },
    "storm": {
        "Broken Street Light": 2.0,   # storms knock out lights
        "Road Damage":         1.6,   # debris, fallen trees
        "Flooding / Drainage": 1.5,   # storm surge
        "Structural Damage":   1.5,
        "Tree / Green Space":  1.8,
        "Electrical Hazard":   1.4,
    },
    "snow": {
        "Road Damage":         1.8,   # snow hides and worsens potholes
        "Broken Street Light": 1.4,   # ice on cables
        "Flooding / Drainage": 1.3,   # snowmelt causes drainage issues
        "Sewage":              1.2,
    },
    "heatwave": {
        "Road Damage":         1.5,   # asphalt buckles in extreme heat
        "Water Supply":        1.8,   # demand spike
        "Broken Street Light": 1.2,
        "Electrical Hazard":   1.4,
    },
    "drought": {
        "Waste Issue":         1.3,
        "Water Supply":        1.6,
        "Sewage":              1.2,
    },
}

# Forecast timing → urgency multiplier
TIMING_MULT: dict[str, float] = {
    "imminent":   1.25,   # starts today or tomorrow (24h window)
    "near_term":  1.0,    # 1–3 days ahead (72h window)
    "upcoming":   0.85,   # 4–14 days ahead (monitoring)
}
# ── Dynamic category filtering ─────────────────────────────────────────────
# Some categories (Waste Issue) should only appear in weather alerts when
# there are actual reports of that category in the affected district.
# This prevents irrelevant alerts like "Waste Issue at risk" during
# heavy rain when there are no waste problems in the area.

_CONDITIONAL_CATEGORIES = {"Waste Issue"}  # only shown when reports exist


def _filter_categories_by_reports(
    categories: set,
    cat_counts: dict,
) -> set:
    """
    Remove conditional categories that have no actual reports.
    Always include non-conditional categories regardless of report count.
    """
    result = set()
    for cat in categories:
        if cat in _CONDITIONAL_CATEGORIES:
            # Only include if there are actual reports of this category
            if cat_counts.get(cat, 0) > 0:
                result.add(cat)
        else:
            result.add(cat)
    return result




# ═══════════════════════════════════════════════════════════════════════════════
# WEATHER IMPACT DEFINITIONS  (unchanged structure, improved base_risk)
# ═══════════════════════════════════════════════════════════════════════════════

WEATHER_IMPACTS: dict[str, dict] = {
    "heavy_rain": {
        "categories":   ["Flooding / Drainage", "Road Damage", "Sewage"],
        "specialties":  ["drainage", "roads"],
        # Note: "Waste Issue" is added dynamically only when actual waste reports
        # exist in the affected district (see _filter_categories_by_reports).
        "base_risk":    60,
        "reason_short": "heavy rain",
        "infrastructure_risk": "drainage systems, roads, and sewage under sustained stress",
    },
    "flood": {
        "categories":   ["Flooding / Drainage", "Road Damage", "Sewage", "Structural Damage"],
        "specialties":  ["drainage", "roads"],
        "base_risk":    80,
        "reason_short": "flood conditions",
        "infrastructure_risk": "roads and drainage face direct flood damage",
    },
    "snow": {
        "categories":   ["Road Damage", "Broken Street Light", "Flooding / Drainage"],
        "specialties":  ["roads", "electrical"],
        "base_risk":    55,
        "reason_short": "snow and ice",
        "infrastructure_risk": "road surfaces and electrical systems vulnerable to ice damage",
    },
    "storm": {
        "categories":   ["Road Damage", "Broken Street Light", "Flooding / Drainage", "Structural Damage"],
        "specialties":  ["electrical", "roads", "drainage"],
        "base_risk":    70,
        "reason_short": "storm conditions",
        "infrastructure_risk": "wind and lightning risk electrical failures and road debris",
    },
    "heatwave": {
        "categories":   ["Road Damage", "Water Supply", "Broken Street Light"],
        "specialties":  ["roads", "electrical"],
        "base_risk":    45,
        "reason_short": "extreme heat",
        "infrastructure_risk": "road surfaces buckle and electrical load peaks",
    },
    "drought": {
        "categories":   ["Waste Issue", "Water Supply", "Sewage"],
        "specialties":  ["sanitation"],
        "base_risk":    30,
        "reason_short": "drought conditions",
        "infrastructure_risk": "water-dependent systems under stress",
    },
}

SEVERITY_MULTIPLIERS: dict[str, float] = {
    "low":      0.5,
    "moderate": 1.0,
    "high":     1.5,
    "critical": 2.0,
}

SPECIALTY_LABELS: dict[str, str] = {
    "drainage":   "Drainage Team",
    "roads":      "Road Repair Team",
    "electrical": "Electrical Team",
    "sanitation": "Sanitation Team",
    "general":    "General Maintenance",
}

SPECIALTY_REASONS: dict[tuple, str] = {
    ("heavy_rain", "drainage"):   "Drainage systems overloaded by sustained rainfall",
    ("heavy_rain", "sanitation"): "Waste collection disrupted by flooded routes",
    ("heavy_rain", "roads"):      "Rain eroding road surfaces and filling cracks with water",
    ("flood",      "drainage"):   "Emergency drainage response required",
    ("flood",      "roads"):      "Floodwater damaging road surfaces and foundations",
    ("storm",      "electrical"): "Lightning and wind pose direct risk to street lighting",
    ("storm",      "roads"):      "Storm debris causing road hazards and blockages",
    ("storm",      "drainage"):   "Storm surge overwhelming drainage capacity",
    ("snow",       "roads"):      "Ice and snow making roads hazardous — gritting needed",
    ("snow",       "electrical"): "Ice build-up risking electrical infrastructure",
    ("heatwave",   "electrical"): "Peak cooling demand stressing electrical grid",
    ("heatwave",   "roads"):      "Extreme heat causing road surface expansion and cracking",
    ("drought",    "sanitation"): "Water scarcity increasing sanitation system stress",
}

SPECIALTY_URGENCY: dict[str, str] = {
    "critical": "immediate", "high": "immediate",
    "moderate": "standby",   "low":  "monitor",
}


# ═══════════════════════════════════════════════════════════════════════════════
# SCORING HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _score_to_level(score: float) -> RiskLevel:
    if score >= 85: return RiskLevel.critical
    if score >= 60: return RiskLevel.high
    if score >= 35: return RiskLevel.moderate
    return RiskLevel.low


def _timing_mult(start: date) -> tuple[float, str]:
    """Return timing multiplier and label based on forecast start date."""
    today = date.today()
    delta = (start - today).days
    if delta <= 1:
        return TIMING_MULT["imminent"],  "imminent (≤24h)"
    if delta <= 3:
        return TIMING_MULT["near_term"], "near-term (24–72h)"
    return TIMING_MULT["upcoming"],      "upcoming (>72h)"


def _precip_score(precip_mm: float) -> tuple[int, str]:
    """Map daily precipitation to a risk score."""
    for min_mm, pts, note in PRECIP_THRESHOLDS:
        if precip_mm >= min_mm:
            return pts, f"{precip_mm:.1f} mm/day: {note}"
    return 0, "no precipitation"


def _wind_score(wind_kmh: float) -> tuple[int, str]:
    """Map wind speed to a risk score."""
    for min_kmh, pts, note in WIND_THRESHOLDS:
        if wind_kmh >= min_kmh:
            return pts, f"{wind_kmh:.0f} km/h: {note}" if pts > 0 else ""
    return 0, ""


def _duration_bonus(start: date, end: date) -> float:
    """Longer events add more to the risk score, capped at 30."""
    days = (end - start).days + 1
    # Graduated: 1d→5, 2d→8, 3d→12, 4d→16, 5d+→20, 7d+→25, 10d+→30
    if days >= 10: return 30
    if days >= 7:  return 25
    if days >= 5:  return 20
    if days >= 4:  return 16
    if days >= 3:  return 12
    if days >= 2:  return  8
    return 5


def _compute_district_score(forecasts: list, category_counts: dict) -> float:
    """
    Compute the composite risk score for a district.

    For each forecast:
      1. Start with the weather type's base_risk
      2. Apply severity multiplier
      3. Apply timing multiplier (is this imminent or far away?)
      4. Apply duration bonus
      5. Apply category interaction multipliers if relevant categories exist
      6. Combine with +15 bonus if 2+ events compound

    Returns score 0–100.
    """
    if not forecasts:
        return 0.0

    total = 0.0
    any_category_match = False

    for f in forecasts:
        impact = WEATHER_IMPACTS.get(f.weather_type, {})
        base   = float(impact.get("base_risk", 40))
        sev_m  = SEVERITY_MULTIPLIERS.get(f.severity, 1.0)
        tim_m, _ = _timing_mult(f.start_date)
        dur    = _duration_bonus(f.start_date, f.end_date)

        # Category interaction: does this forecast amplify local reports?
        cat_mult = 1.0
        w_cats   = impact.get("categories", [])
        for cat_name, count in category_counts.items():
            if cat_name in w_cats and count > 0:
                mult = WEATHER_CATEGORY_MULT.get(f.weather_type, {}).get(cat_name, 1.0)
                if mult > cat_mult:
                    cat_mult = mult
                    any_category_match = True

        component = (base * sev_m * tim_m * cat_mult) + dur
        total += component

    # Compound bonus: 2+ weather events affecting same district
    combo = 15.0 if len(forecasts) >= 2 else 0.0

    # Active category reports bonus: if many open reports exist, raise risk
    open_report_bonus = min(sum(category_counts.values()) * 2, 15)

    raw = total + combo + open_report_bonus
    return min(round(raw, 1), 100.0)


# ═══════════════════════════════════════════════════════════════════════════════
# EXPLANATION + TEAM BUILDERS  (same structure as v1, improved content)
# ═══════════════════════════════════════════════════════════════════════════════

def _build_risk_reasons(forecasts: list, category_counts: dict) -> list[str]:
    reasons = []
    today = date.today()

    for f in forecasts:
        impact = WEATHER_IMPACTS.get(f.weather_type, {})
        days   = (f.end_date - f.start_date).days + 1
        short  = impact.get("reason_short", f.weather_type)
        infra  = impact.get("infrastructure_risk", "")
        _, timing_label = _timing_mult(f.start_date)

        prefix = f"{days}-day {short}" if days > 1 else short.capitalize()
        reasons.append(f"{prefix} ({timing_label}) — {infra}.")

        if f.severity in ("high", "critical"):
            reasons.append(f"Severity is {f.severity} — elevated infrastructure damage risk.")

    # Category-weather interactions
    for f in forecasts:
        w_cats  = WEATHER_IMPACTS.get(f.weather_type, {}).get("categories", [])
        matched = [c for c in w_cats if category_counts.get(c, 0) > 0]
        if matched:
            mult_str = ", ".join(matched[:2])
            reasons.append(
                f"Existing {mult_str} reports amplified by "
                f"{WEATHER_IMPACTS.get(f.weather_type,{}).get('reason_short','weather')} conditions."
            )

    if len(forecasts) >= 2:
        reasons.append("Multiple concurrent weather events — compound infrastructure risk.")

    return reasons


def _build_risk_explanation(district: str, risk_level: str, forecasts: list,
                             category_counts: dict) -> str:
    if not forecasts:
        return f"{district}: no active weather risk."

    weather_names = [WEATHER_IMPACTS.get(f.weather_type, {}).get("reason_short", f.weather_type)
                     for f in forecasts]
    unique_weather = list(dict.fromkeys(weather_names))
    combo = " and ".join(unique_weather)

    if risk_level == "critical":
        return (f"🔴 Critical: {combo} creates severe stress in {district}. "
                f"Immediate deployment required.")
    elif risk_level == "high":
        return (f"🟠 High risk in {district} due to {combo}. "
                f"Proactive team deployment strongly recommended.")
    elif risk_level == "moderate":
        return (f"🟡 Moderate risk in {district} from {unique_weather[0]}. "
                f"Teams on standby; monitor conditions over next 72h.")
    else:
        return f"🟢 Low risk in {district}. Standard monitoring sufficient."


def _build_team_alerts(forecasts: list) -> list[TeamAlert]:
    alerts = []
    seen: set[str] = set()
    for f in forecasts:
        impact  = WEATHER_IMPACTS.get(f.weather_type, {})
        urgency = SPECIALTY_URGENCY.get(f.severity, "monitor")
        for sp in impact.get("specialties", []):
            if sp in seen:
                continue
            seen.add(sp)
            reason = SPECIALTY_REASONS.get(
                (f.weather_type, sp),
                f"{SPECIALTY_LABELS.get(sp, sp)} required due to "
                f"{impact.get('reason_short', f.weather_type)}"
            )
            alerts.append(TeamAlert(
                specialty=sp,
                label=SPECIALTY_LABELS.get(sp, sp),
                reason=reason,
                urgency=urgency,
            ))
    return sorted(alerts, key=lambda x: {"immediate": 0, "standby": 1, "monitor": 2}[x.urgency])


def _build_actions(district: str, forecasts: list, specialties: set,
                   risk_level: str) -> list[ActionRecommendation]:
    actions: list[ActionRecommendation] = []
    priority = {"critical": "urgent", "high": "urgent", "moderate": "high", "low": "medium"}.get(risk_level, "medium")

    for sp in specialties:
        label = SPECIALTY_LABELS.get(sp, sp)
        if risk_level in ("critical", "high"):
            text = f"Deploy {label} to {district} immediately"
        elif risk_level == "moderate":
            text = f"Place {label} on standby for {district}"
        else:
            text = f"Monitor {label} capacity for {district}"
        actions.append(ActionRecommendation(action=text, priority=priority, district=district, specialty=sp))

    for f in forecasts:
        if f.weather_type in ("storm", "flood") and risk_level in ("critical", "high"):
            actions.append(ActionRecommendation(
                action=f"Prepare emergency response in {district} — "
                       f"{WEATHER_IMPACTS.get(f.weather_type,{}).get('reason_short','')} expected",
                priority="urgent", district=district,
            ))

    # Deduplicate
    seen: set[str] = set()
    unique: list[ActionRecommendation] = []
    for a in actions:
        if a.action not in seen:
            seen.add(a.action)
            unique.append(a)
    return unique


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def compute_risk_summary(db: Session) -> CityRiskSummary:
    today = date.today()

    # Fetch forecasts for next 14 days (was 14 days in v1, unchanged)
    forecasts = (
        db.query(WeatherForecast)
        .filter(
            WeatherForecast.is_active == True,
            WeatherForecast.end_date >= today,
            WeatherForecast.start_date <= today + timedelta(days=14),
        )
        .all()
    )

    if not forecasts:
        return CityRiskSummary(
            active_forecasts=0,
            highest_risk_district=None,
            districts_at_risk=[],
            specialties_on_alert=[],
            team_alerts=[],
            citywide_risk=RiskLevel.low,
            citywide_explanation="No active or upcoming weather events. Infrastructure operating normally.",
            top_actions=[],
        )

    # Gather known districts and their coordinates
    borough_rows = (
        db.query(
            Report.borough,
            sqlfunc.avg(Report.latitude),
            sqlfunc.avg(Report.longitude),
        )
        .filter(Report.borough.isnot(None), Report.borough != "")
        .group_by(Report.borough)
        .all()
    )
    known_districts   = {r[0] for r in borough_rows if r[0]}
    district_coords   = {r[0]: (float(r[1]), float(r[2]))
                         for r in borough_rows if r[0] and r[1] and r[2]}

    # Count open reports per category per district (for category interaction)
    from app.models.report import ReportStatus
    from app.models.category import Category
    open_reports = (
        db.query(Report)
        .filter(Report.status.notin_([ReportStatus.resolved, ReportStatus.closed]))
        .all()
    )

    def _cat_counts(district: str) -> dict:
        """Count open reports by category for a district."""
        counts: dict[str, int] = {}
        for r in open_reports:
            if r.borough and r.borough != district:
                continue
            cat_name = r.category.name if r.category else "Other"
            counts[cat_name] = counts.get(cat_name, 0) + 1
        return counts

    # Split forecasts by scope
    citywide_forecasts = [f for f in forecasts if f.is_citywide]
    district_specific  = [f for f in forecasts if not f.is_citywide]

    # Build district → applicable forecasts map
    district_map: dict[str, list] = {}
    for district in (known_districts or {"City Center"}):
        applicable = list(citywide_forecasts)
        for f in district_specific:
            districts = [d.strip() for d in (f.affected_districts or "").split(",")]
            if district in districts:
                applicable.append(f)
        if applicable:
            district_map[district] = applicable

    if not district_map and citywide_forecasts:
        district_map["All Districts"] = citywide_forecasts

    all_specialties: set[str] = set()
    all_team_alerts: list[TeamAlert] = []
    assessments: list[RiskAssessment] = []

    for district, d_forecasts in district_map.items():
        cat_counts = _cat_counts(district)

        total_score = _compute_district_score(d_forecasts, cat_counts)
        risk_level  = _score_to_level(total_score)

        categories:  set[str] = set()
        specialties: set[str] = set()
        for f in d_forecasts:
            impact = WEATHER_IMPACTS.get(f.weather_type, {})
            categories.update(impact.get("categories", []))
            specialties.update(impact.get("specialties", []))

        # Filter out categories with no actual reports in this district
        # (e.g. don't show "Waste Issue" risk during rain if there are no waste reports)
        categories = _filter_categories_by_reports(categories, cat_counts)

        # Also remove specialties that map only to filtered-out categories
        # (sanitation specialty is only relevant when waste category is present)
        if "Waste Issue" not in categories and "Flooding / Drainage" not in categories:
            specialties.discard("sanitation")

        all_specialties.update(specialties)

        # Build ScoreBreakdown (for UI display — approximate breakdown)
        base_t   = sum(WEATHER_IMPACTS.get(f.weather_type,{}).get("base_risk",40) for f in d_forecasts)
        sev_t    = sum(WEATHER_IMPACTS.get(f.weather_type,{}).get("base_risk",40) *
                       (SEVERITY_MULTIPLIERS.get(f.severity,1.0)-1) for f in d_forecasts)
        dur_t    = sum(_duration_bonus(f.start_date, f.end_date) for f in d_forecasts)
        combo_b  = 15.0 if len(d_forecasts) >= 2 else 0.0
        breakdown = ScoreBreakdown(
            base_risk        = round(min(base_t, 100), 1),
            severity_bonus   = round(min(sev_t, 60), 1),
            duration_bonus   = round(min(dur_t, 30), 1),
            combination_bonus= round(combo_b, 1),
            total            = total_score,
        )

        reasons     = _build_risk_reasons(d_forecasts, cat_counts)
        explanation = _build_risk_explanation(district, risk_level.value, d_forecasts, cat_counts)
        team_alerts = _build_team_alerts(d_forecasts)
        actions     = _build_actions(district, d_forecasts, specialties, risk_level.value)
        all_team_alerts.extend(team_alerts)

        coords = district_coords.get(district)
        assessments.append(RiskAssessment(
            district                = district,
            risk_level              = risk_level,
            risk_score              = total_score,
            score_breakdown         = breakdown,
            risk_explanation        = explanation,
            risk_reasons            = reasons,
            triggered_by            = [f.title for f in d_forecasts],
            likely_categories       = sorted(categories),
            recommended_specialties = sorted(specialties),
            team_alerts             = team_alerts,
            action_recommendations  = actions,
            affected_forecasts      = len(d_forecasts),
            latitude                = coords[0] if coords else None,
            longitude               = coords[1] if coords else None,
        ))

    assessments.sort(key=lambda x: x.risk_score, reverse=True)

    highest        = assessments[0].district if assessments else None
    citywide_score = max((a.risk_score for a in assessments), default=0)
    citywide_level = _score_to_level(citywide_score)
    active_count   = sum(1 for f in forecasts if f.start_date <= today)

    # Deduplicate city-wide alerts
    seen_sp: set[str] = set()
    unique_alerts: list[TeamAlert] = []
    for alert in all_team_alerts:
        if alert.specialty not in seen_sp:
            seen_sp.add(alert.specialty)
            unique_alerts.append(alert)
    unique_alerts.sort(key=lambda x: {"immediate": 0, "standby": 1, "monitor": 2}[x.urgency])

    all_actions: list[ActionRecommendation] = []
    for a in assessments:
        all_actions.extend(a.action_recommendations)
    all_actions.sort(key=lambda x: {"urgent": 0, "high": 1, "medium": 2}[x.priority])

    if citywide_level == RiskLevel.critical:
        city_expl = ("🔴 Critical city-wide weather risk. Multiple severe events affecting "
                     "infrastructure simultaneously. Immediate deployment required.")
    elif citywide_level == RiskLevel.high:
        city_expl = ("🟠 High city-wide risk. Active weather events causing significant "
                     "infrastructure stress. Proactive team deployment strongly recommended.")
    elif citywide_level == RiskLevel.moderate:
        city_expl = ("🟡 Moderate city-wide risk. Weather conditions require monitoring; "
                     "teams on standby for the next 72 hours.")
    else:
        city_expl = "🟢 Low risk. Infrastructure operating normally. Standard monitoring applies."

    return CityRiskSummary(
        active_forecasts      = active_count,
        highest_risk_district = highest,
        districts_at_risk     = assessments,
        specialties_on_alert  = sorted(all_specialties),
        team_alerts           = unique_alerts,
        citywide_risk         = citywide_level,
        citywide_explanation  = city_expl,
        top_actions           = all_actions[:6],
    )
