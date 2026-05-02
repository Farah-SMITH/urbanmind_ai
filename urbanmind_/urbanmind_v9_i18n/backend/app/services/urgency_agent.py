"""
app/services/urgency_agent.py  —  UrbanMind AI Urgency Agent v8
═══════════════════════════════════════════════════════════════════════════════

WHAT CHANGED IN v8
──────────────────
1. Cat×Severity table re-calibrated: high/critical scores raised so that
   high severity + corroborating signal (photo OR keywords) reliably reaches High.
   Without any corroboration, high severity alone stays Medium — intentional.

2. Weather integration: if there is an active weather forecast that matches
   this report's category (e.g. flooding forecast + Flooding report), the
   agent adds a weather boost (0–10 pts) to the raw score and notes it.
   This means the same pothole is more urgent when heavy rain is incoming.

3. Score distribution target (typical citizen, no GPS, plain description):
   Low    ≈ 20% of reports  (no photo, low-risk cat, low severity)
   Medium ≈ 45% of reports  (photo OR medium-high severity, no keywords)
   High   ≈ 25% of reports  (photo + high severity, OR danger keywords)
   Critical ≈ 10% (photo + keywords + sensitive location, OR life-threatening cat)

SCORING MODEL
─────────────
  image_score    0–25   file-size proxy; independent of citizen severity
  location_score 0–25   Nominatim GPS → text heuristic
  text_score     0–25   tiered keyword scan (EN/FR/Darija)
  category_score 0–25   category × severity × age, now with weather boost

THRESHOLDS (unchanged from v7)
  raw ≥ 65 → Critical
  raw ≥ 42 → High
  raw ≥ 20 → Medium
  raw <  20 → Low

SAFEGUARDS (unchanged from v7)
  SF1: Electrical/Sewage/Structural + high/critical + photo → Critical
  SF2: Electrical/Sewage/Structural + medium + photo → High
  SF3: Flooding + high/critical → High minimum
  SF4: 3+ modules ≥ 16/25 → compound boost
"""

from __future__ import annotations

import json
import logging
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.models.report import Report
from app.models.category import Category
from app.core.config import settings

logger = logging.getLogger(__name__)
_RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}


# ═══════════════════════════════════════════════════════════════════════════════
# MODULE 1 — IMAGE DAMAGE ESTIMATION  (0–25)
# ═══════════════════════════════════════════════════════════════════════════════
# File size is the only practical proxy without a vision API.
# Citizen severity does NOT influence this score.
#
# Size bands (calibrated):
#   ≤ 30 KB  →  9 pts  thumbnail / screenshot — weak evidence
#   30–150 KB → 11 pts  standard compressed photo
#   150–500 KB→ 18 pts  good mobile field photo
#   > 500 KB  → 22 pts  high-res detailed photo — strong evidence
#
# +3 bonus if category is in the high-risk set.
# Maximum image score = 25.

_IMG_HIGH_RISK = {
    "Road Damage", "Flooding / Drainage", "Electrical Hazard",
    "Sewage", "Water Supply", "Structural Damage",
}
_SIZE_SCORE = [
    (500, 22),
    (150, 18),
    (30,  11),
    (0,    9),
]


def score_image(photo_url: Optional[str], category_name: str) -> tuple[int, str]:
    """Independent of citizen severity. Returns (0–25, note)."""
    if not photo_url:
        return 0, (
            "No photo — visual evidence absent. "
            "Scoring from text and category only."
        )

    base = 0
    size_note = ""
    try:
        fname = Path(photo_url.lstrip("/")).name
        local = Path(settings.UPLOAD_DIR) / fname
        if local.exists():
            kb = local.stat().st_size / 1024
            for threshold, pts in _SIZE_SCORE:
                if kb > threshold:
                    base = pts
                    size_note = f"Photo {kb:.0f} KB → {pts} pts."
                    break
        else:
            base = 14
            size_note = "Photo stored (size unavailable) → 14 pts."
    except Exception as exc:
        logger.debug("Photo size: %s", exc)
        base = 12
        size_note = "Photo stored → 12 pts."

    bonus = 3 if category_name in _IMG_HIGH_RISK else 0
    score = min(base + bonus, 25)
    return score, (
        f"{size_note}"
        f"{' High-risk category +3.' if bonus else ''}"
    )


# ═══════════════════════════════════════════════════════════════════════════════
# MODULE 2 — LOCATION SENSITIVITY  (0–25)
# ═══════════════════════════════════════════════════════════════════════════════

_CRIT_AMENITIES = {
    "hospital", "clinic", "emergency", "fire_station", "police",
    "school", "kindergarten", "university", "college",
    "bus_station", "train_station",
}
_HIGH_AMENITIES = {
    "pharmacy", "bank", "post_office", "community_centre",
    "library", "place_of_worship", "fuel", "marketplace",
}
_MAJOR_ROADS = {
    "primary", "secondary", "trunk", "motorway",
    "primary_link", "secondary_link",
}
_SENSITIVE_WORDS = [
    "hospital", "school", "clinic", "university", "station",
    "centre", "center", "downtown", "market", "intersection",
    "école", "hôpital", "université", "gare", "carrefour",
    "مدرسة", "مستشفى", "جامعة", "محطة", "سوق",
    "medina", "souk",
]


def _nominatim(lat: float, lon: float) -> list[str]:
    try:
        r = httpx.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"lat": lat, "lon": lon, "format": "jsonv2",
                    "zoom": 17, "addressdetails": 1, "extratags": 1},
            headers={"User-Agent": "UrbanMind/8.0"},
            timeout=4.0,
        )
        if r.status_code != 200:
            return []
        data  = r.json()
        extra = data.get("extratags") or {}
        tags: list[str] = []
        for key in ("amenity", "highway", "landuse", "shop"):
            val = str(extra.get(key) or data.get(key, "")).lower().strip()
            if val:
                tags.append(val)
        return tags
    except Exception as exc:
        logger.debug("Nominatim: %s", exc)
        return []


def score_location(
    lat: Optional[float],
    lon: Optional[float],
    borough: Optional[str],
    address: Optional[str],
) -> tuple[int, str]:
    text = f"{borough or ''} {address or ''}".lower()

    if lat is not None and lon is not None:
        tags = _nominatim(lat, lon)
        if tags:
            score = 0
            parts: list[str] = []
            crit = [t for t in tags if any(k in t for k in _CRIT_AMENITIES)]
            high = [t for t in tags if any(k in t for k in _HIGH_AMENITIES)]
            road = [t for t in tags if any(k in t for k in _MAJOR_ROADS)]
            if crit:
                score += 22
                parts.append(f"Critical facility nearby: {', '.join(crit[:2])}.")
            elif high:
                score += 14
                parts.append(f"Sensitive facility: {', '.join(high[:2])}.")
            if road:
                score += 5 if not parts else 3
                parts.append(f"Major road ({road[0]}).")
            if not parts:
                score = 6
                parts.append("Urban area — baseline.")
            return min(score, 25), " ".join(parts)

    hits = [w for w in _SENSITIVE_WORDS if w in text]
    if hits:
        return 15, f"Sensitive area keywords: {', '.join(hits[:3])}."
    if text.strip():
        return 6, "Location provided; no sensitive keywords."
    return 3, "No location data."


# ═══════════════════════════════════════════════════════════════════════════════
# MODULE 3 — TEXT KEYWORD ANALYSIS  (0–25)
# ═══════════════════════════════════════════════════════════════════════════════

_T1 = [  # Immediate danger — 9 pts each, cap 18
    "collapse", "collapsed", "sinkhole", "flood", "flooded", "flooding",
    "fire", "gas leak", "exposed wire", "electrocution", "injury", "injured",
    "accident", "broken pipe", "burst pipe", "sewage overflow",
    "dangerous", "emergency", "urgent", "hazard", "falling", "blocked access",
    "live wire", "electric shock", "road closed", "impassable",
    "effondrement", "inondation", "inondé", "incendie", "fuite de gaz",
    "fil dénudé", "urgence", "dangereux", "blessé", "route bloquée",
    "خطر", "خطير", "انهيار", "فيضان", "حريق", "طوارئ", "مستعجل",
]
_T2 = [  # Significant problem — 4 pts each, cap 12
    "large crack", "large pothole", "major crack", "deep pothole",
    "multiple potholes", "spreading crack", "subsidence", "severe",
    "serious", "weeks", "months", "long time", "worsening", "getting worse",
    "spreading", "nobody fixed", "still broken", "ignored", "recurring",
    "overflowing", "blocked drain", "no lighting", "completely dark",
    "grande fissure", "grand trou", "grave", "sérieux", "semaines",
    "aggravé", "bouché", "aucun éclairage",
    "كبير", "شديد", "حفرة عميقة", "أسابيع", "أشهر", "ما حل",
]
_T3 = [  # Moderate — 2 pts each, cap 6
    "pothole", "crack", "cracks", "broken light", "missing", "needs repair",
    "smell", "odour", "odor", "blocked", "waste", "rubbish", "garbage",
    "litter", "graffiti", "damaged", "worn",
    "nid de poule", "fissure", "lampe cassée", "odeur", "déchets",
    "حفرة", "شقوق", "مكسور", "رائحة", "نفايات",
]


def score_text(title: str, description: str) -> tuple[int, str]:
    text  = f"{title} {description}".lower()
    parts: list[str] = []
    score = 0

    t1 = [kw for kw in _T1 if kw in text]
    t2 = [kw for kw in _T2 if kw in text]
    t3 = [kw for kw in _T3 if kw in text]

    if t1:
        add = min(18, 9 * len(t1)); score += add
        parts.append(f"Danger: '{', '.join(t1[:3])}' (+{add}).")
    if t2:
        add = min(12, 4 * len(t2)); score += add
        parts.append(f"Significant: '{', '.join(t2[:3])}' (+{add}).")
    if t3:
        add = min(6, 2 * len(t3)); score += add
        parts.append(f"Moderate: '{', '.join(t3[:3])}' (+{add}).")
    if len(description.split()) > 40:
        score += 2; parts.append("Detailed description (+2).")
    if not parts:
        parts.append("No severity keywords found.")
    return min(score, 25), " ".join(parts)


# ═══════════════════════════════════════════════════════════════════════════════
# MODULE 4 — CATEGORY × SEVERITY × AGE  (0–25)
# ═══════════════════════════════════════════════════════════════════════════════
#
# RE-CALIBRATED TABLE (v8):
# High/Critical scores raised so that high-severity + corroborating signal
# reliably crosses the High threshold (42).
# Rule: cat_sev(high) ≥ 20 for high-risk categories → 6+3+20=29 (medium alone)
#       + photo(14): 29+14=43 (high) ✓
#
# Age bonus: unresolved old reports escalate.
# 0-day → 0, 1-day → 1, 3-day → 2, 7-day → 3, 14-day → 4, 30-day+ → 5

_CAT_SEV: dict[str, list[int]] = {
    #                                 low   med  high  crit
    "Road Damage":                   [  5,  12,  20,   24],
    "Flooding / Drainage":           [  5,  13,  21,   25],
    "Electrical Hazard":             [ 12,  18,  22,   25],
    "Sewage":                        [  8,  14,  20,   24],
    "Water Supply":                  [  6,  12,  19,   23],
    "Structural Damage":             [  8,  15,  21,   25],
    "Broken Street Light":           [  3,   9,  16,   20],
    "Public Transport":              [  3,  10,  16,   20],
    "Waste Issue":                   [  3,   8,  13,   18],
    "Vandalism":                     [  2,   6,  11,   16],
    "Tree / Green Space":            [  2,   6,  10,   14],
    "Noise Pollution":               [  1,   4,   8,   10],
}
_DEFAULT = [3, 8, 14, 19]
_SEV_IDX = {"low": 0, "medium": 1, "high": 2, "critical": 3}


def _age_bonus(created_at: Optional[datetime]) -> int:
    if not created_at:
        return 0
    days = (datetime.now(timezone.utc) - created_at).total_seconds() / 86400
    if days >= 30: return 5
    if days >= 14: return 4
    if days >=  7: return 3
    if days >=  3: return 2
    if days >=  1: return 1
    return 0


# ── Weather boost: categories that each weather type amplifies ────────────────
# When an active weather forecast matches a report category, urgency rises.
# Boosts are: 0 (no match), 4 (related), 8 (direct match), 10 (compound risk)
_WEATHER_CATEGORY_BOOST: dict[str, dict[str, int]] = {
    # weather_type → { category_name → boost_pts }
    "heavy_rain": {
        "Flooding / Drainage": 10,   # direct match — rain makes flooding critical
        "Road Damage":          6,   # rain erodes roads, fills potholes with water
        "Waste Issue":          5,   # rain disperses waste into drains
        "Sewage":               7,   # rain overloads sewage systems
    },
    "flood": {
        "Flooding / Drainage": 10,
        "Road Damage":          8,   # floodwater destroys road foundations
        "Sewage":               8,
        "Structural Damage":    6,
    },
    "storm": {
        "Broken Street Light":  8,   # storm knocks out lights
        "Road Damage":          6,
        "Flooding / Drainage":  7,
        "Structural Damage":    5,
        "Tree / Green Space":   6,
    },
    "snow": {
        "Road Damage":          8,   # snow hides potholes, causes skidding
        "Broken Street Light":  5,
        "Flooding / Drainage":  4,   # snowmelt
    },
    "heatwave": {
        "Road Damage":          5,   # asphalt buckles
        "Water Supply":         8,   # demand spikes
        "Broken Street Light":  3,
    },
}

# Severity multiplier for weather boost (from forecast severity)
_WEATHER_SEV_MULT: dict[str, float] = {
    "low":      0.5,
    "moderate": 1.0,
    "high":     1.5,
    "critical": 2.0,
}


def _weather_boost(
    db: Session,
    category_name: str,
    report_borough: Optional[str],
) -> tuple[int, str]:
    """
    Check active weather forecasts for this category.
    Returns (boost 0–10, explanation).
    """
    try:
        from app.models.weather import WeatherForecast
        today = date.today()
        forecasts = (
            db.query(WeatherForecast)
            .filter(
                WeatherForecast.is_active == True,
                WeatherForecast.end_date >= today,
                WeatherForecast.start_date <= today,
            )
            .all()
        )
        if not forecasts:
            return 0, ""

        best_boost = 0
        best_note  = ""

        for f in forecasts:
            # Check if this forecast applies to this district
            if not f.is_citywide and report_borough:
                districts = [d.strip() for d in (f.affected_districts or "").split(",")]
                if report_borough not in districts:
                    continue

            cat_boosts = _WEATHER_CATEGORY_BOOST.get(f.weather_type, {})
            base_boost = cat_boosts.get(category_name, 0)
            if base_boost == 0:
                continue

            mult  = _WEATHER_SEV_MULT.get(f.severity, 1.0)
            boost = min(int(base_boost * mult), 10)

            if boost > best_boost:
                best_boost = boost
                best_note  = (
                    f"Active {f.weather_type.replace('_',' ')} forecast "
                    f"({f.severity} severity) amplifies '{category_name}' risk (+{boost} pts)."
                )

        return best_boost, best_note

    except Exception as exc:
        logger.debug("Weather boost check: %s", exc)
        return 0, ""


def score_category(
    db: Session,
    category: Category,
    severity: str,
    created_at: Optional[datetime],
    borough: Optional[str],
) -> tuple[int, str]:
    """Returns (score 0–25, note)."""
    idx   = _SEV_IDX.get(severity, 1)
    table = _CAT_SEV.get(category.name, _DEFAULT)
    base  = table[idx]
    age   = _age_bonus(created_at)
    w_boost, w_note = _weather_boost(db, category.name, borough)

    score = min(base + age + w_boost, 25)

    parts = [f"'{category.name}' × '{severity}' = {base}."]
    if age:
        days = int((datetime.now(timezone.utc) - created_at).total_seconds() / 86400) if created_at else 0
        parts.append(f"Age {days}d +{age}.")
    if w_boost:
        parts.append(w_note)
    parts.append(f"Total {score}/25.")

    return score, " ".join(parts)


# ═══════════════════════════════════════════════════════════════════════════════
# ORCHESTRATOR
# ═══════════════════════════════════════════════════════════════════════════════

_THRESHOLDS = [(65, "critical"), (42, "high"), (20, "medium"), (0, "low")]
_ICONS      = {"critical": "🔴", "high": "🟠", "medium": "🟡", "low": "🟢"}

_LIFE_THREATENING = {"Electrical Hazard", "Sewage", "Structural Damage"}
_FLOOD_CATS       = {"Flooding / Drainage"}


def _raw_to_label(raw: int) -> str:
    for th, lbl in _THRESHOLDS:
        if raw >= th:
            return lbl
    return "low"


def _bump(label: str) -> str:
    order = ["low", "medium", "high", "critical"]
    return order[min(order.index(label) + 1, 3)]


def run_urgency_agent(db: Session, report: Report) -> dict:
    """
    Score the report independently of citizen severity claim.
    The agent CAN output a lower label than what the citizen reported.
    Weather forecasts active at submission time are incorporated.
    """
    category: Category = report.category
    severity: str = str(report.severity) if report.severity else "medium"

    # ── Four modules ─────────────────────────────────────────────────────
    try:
        img_s, img_n = score_image(report.photo_url, category.name)
    except Exception as exc:
        logger.warning("Image: %s", exc); img_s, img_n = 3, "Unavailable."

    try:
        loc_s, loc_n = score_location(
            report.latitude, report.longitude, report.borough, report.address)
    except Exception as exc:
        logger.warning("Location: %s", exc); loc_s, loc_n = 3, "Unavailable."

    try:
        txt_s, txt_n = score_text(report.title, report.description)
    except Exception as exc:
        logger.warning("Text: %s", exc); txt_s, txt_n = 0, "Unavailable."

    try:
        cat_s, cat_n = score_category(
            db, category, severity, report.created_at, report.borough)
    except Exception as exc:
        logger.warning("Category: %s", exc); cat_s, cat_n = 7, "Unavailable."

    # ── Raw total ─────────────────────────────────────────────────────────
    raw   = img_s + loc_s + txt_s + cat_s
    label = _raw_to_label(raw)
    applied: list[str] = []

    # ── Safeguards ────────────────────────────────────────────────────────

    # SF1: Life-threatening + high/critical + photo → Critical
    if (category.name in _LIFE_THREATENING
            and severity in ("high", "critical")
            and report.photo_url):
        if _RANK.get(label, 0) < _RANK["critical"]:
            label = "critical"; raw = max(raw, 65)
            applied.append(f"SF1: {category.name} + {severity} + photo → Critical.")

    # SF2: Life-threatening + medium + photo → High
    if (category.name in _LIFE_THREATENING
            and severity == "medium"
            and report.photo_url):
        if _RANK.get(label, 0) < _RANK["high"]:
            label = "high"; raw = max(raw, 42)
            applied.append(f"SF2: {category.name} medium + photo → High.")

    # SF3: Flooding + high/critical → High minimum
    if category.name in _FLOOD_CATS and severity in ("high", "critical"):
        if _RANK.get(label, 0) < _RANK["high"]:
            label = "high"; raw = max(raw, 42)
            applied.append("SF3: Flooding high/critical → High minimum.")

    # SF4: Multi-factor compound boost
    if sum(1 for s in (img_s, loc_s, txt_s, cat_s) if s >= 16) >= 3:
        if _RANK.get(label, 0) < 3:
            label = _bump(label); raw = min(raw + 8, 100)
            applied.append("SF4: 3+ strong signals → compound boost.")

    # ── Explanation ───────────────────────────────────────────────────────
    icon = _ICONS.get(label, "⚪")

    factors: list[str] = []
    if img_s >= 15:   factors.append("clear photo evidence")
    elif img_s >= 9:  factors.append("photo submitted")
    else:             factors.append("no photo")

    if cat_s >= 18:   factors.append(f"very high-risk category ({category.name})")
    elif cat_s >= 12: factors.append(f"high-risk category ({category.name})")
    else:             factors.append(f"category {category.name}")

    if loc_s >= 15:   factors.append("sensitive location")
    if txt_s >= 12:   factors.append("danger keywords in description")
    elif txt_s >= 5:  factors.append("concern keywords in description")

    disagree = ""
    if _RANK.get(label, 0) < _RANK.get(severity, 0):
        disagree = (
            f"\n⚠️  AI disagrees: citizen reported '{severity}' "
            f"but evidence supports '{label}'. Admin can override."
        )

    explanation = (
        f"{icon} AI Urgency: {label.upper()}  ({raw}/100)\n\n"
        f"Summary: {label.capitalize()} urgency — {', '.join(factors[:3])}."
        f"{disagree}\n\n"
        f"📸 Image       ({img_s:>2}/25): {img_n}\n"
        f"📍 Location    ({loc_s:>2}/25): {loc_n}\n"
        f"📝 Text        ({txt_s:>2}/25): {txt_n}\n"
        f"🏷️  Category    ({cat_s:>2}/25): {cat_n}\n"
    )
    if applied:
        explanation += "\n⚙️ Safeguards:\n" + "".join(f"  • {s}\n" for s in applied)
    explanation += "\nAdmin retains full authority to confirm or override."

    return {
        "ai_urgency_score": raw,
        "ai_urgency_label": label,
        "explanation":      explanation,
        "components": {
            "image_score":    img_s,
            "location_score": loc_s,
            "text_score":     txt_s,
            "category_score": cat_s,
        },
    }
