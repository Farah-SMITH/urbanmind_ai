"""
UrbanMind seed script.

Run:  cd backend && python scripts/seed.py

Creates all tables and inserts demo data.
Safe to run multiple times — skips records that already exist.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from datetime import date, datetime, timedelta, timezone

from app.database import SessionLocal, create_tables
from app.core.security import hash_password
from app.models.user import User, UserRole
from app.models.category import Category
from app.models.team import Team
from app.models.report import Report, ReportStatus, SeverityLevel
from app.models.assignment import Assignment, AssignmentStatus
from app.models.weather import WeatherForecast, WeatherType, RiskLevel

print("Creating tables…")
create_tables()
print("✓ Tables ready")

db = SessionLocal()

# ── Categories ────────────────────────────────────────────────────────────────
CATEGORIES = [
    dict(name="Road Damage",         description="Potholes, cracks, sinkholes",         base_priority_weight=8,  sla_hours=48, agency="Dept of Transportation",  icon="construction"),
    dict(name="Broken Street Light",  description="Non-functional street lighting",       base_priority_weight=6,  sla_hours=72, agency="Dept of Electrical Works", icon="lamp"),
    dict(name="Flooding / Drainage",  description="Flooded streets, blocked drains",      base_priority_weight=10, sla_hours=24, agency="Dept of Public Works",     icon="droplets"),
    dict(name="Waste Issue",          description="Uncollected garbage, illegal dumping",  base_priority_weight=5,  sla_hours=48, agency="Dept of Sanitation",       icon="trash-2"),
]
existing_cats = {c.name for c in db.query(Category).all()}
cat_map: dict[str, int] = {}
for data in CATEGORIES:
    if data["name"] not in existing_cats:
        cat = Category(**data)
        db.add(cat)
        db.flush()
        cat_map[cat.name] = cat.id
    else:
        cat = db.query(Category).filter(Category.name == data["name"]).first()
        cat_map[cat.name] = cat.id
db.commit()
print(f"✓ {len(CATEGORIES)} categories ready")

# ── Teams ──────────────────────────────────────────────────────────────────────
TEAMS = [
    dict(name="Road Repair Unit A",    specialty="roads",      description="Pothole and road surface repairs",  max_workload=8,  base_latitude=34.0522, base_longitude=-118.2437),
    dict(name="Electrical Team B",     specialty="electrical", description="Street light repairs",              max_workload=6,  base_latitude=34.0622, base_longitude=-118.2537),
    dict(name="Drainage & Flood Team", specialty="drainage",   description="Flooding and waterway issues",      max_workload=5,  base_latitude=34.0722, base_longitude=-118.2337),
    dict(name="Sanitation Squad",      specialty="sanitation", description="Waste collection issues",           max_workload=10, base_latitude=34.0422, base_longitude=-118.2637),
]
existing_teams = {t.name for t in db.query(Team).all()}
team_map: dict[str, object] = {}
for data in TEAMS:
    if data["name"] not in existing_teams:
        team = Team(**data)
        db.add(team)
        db.flush()
        team_map[team.name] = team
    else:
        team = db.query(Team).filter(Team.name == data["name"]).first()
        team_map[team.name] = team
db.commit()
print(f"✓ {len(TEAMS)} teams ready")

# ── Users ──────────────────────────────────────────────────────────────────────
USERS = [
    dict(name="Admin User",      email="admin@urbanmind.com",       password="admin123",       role=UserRole.admin),
    dict(name="Alice Citizen",   email="citizen@urbanmind.com",     password="citizen123",     role=UserRole.citizen),
    dict(name="Bob Maintenance", email="maintenance@urbanmind.com", password="maintenance123", role=UserRole.maintenance),
    dict(name="Carol Chen",      email="carol@example.com",         password="carol123",       role=UserRole.citizen),
]
existing_emails = {u.email for u in db.query(User).all()}
user_map: dict[str, object] = {}
for data in USERS:
    if data["email"] not in existing_emails:
        user = User(
            name=data["name"],
            email=data["email"],
            password_hash=hash_password(data["password"]),
            role=data["role"],
        )
        db.add(user)
        db.flush()
        user_map[user.email] = user
    else:
        user = db.query(User).filter(User.email == data["email"]).first()
        user_map[user.email] = user
db.commit()
print(f"✓ {len(USERS)} users ready")

# ── Sample Reports ─────────────────────────────────────────────────────────────
citizen = user_map["citizen@urbanmind.com"]
carol   = user_map["carol@example.com"]
admin   = user_map["admin@urbanmind.com"]

if db.query(Report).count() == 0:
    from app.services.priority import compute_priority

    reports_data = [
        dict(
            citizen_id=citizen.id,
            category_id=cat_map["Road Damage"],
            title="Large pothole on Main Street",
            description="Deep pothole approx 50cm wide near the intersection. Dangerous for cyclists.",
            severity=SeverityLevel.high,
            latitude=34.0522, longitude=-118.2437,
            address="123 Main St", borough="Downtown",
            status=ReportStatus.assigned,
            weather_risk=False,
        ),
        dict(
            citizen_id=citizen.id,
            category_id=cat_map["Flooding / Drainage"],
            title="Blocked drain causing flooding",
            description="Storm drain completely blocked. Street floods after light rain.",
            severity=SeverityLevel.critical,
            latitude=34.0622, longitude=-118.2537,
            address="45 Oak Ave", borough="Eastside",
            status=ReportStatus.in_progress,
            weather_risk=True,
        ),
        dict(
            citizen_id=carol.id,
            category_id=cat_map["Broken Street Light"],
            title="Street light out for 2 weeks",
            description="Corner of Pine and 3rd. Very dark at night, safety concern.",
            severity=SeverityLevel.medium,
            latitude=34.0422, longitude=-118.2637,
            address="Pine & 3rd St", borough="Westside",
            status=ReportStatus.submitted,
            weather_risk=False,
        ),
        dict(
            citizen_id=carol.id,
            category_id=cat_map["Waste Issue"],
            title="Overflowing bins near the park",
            description="Public bins not collected in 5 days. Attracting pests.",
            severity=SeverityLevel.low,
            latitude=34.0322, longitude=-118.2737,
            address="Central Park entrance", borough="Northside",
            status=ReportStatus.submitted,
            weather_risk=False,
        ),
    ]

    created = []
    for data in reports_data:
        r = Report(**data)
        db.add(r)
        db.flush()
        cat = db.query(Category).filter(Category.id == r.category_id).first()
        score, label = compute_priority(db, r, cat)
        r.priority_score = score
        r.priority_label = label
        created.append(r)
    db.commit()

    # Assignments for first two reports
    road_team  = team_map.get("Road Repair Unit A")
    drain_team = team_map.get("Drainage & Flood Team")
    if road_team:
        db.add(Assignment(
            report_id=created[0].id, team_id=road_team.id, admin_id=admin.id,
            notes="High priority — fix before weekend",
        ))
    if drain_team:
        db.add(Assignment(
            report_id=created[1].id, team_id=drain_team.id, admin_id=admin.id,
            status=AssignmentStatus.in_progress,
            notes="Emergency flood response",
            progress_notes="Team deployed, pump trucks on site",
            started_at=datetime.now(timezone.utc) - timedelta(hours=4),
        ))
    db.commit()
    print(f"✓ {len(reports_data)} sample reports seeded")
else:
    print("✓ Reports already exist — skipping")

# ── Sample Weather Forecasts ──────────────────────────────────────────────────
if db.query(WeatherForecast).count() == 0:
    today = date.today()
    sample_forecasts = [
        WeatherForecast(
            weather_type=WeatherType.heavy_rain,
            severity=RiskLevel.high,
            title="3-day heavy rain warning",
            description="Sustained heavy rainfall expected. Flooding risk in low-lying areas.",
            start_date=today,
            end_date=today + timedelta(days=2),
            is_citywide=True,
            created_by=admin.id,
        ),
        WeatherForecast(
            weather_type=WeatherType.storm,
            severity=RiskLevel.moderate,
            title="Thunderstorm alert — Eastside",
            description="Lightning risk and strong winds. Power outages possible.",
            start_date=today + timedelta(days=1),
            end_date=today + timedelta(days=3),
            is_citywide=False,
            affected_districts="Eastside, Downtown",
            created_by=admin.id,
        ),
    ]
    for f in sample_forecasts:
        db.add(f)
    db.commit()
    print(f"✓ {len(sample_forecasts)} weather forecasts seeded")
else:
    print("✓ Weather forecasts already exist — skipping")

db.close()

print("\n" + "="*50)
print("🌱 Seed complete! Demo accounts:")
print("  admin@urbanmind.com        / admin123")
print("  citizen@urbanmind.com      / citizen123")
print("  maintenance@urbanmind.com  / maintenance123")
print("="*50)
