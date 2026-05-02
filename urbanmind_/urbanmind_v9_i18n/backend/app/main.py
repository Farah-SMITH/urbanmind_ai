import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.database import create_tables
from app.routers import auth, reports, teams, categories, analytics, feedback, weather

app = FastAPI(
    title="UrbanMind API",
    description="Smart Infrastructure Issue Reporting & Preventive City Management",
    version="2.0.0",
)

# Build CORS origins — always include localhost for local dev
_cors_origins = settings.cors_origins_list
if "http://localhost:3000" not in _cors_origins:
    _cors_origins = _cors_origins + ["http://localhost:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Resolve UPLOAD_DIR to an absolute path so StaticFiles always finds it
# regardless of which directory uvicorn is started from.
_uploads_dir = os.path.abspath(settings.UPLOAD_DIR)
os.makedirs(_uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=_uploads_dir), name="uploads")

app.include_router(auth.router,       prefix="/api/auth")
app.include_router(reports.router,    prefix="/api/reports")
app.include_router(teams.router,      prefix="/api/teams")
app.include_router(categories.router, prefix="/api/categories")
app.include_router(analytics.router,  prefix="/api/analytics")
app.include_router(feedback.router,   prefix="/api")
app.include_router(weather.router,    prefix="/api/weather")


@app.on_event("startup")
def startup():
    create_tables()
    print("✓ Tables created / verified")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "UrbanMind API v2"}


@app.exception_handler(422)
async def validation_error_handler(request: Request, exc):
    try:
        body = exc.errors()
    except Exception:
        body = str(exc)
    return JSONResponse(status_code=422, content={"detail": body})
