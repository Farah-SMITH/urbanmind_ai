from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from app.core.config import settings
import logging

logger = logging.getLogger(__name__)

engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _add_column_if_missing(conn, table: str, column: str, col_type: str):
    """Safely add a column to an existing table — no-op if it already exists."""
    try:
        conn.execute(text(
            f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {col_type}"
        ))
    except Exception as e:
        logger.debug("Column %s.%s skipped: %s", table, column, e)


def create_tables():
    """Import ALL models before calling create_all so every table is registered."""
    from app.models import user, category, team, report, assignment  # noqa
    from app.models import feedback, weather  # noqa
    Base.metadata.create_all(bind=engine)

    # Safely add columns added in later versions — no-op if already exist.
    # This keeps the app running against existing databases without alembic.
    with engine.begin() as conn:
        # v1 → v2: AI urgency agent fields
        _add_column_if_missing(conn, "reports", "ai_urgency_score", "INTEGER")
        _add_column_if_missing(conn, "reports", "ai_urgency_label", "VARCHAR(20)")
        _add_column_if_missing(conn, "reports", "ai_explanation",   "TEXT")
        _add_column_if_missing(conn, "reports", "ai_components",    "TEXT")
        # weather_risk was added after initial schema — backfill with False
        _add_column_if_missing(conn, "reports", "weather_risk",     "BOOLEAN DEFAULT FALSE")
        # priority fields — backfill safe defaults for any NULL rows
        _add_column_if_missing(conn, "reports", "priority_score",   "INTEGER DEFAULT 0")
        _add_column_if_missing(conn, "reports", "priority_label",   "VARCHAR(20) DEFAULT 'low'")
        # updated_at — ensure it always has a value
        _add_column_if_missing(conn, "reports", "updated_at",
                               "TIMESTAMPTZ DEFAULT NOW()")
        # Backfill any NULL values left over from old data or direct SQL inserts
        conn.execute(text(
            "UPDATE reports SET weather_risk  = FALSE WHERE weather_risk  IS NULL"
        ))
        conn.execute(text(
            "UPDATE reports SET priority_score = 0     WHERE priority_score IS NULL"
        ))
        conn.execute(text(
            "UPDATE reports SET priority_label = 'low' WHERE priority_label IS NULL"
        ))
        conn.execute(text(
            "UPDATE reports SET updated_at = created_at WHERE updated_at IS NULL"
        ))
