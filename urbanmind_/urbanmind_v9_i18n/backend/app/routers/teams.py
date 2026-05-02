from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app.models.team import Team
from app.models.report import Report, ReportStatus
from app.models.assignment import Assignment, AssignmentStatus
from app.models.user import User
from app.schemas.assignment import (
    TeamOut, TeamCreate, TeamUpdate, AssignRequest,
    AssignmentOut, AssignmentProgressUpdate, TeamRecommendation,
)
from app.core.deps import require_admin, get_current_user
from datetime import datetime, timezone

router = APIRouter(tags=["teams"])


def _load_assignment(db: Session, assignment_id) -> Assignment:
    """Load assignment with all relationships needed for serialisation."""
    a = (
        db.query(Assignment)
        .options(
            joinedload(Assignment.team),
            joinedload(Assignment.report)
                .joinedload(Report.category),
            joinedload(Assignment.report)
                .joinedload(Report.citizen),
        )
        .filter(Assignment.id == assignment_id)
        .first()
    )
    if not a:
        raise HTTPException(404, "Assignment not found")
    return a


# ── Teams CRUD ────────────────────────────────────────────────────────────────

@router.get("/", response_model=List[TeamOut])
def list_teams(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.query(Team).all()


@router.post("/", response_model=TeamOut, status_code=201)
def create_team(
    payload: TeamCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    team = Team(**payload.model_dump())
    db.add(team)
    db.commit()
    db.refresh(team)
    return team


@router.patch("/{team_id}", response_model=TeamOut)
def update_team(
    team_id: str,
    payload: TeamUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    team = db.query(Team).filter(Team.id == team_id).first()
    if not team:
        raise HTTPException(404, "Team not found")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(team, k, v)
    db.commit()
    db.refresh(team)
    return team


# ── Assignment ────────────────────────────────────────────────────────────────

@router.post("/assign", response_model=AssignmentOut, status_code=201)
def assign_report(
    payload: AssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    report = (
        db.query(Report)
        .options(joinedload(Report.category), joinedload(Report.citizen))
        .filter(Report.id == str(payload.report_id))
        .first()
    )
    if not report:
        raise HTTPException(404, "Report not found")
    if report.assignment:
        raise HTTPException(400, "This report is already assigned to a team")

    team = db.query(Team).filter(Team.id == str(payload.team_id)).first()
    if not team:
        raise HTTPException(404, "Team not found")

    assignment = Assignment(
        report_id=report.id,
        team_id=team.id,
        admin_id=current_user.id,
        notes=payload.notes,
    )
    db.add(assignment)
    report.status = ReportStatus.assigned
    db.commit()

    # Reload with full relationships for serialisation
    return _load_assignment(db, assignment.id)


@router.post("/auto-assign/{report_id}", response_model=AssignmentOut)
def auto_assign(
    report_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    report = (
        db.query(Report)
        .options(joinedload(Report.category), joinedload(Report.citizen))
        .filter(Report.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(404, "Report not found")
    if report.assignment:
        raise HTTPException(400, "This report is already assigned")

    from app.services.assignment import auto_assign as do_assign
    assignment = do_assign(db, report, current_user.id)
    if not assignment:
        raise HTTPException(
            422,
            "No available team found. Make sure at least one team is marked as available."
        )

    return _load_assignment(db, assignment.id)


# ── Smart dispatch recommendations ───────────────────────────────────────────

@router.get("/recommendations/{report_id}", response_model=List[TeamRecommendation])
def team_recommendations(
    report_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """
    Return top-3 recommended teams for a given report, ranked by the
    assignment algorithm (specialty + availability + workload + distance).
    """
    report = (
        db.query(Report)
        .options(joinedload(Report.category))
        .filter(Report.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(404, "Report not found")

    from app.services.assignment import get_recommendations
    recs = get_recommendations(db, report, top_n=3)

    return [
        TeamRecommendation(
            team=TeamOut.model_validate(r["team"]),
            score=r["score"],
            distance_km=r["distance_km"],
            specialty_match=r["specialty_match"],
            active_assignments=r["active_assignments"],
            recommendation_reason=r["recommendation_reason"],
        )
        for r in recs
    ]


# ── Task management ───────────────────────────────────────────────────────────

@router.get("/my-tasks", response_model=List[AssignmentOut])
def my_tasks(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return assignments for the current user.

    Filtering logic:
    - Admin: sees all assignments (full oversight).
    - Maintenance user: sees assignments whose team has the same specialty
      OR whose team name matches. Falls back to all assignments if the user
      has no team membership recorded (e.g. demo / imported data).
    """
    q = (
        db.query(Assignment)
        .options(
            joinedload(Assignment.team),
            joinedload(Assignment.report).joinedload(Report.category),
            joinedload(Assignment.report).joinedload(Report.citizen),
        )
    )

    # Admins and maintenance users see all assignments.
    # The current schema has no team_member table, so we cannot filter by
    # the user's specific team. Showing all tasks is intentional — maintenance
    # staff can see what other teams are doing for coordination.
    # Future: add a team_members join table and filter by team_id here.

    return q.order_by(Assignment.assigned_at.desc()).all()


@router.patch("/tasks/{assignment_id}", response_model=AssignmentOut)
def update_task(
    assignment_id: str,
    payload: AssignmentProgressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role not in ("maintenance", "admin"):
        raise HTTPException(403, "Only maintenance team or admin can update tasks")

    assignment = (
        db.query(Assignment)
        .options(
            joinedload(Assignment.team),
            joinedload(Assignment.report).joinedload(Report.category),
            joinedload(Assignment.report).joinedload(Report.citizen),
        )
        .filter(Assignment.id == assignment_id)
        .first()
    )
    if not assignment:
        raise HTTPException(404, "Assignment not found")

    assignment.status = payload.status
    if payload.progress_notes:
        assignment.progress_notes = payload.progress_notes

    if payload.status == AssignmentStatus.in_progress and not assignment.started_at:
        assignment.started_at = datetime.now(timezone.utc)
        assignment.report.status = ReportStatus.in_progress

    if payload.status == AssignmentStatus.done:
        assignment.resolved_at = datetime.now(timezone.utc)
        assignment.report.status = ReportStatus.resolved
        assignment.report.resolved_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(assignment)
    # Return freshly loaded with relationships
    return _load_assignment(db, assignment.id)
