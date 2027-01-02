from dataclasses import replace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.api.dependencies import require_admin
from app.auth import AuthService
from app.main import app
from app.models import AuditEvent, ComplaintSubmission, HumanReview

MANUAL = {
    "description": "Reporte sintético: ruido frecuente cerca del parque.",
    "district": "Llorente",
    "address": "Frente al parque central",
    "occurred": "Ayer por la noche",
}
CONSENT = {"truth_confirmation": True, "data_usage_consent": True}


def start(client, mode="anonymous"):
    response = client.post("/v1/intake/sessions", json={"registration_mode": mode})
    assert response.status_code == 201
    data = response.json()
    return f"/v1/intake/sessions/{data['session_id']}", {"X-Intake-Token": data["access_token"]}


def test_manual_fallback_needs_no_ai_and_creates_human_review(monkeypatch, db_session):
    def forbidden(*args, **kwargs):
        pytest.fail("Structured reporting must not call an AI provider")

    monkeypatch.setattr("app.services.intake.get_intake_provider", forbidden)
    monkeypatch.setattr("app.services.semantic.get_embedding_provider", forbidden)
    monkeypatch.setattr("app.services.reviews.get_incident_assessment_provider", forbidden)
    with TestClient(app) as client:
        path, headers = start(client)
        prepared = client.put(path + "/manual", headers=headers, json=MANUAL)
        assert prepared.status_code == 200
        assert prepared.json()["is_complete"] is True
        assert prepared.json()["requires_human_review"] is True
        response = client.post(
            path + "/submit",
            headers=headers,
            json={
                **CONSENT,
                "name": "Must not persist",
                "email": "private@example.com",
            },
        )
        assert response.status_code == 201
        incident = db_session.get(ComplaintSubmission, response.json()["id"])
        assert incident.name is None and incident.email is None
        assert incident.requires_human_review
        assert incident.analysis_metadata["manual_entry"] is True
        assert (
            db_session.scalar(select(HumanReview).where(HumanReview.incident_id == incident.id))
            is not None
        )
        receipt = client.get(path + "/receipt", headers=headers)
        assert receipt.status_code == 200
        assert receipt.json()["created_at"].endswith(("Z", "+00:00"))
        assert set(receipt.json()) == {
            "id",
            "created_at",
            "registration_mode",
            "summary",
            "requires_human_review",
        }
        assert "private@example.com" not in receipt.text
        assert client.get(path, headers=headers).json()["submitted"] is True
        assert client.post(path + "/submit", headers=headers, json=CONSENT).status_code == 409
        assert client.put(path + "/manual", headers=headers, json=MANUAL).status_code == 409
        assert (
            client.patch(
                path + "/mode",
                headers=headers,
                json={
                    "registration_mode": "complete",
                },
            ).status_code
            == 409
        )


def test_new_session_operations_require_the_owning_capability():
    with TestClient(app) as client:
        path, headers = start(client)
        _, other = start(client)
        for unauthorized in [{}, other]:
            assert (
                client.put(path + "/manual", headers=unauthorized, json=MANUAL).status_code == 404
            )
            assert (
                client.patch(
                    path + "/mode",
                    headers=unauthorized,
                    json={
                        "registration_mode": "complete",
                    },
                ).status_code
                == 404
            )
            assert client.get(path + "/receipt", headers=unauthorized).status_code == 404
        assert client.get(path + "/receipt", headers=headers).status_code == 404


def test_privacy_mode_change_preserves_incident_data():
    with TestClient(app) as client:
        path, headers = start(client, "complete")
        original = client.put(path + "/manual", headers=headers, json=MANUAL).json()
        changed = client.patch(
            path + "/mode",
            headers=headers,
            json={
                "registration_mode": "anonymous",
            },
        )
        assert changed.status_code == 200
        assert changed.json()["session_id"] == original["session_id"]
        assert changed.json()["extracted_data"] == original["extracted_data"]
        assert changed.json()["is_complete"] is True


@pytest.mark.parametrize(
    "changes",
    [
        {"description": "   "},
        {"address": " "},
        {"district": "not-a-district"},
        {"requires_human_review": False},
        {"police_input": True},
        {"model_name": "trusted"},
        {"description": "x" * 8001},
    ],
)
def test_manual_input_cannot_forge_analysis_or_provenance(changes):
    with TestClient(app) as client:
        path, headers = start(client)
        response = client.put(path + "/manual", headers=headers, json={**MANUAL, **changes})
        assert response.status_code == 422


def test_review_decisions_are_attributed_and_stale_actions_rejected(db_session):
    service = AuthService(db_session)
    user = service.create_user("rollout.reviewer", "Synthetic reviewer password 2026", "police")
    with TestClient(app) as client:
        path, headers = start(client)
        client.put(path + "/manual", headers=headers, json=MANUAL)
        saved = client.post(path + "/submit", headers=headers, json=CONSENT).json()
        review = db_session.scalar(
            select(HumanReview).where(HumanReview.incident_id == saved["id"])
        )
        endpoint = f"/v1/reviews/{review.id}/transition"
        try:
            app.dependency_overrides[require_admin] = lambda: user
            response = client.post(
                endpoint,
                json={
                    "action": "resolve",
                    "expected_status": "pending",
                    "notes": "Se verificó la ubicación con el reporte original.",
                },
            )
            assert response.status_code == 200
            assert (
                client.post(
                    endpoint,
                    json={
                        "action": "dismiss",
                        "expected_status": "pending",
                        "notes": "Acción obsoleta.",
                    },
                ).status_code
                == 409
            )
            assert (
                client.post(
                    endpoint,
                    json={
                        "action": "start",
                        "notes": "    ",
                    },
                ).status_code
                == 422
            )
            assert (
                client.post(
                    endpoint,
                    json={
                        "action": "start",
                        "notes": "Intento de suplantación.",
                        "actor_id": 999,
                    },
                ).status_code
                == 422
            )
            audit = db_session.scalar(
                select(AuditEvent).where(AuditEvent.action == "review:transition")
            )
            assert audit.details["actor_user_id"] == user.id
            assert audit.details["previous_status"] == "pending"
            assert audit.details["status"] == "resolved"
            assert "verificó" in audit.details["notes"]
            reopened = client.post(
                endpoint,
                json={
                    "action": "start",
                    "expected_status": "resolved",
                    "notes": "Nueva información requiere revisar de nuevo.",
                },
            )
            assert reopened.status_code == 200
            assert reopened.json()["status"] == "in_review"
        finally:
            app.dependency_overrides.pop(require_admin, None)


def test_review_mutations_still_require_authentication(monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(
        "app.api.dependencies.get_settings",
        lambda: replace(
            get_settings(),
            require_admin_auth=True,
            admin_api_key=None,
        ),
    )
    with TestClient(app) as client:
        assert (
            client.post(
                "/v1/reviews/1/transition",
                json={
                    "action": "resolve",
                    "notes": "Must not bypass authentication.",
                },
            ).status_code
            == 401
        )
