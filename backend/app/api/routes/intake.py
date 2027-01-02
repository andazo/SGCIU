import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import ComplaintSubmission, IntakeSession
from app.schemas import (
    CitizenReceiptResponse,
    ComplaintSubmissionResponse,
    IntakeMessageRequest,
    IntakeSessionCreateRequest,
    IntakeSessionCreateResponse,
    IntakeSessionResponse,
    IntakeSubmissionRequest,
    ManualIntakeRequest,
)
from app.services.intake import (
    EMERGENCY_NOTICE,
    INITIAL_MESSAGE,
    IncompleteIntakeError,
    IntakeService,
    IntakeSessionNotFoundError,
)

router = APIRouter(prefix="/intake", tags=["intake"])
DbSession = Annotated[Session, Depends(get_db)]


def require_citizen_session(
    session_id: str,
    db: DbSession,
    x_intake_token: Annotated[str | None, Header()] = None,
):
    session = db.get(IntakeSession, session_id)
    provided = hashlib.sha256((x_intake_token or "").encode()).hexdigest()
    created = session.created_at if session else None
    if created is not None and created.tzinfo is None:
        created = created.replace(tzinfo=UTC)
    if (
        session is None
        or created is None
        or created < datetime.now(UTC) - timedelta(hours=24)
        or session.audience != "citizen"
        or not session.access_token_hash
        or not secrets.compare_digest(session.access_token_hash, provided)
    ):
        raise HTTPException(status_code=404, detail="Sesión de intake no encontrada.")


CitizenSession = Annotated[None, Depends(require_citizen_session)]


@router.patch("/sessions/{session_id}/mode", response_model=IntakeSessionResponse)
def change_mode(
    session_id: str, payload: IntakeSessionCreateRequest, db: DbSession, _session: CitizenSession
):
    try:
        return IntakeService(db).change_mode(session_id, payload.registration_mode)
    except IncompleteIntakeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.put("/sessions/{session_id}/manual", response_model=IntakeSessionResponse)
def prepare_manual(
    session_id: str, payload: ManualIntakeRequest, db: DbSession, _session: CitizenSession
):
    try:
        return IntakeService(db).prepare_manual(session_id, payload)
    except IncompleteIntakeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@router.get("/sessions/{session_id}/receipt", response_model=CitizenReceiptResponse)
def receipt(session_id: str, db: DbSession, _session: CitizenSession):
    session = db.get(IntakeSession, session_id)
    incident = (
        db.get(ComplaintSubmission, session.submitted_incident_id)
        if session and session.submitted_incident_id is not None
        else None
    )
    if incident is None:
        raise HTTPException(status_code=404, detail="Comprobante no disponible.")
    return CitizenReceiptResponse(
        id=incident.id,
        created_at=(
            incident.created_at.replace(tzinfo=UTC)
            if incident.created_at.tzinfo is None
            else incident.created_at
        ),
        registration_mode=session.registration_mode,
        summary=incident.ai_extracted_data.get("descripcion_detallada") or "",
        requires_human_review=incident.requires_human_review,
    )


@router.post("/sessions", response_model=IntakeSessionCreateResponse, status_code=201)
def start_intake(db: DbSession, payload: IntakeSessionCreateRequest | None = None):
    token = secrets.token_urlsafe(32)
    session = IntakeService(db).start(
        registration_mode=payload.registration_mode if payload else "complete",
        access_token=token,
    )
    return IntakeSessionCreateResponse(
        session_id=session.id,
        access_token=token,
        emergency_notice=EMERGENCY_NOTICE,
        assistant_message=INITIAL_MESSAGE,
        prompt_version=session.prompt_version,
        registration_mode=session.registration_mode,
    )


@router.get("/sessions/{session_id}", response_model=IntakeSessionResponse)
def get_intake(session_id: str, db: DbSession, _session: CitizenSession):
    service = IntakeService(db)
    try:
        return service.to_response(service.get(session_id))
    except IntakeSessionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Sesión de intake no encontrada.") from exc


@router.post("/sessions/{session_id}/messages", response_model=IntakeSessionResponse)
def add_intake_message(
    session_id: str,
    payload: IntakeMessageRequest,
    db: DbSession,
    _session: CitizenSession,
):
    try:
        return IntakeService(db).add_user_message(session_id, payload.content)
    except IntakeSessionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Sesión de intake no encontrada.") from exc
    except IncompleteIntakeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=503, detail="Servicio de IA temporalmente no disponible."
        ) from exc


@router.post(
    "/sessions/{session_id}/submit",
    response_model=ComplaintSubmissionResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_intake(
    session_id: str,
    payload: IntakeSubmissionRequest,
    db: DbSession,
    _session: CitizenSession,
):
    try:
        return IntakeService(db).submit(session_id, payload)
    except IntakeSessionNotFoundError as exc:
        raise HTTPException(status_code=404, detail="Sesión de intake no encontrada.") from exc
    except IncompleteIntakeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
