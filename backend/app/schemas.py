from __future__ import annotations

import math
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

RelacionIncidente = Literal["victima", "testigo", "vecino", "comerciante", "otro"]
CategoriaPreliminar = Literal[
    "ruido",
    "vehiculo_sospechoso",
    "venta_drogas",
    "violencia",
    "robo",
    "vandalismo",
    "persona_sospechosa",
    "emergencia",
    "disturbio_publico",
    "basura_o_contaminacion",
    "alumbrado_publico",
    "obstruccion_via_publica",
    "animal_peligroso",
    "consumo_alcohol_drogas",
    "acoso_o_amenaza",
    "problema_transito",
    "otro",
]
Distrito = Literal["San Joaquin", "Barrantes", "Llorente"]
TipoLugar = Literal["establecimiento", "casa", "parque", "escuela", "otro"]
Urgencia = Literal["baja", "media", "alta", "inmediata"]
TemporalRelation = Literal["pasado", "en_curso", "futuro", "desconocido"]
TemporalPrecision = Literal["exact", "day", "relative", "approximate", "unknown"]
TemporalSource = Literal["explicit", "inferred", "unknown"]
RegistrationMode = Literal["complete", "anonymous"]
AuthRole = Literal["police", "administrative"]
IntakeFieldStatus = Literal["known", "missing", "ambiguous", "unknown", "declined"]
IntakeCompletionReason = Literal[
    "needs_follow_up",
    "all_fields_resolved",
    "user_finished",
    "follow_up_limit_reached",
]
ReviewType = Literal[
    "data_quality",
    "classification",
    "location_validation",
    "possible_duplicate",
    "sensitive_content",
    "agent_request",
]
ReviewStatus = Literal["pending", "in_review", "resolved", "dismissed", "escalated"]
HighlightStatus = Literal["pending", "in_review", "resolved", "escalated"]
AttentionLevel = Literal["prompt", "priority"]
ReviewActionCode = Literal[
    "inspect_incident",
    "search_related",
    "validate_location",
    "reclassify",
    "contact_citizen",
    "dismiss_if_unrecoverable",
    "escalate_authorized",
]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class AuthLoginRequest(StrictModel):
    username: str = Field(min_length=3, max_length=80)
    password: str = Field(min_length=12, max_length=256)

    @field_validator("username")
    @classmethod
    def username_must_be_trimmed(cls, value: str):
        value = value.strip()
        if not value:
            raise ValueError("El usuario es obligatorio.")
        return value


class AuthUserResponse(StrictModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    role: AuthRole
    is_active: bool


class AuthSessionResponse(StrictModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime
    user: AuthUserResponse


class CitizenProfile(StrictModel):
    name: str = Field(min_length=2, max_length=120)
    identification: str | None = Field(default=None, max_length=64)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)

    @field_validator("name")
    @classmethod
    def strip_required_name(cls, value: str):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("El nombre completo es obligatorio.")
        return value

    @field_validator("identification", "phone", mode="before")
    @classmethod
    def empty_optional_values_to_none(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("email", mode="before")
    @classmethod
    def empty_optional_email_to_none(cls, value):
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value


class FormSubmissionCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    message: str | None = Field(default=None, max_length=8_000)


class FormSubmissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str
    message: str | None
    created_at: datetime


class EntityEvidence(StrictModel):
    entity_type: str
    value: str
    source_text: str


class IncidentEntities(StrictModel):
    people: list[str] = Field(default_factory=list)
    vehicles: list[str] = Field(default_factory=list)
    objects: list[str] = Field(default_factory=list)
    establishments: list[str] = Field(default_factory=list)
    landmarks: list[str] = Field(default_factory=list)
    temporal_references: list[str] = Field(default_factory=list)
    evidence: list[EntityEvidence] = Field(default_factory=list)


class FieldConfidence(StrictModel):
    descripcion_detallada: float | None = None
    relacion_incidente: float | None = None
    categoria_preliminar: float | None = None
    distrito: float | None = None
    direccion_exacta: float | None = None
    tipo_lugar: float | None = None
    fecha_hora_aproximada: float | None = None

    @model_validator(mode="after")
    def scores_must_be_normalized(self):
        scores = self.model_dump(exclude_none=True)
        if any(score < 0 or score > 1 for score in scores.values()):
            raise ValueError("Los valores de confianza deben estar entre 0 y 1.")
        return self


class IntakeFieldObservation(StrictModel):
    status: IntakeFieldStatus = "missing"
    confidence: float | None = None
    evidence: str | None = None

    @model_validator(mode="after")
    def confidence_must_be_normalized(self):
        if self.confidence is not None and not 0 <= self.confidence <= 1:
            raise ValueError("La confianza del campo debe estar entre 0 y 1.")
        return self


class IntakeFieldStates(StrictModel):
    descripcion_detallada: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    relacion_incidente: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    categoria_preliminar: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    distrito: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    direccion_exacta: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    tipo_lugar: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)
    fecha_hora_aproximada: IntakeFieldObservation = Field(default_factory=IntakeFieldObservation)


class ComplaintExtractedData(StrictModel):
    descripcion_detallada: str | None = None
    relacion_incidente: RelacionIncidente | None = None
    categoria_preliminar: CategoriaPreliminar | None = None
    distrito: Distrito | None = None
    direccion_exacta: str | None = None
    tipo_lugar: TipoLugar | None = None
    fecha_hora_aproximada: str | None = None
    incident_datetime: str | None = None
    incident_datetime_precision: TemporalPrecision = "unknown"
    incident_datetime_source: TemporalSource = "unknown"
    reference_datetime: str | None = None
    temporal_relation: TemporalRelation = "desconocido"
    is_currently_occurring: bool = False
    is_recurring: bool = False
    recurrence_pattern: str | None = None
    entities: IncidentEntities = Field(default_factory=IncidentEntities)
    urgency: Urgencia = "media"
    confidence_by_field: FieldConfidence = Field(default_factory=FieldConfidence)
    field_states: IntakeFieldStates = Field(default_factory=IntakeFieldStates)


class ChatMessage(StrictModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8_000)

    @field_validator("content")
    @classmethod
    def content_must_not_be_empty(cls, value: str):
        if not value.strip():
            raise ValueError("El mensaje no puede estar vacío.")
        return value.strip()


class ComplaintIntakeChatRequest(StrictModel):
    messages: list[ChatMessage] = Field(max_length=41)
    current_extracted_data: ComplaintExtractedData | None = None


class ComplaintIntakeChatResponse(StrictModel):
    assistant_message: str
    is_complete: bool
    missing_fields: list[str]
    extracted_data: ComplaintExtractedData
    summary_text: str | None = None
    summary_bullets: list[str] = Field(default_factory=list)
    requires_human_review: bool = False
    review_reason: str | None = None
    emergency_guidance: bool = False
    user_wants_to_finish: bool = False
    completion_reason: IntakeCompletionReason = "needs_follow_up"
    model_name: str | None = None
    prompt_version: str = "intake-v5"


class IntakeSessionCreateRequest(StrictModel):
    registration_mode: RegistrationMode = "complete"


class ManualIntakeRequest(StrictModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    description: str = Field(min_length=10, max_length=8_000)
    district: Distrito
    address: str = Field(min_length=5, max_length=500)
    occurred: str = Field(default="", max_length=200)


class CitizenReceiptResponse(StrictModel):
    id: int
    created_at: datetime
    registration_mode: RegistrationMode
    summary: str
    requires_human_review: bool


class IntakeSessionCreateResponse(StrictModel):
    session_id: str
    access_token: str | None = None
    emergency_notice: str
    assistant_message: str
    prompt_version: str
    registration_mode: RegistrationMode = "complete"


class IntakeMessageRequest(StrictModel):
    content: str = Field(min_length=1, max_length=8_000)

    @field_validator("content")
    @classmethod
    def strip_content(cls, value: str):
        return value.strip()


class IntakeSessionResponse(StrictModel):
    session_id: str
    registration_mode: RegistrationMode
    messages: list[ChatMessage]
    is_complete: bool
    missing_fields: list[str]
    extracted_data: ComplaintExtractedData
    summary_text: str | None
    requires_human_review: bool
    review_reason: str | None
    emergency_guidance_shown: bool = False
    user_wants_to_finish: bool
    completion_reason: IntakeCompletionReason
    follow_up_count: int
    model_name: str | None
    prompt_version: str
    trace_id: str | None = None
    submitted: bool = False
    manual_entry: bool = False


class ComplaintSubmissionCreate(BaseModel):
    name: str | None = None
    identification: str | None = Field(default=None, max_length=64)
    entered_by_badge: str | None = Field(default=None, max_length=64)
    email: EmailStr | None = None
    phone: str | None = None
    ai_extracted_data: ComplaintExtractedData
    ai_summary_text: str | None = None
    analysis_metadata: dict[str, object] = Field(default_factory=dict)
    police_input: bool = False
    requires_human_review: bool = False
    review_reason: str | None = None
    model_name: str | None = None
    prompt_version: str | None = None
    truth_confirmation: bool
    data_usage_consent: bool

    @field_validator(
        "name",
        "identification",
        "entered_by_badge",
        "phone",
        "ai_summary_text",
        "review_reason",
        mode="before",
    )
    @classmethod
    def empty_strings_to_none(cls, value):
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, value):
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @model_validator(mode="after")
    def validate_required_complaint_fields(self):
        if not self.truth_confirmation:
            raise ValueError("Debe confirmar la veracidad de la información.")
        if not self.data_usage_consent:
            raise ValueError("Debe aceptar el uso institucional de los datos.")
        if not self.ai_extracted_data.descripcion_detallada:
            raise ValueError("La descripción detallada de la denuncia es obligatoria.")
        if self.police_input and not self.entered_by_badge:
            raise ValueError("El registro interno requiere el badge del funcionario.")
        if not self.police_input and self.entered_by_badge:
            raise ValueError("El badge solo puede utilizarse en registros internos.")
        return self


class IntakeSubmissionRequest(StrictModel):
    name: str | None = Field(default=None, max_length=120)
    identification: str | None = Field(default=None, max_length=64)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    truth_confirmation: bool
    data_usage_consent: bool


class InternalIntakeSubmissionRequest(StrictModel):
    entered_by_badge: str = Field(min_length=2, max_length=64)
    truth_confirmation: bool
    data_usage_consent: bool

    @field_validator("entered_by_badge")
    @classmethod
    def validate_badge(cls, value: str):
        value = value.strip()
        if not value or not all(character.isalnum() or character in "-_." for character in value):
            raise ValueError(
                "El badge debe contener solo letras, números, guiones, puntos o guiones bajos."
            )
        return value


class ComplaintSubmissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str | None
    identification: str | None
    entered_by_badge: str | None
    email: str | None
    phone: str | None
    ai_extracted_data: ComplaintExtractedData
    ai_summary_text: str | None
    analysis_metadata: dict[str, object] = Field(default_factory=dict)
    police_input: bool = False
    status: str = "submitted"
    requires_human_review: bool = False
    review_reason: str | None = None
    model_name: str | None = None
    prompt_version: str | None = None
    truth_confirmation: bool
    data_usage_consent: bool
    created_at: datetime
    occurred_at: datetime | None = None
    occurred_at_precision: str = "unknown"
    occurred_at_source: str = "unknown"
    updated_at: datetime | None = None


class IncidentListResponse(StrictModel):
    items: list[ComplaintSubmissionResponse]
    total: int
    limit: int
    offset: int


class HumanReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    incident_id: int
    reason: str
    review_type: str
    ai_summary: str | None
    quality_issues: list[str]
    recommended_actions: list[dict[str, str]]
    contact_available: bool
    status: str
    resolution_notes: str | None
    created_at: datetime
    updated_at: datetime | None
    resolved_at: datetime | None


class IncidentHighlightResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    incident_id: int
    attention_level: str
    reasons: list[str]
    ai_summary: str
    recommended_precautions: list[str]
    evidence: list[str]
    status: str
    resolution_notes: str | None
    created_at: datetime
    updated_at: datetime | None
    resolved_at: datetime | None


class RelatedIncident(StrictModel):
    incident_id: int
    category: str | None
    district: str | None
    address: str | None
    similarity_score: float
    semantic_score: float
    match_reasons: list[str]
    occurred_at: datetime | None = None
    temporal_basis: str = "created_at_fallback"


class RelatedIncidentList(StrictModel):
    source_incident_id: int
    items: list[RelatedIncident]


class ClusterMemberResponse(StrictModel):
    incident_id: int
    similarity_score: float
    match_reason: str


class IncidentClusterResponse(StrictModel):
    id: int
    label: str
    status: str
    explanation: str | None
    members: list[ClusterMemberResponse]


class RecurrentPatternMemberResponse(StrictModel):
    incident_id: int
    created_at: datetime
    occurred_at: datetime | None = None
    temporal_basis: str = "created_at_fallback"
    category: str | None
    district: str | None
    address: str | None
    similarity_score: float
    match_reason: str


class RecurrentPatternResponse(StrictModel):
    id: int
    title: str
    incident_count: int
    first_seen: datetime
    last_seen: datetime
    district: str | None
    category: str | None
    average_similarity: float
    signals: list[str]
    members: list[RecurrentPatternMemberResponse]


class SemanticRecalculationResponse(StrictModel):
    incidents_found: int
    embeddings_updated: int
    embeddings_failed: int
    clusters_rebuilt: int
    cluster_members: int


class OperationalQueryRequest(StrictModel):
    query: str = Field(min_length=3, max_length=2_000)


class ToolExecutionTrace(StrictModel):
    step: int
    tool_name: str
    arguments: dict[str, object]
    success: bool
    result_count: int | None = None
    latency_ms: float
    error_type: str | None = None


class ModelUsage(StrictModel):
    input_tokens: int = 0
    output_tokens: int = 0
    estimated_cost_usd: float = 0.0


class OperationalQueryResponse(StrictModel):
    answer: str
    incident_citations: list[int]
    legal_citations: list[str] = Field(default_factory=list)
    trace_id: str
    steps: list[ToolExecutionTrace]
    model_name: str
    prompt_version: str
    requires_human_review: bool = False
    usage: ModelUsage = Field(default_factory=ModelUsage)
    session_id: str | None = None
    latency_ms: float = 0.0


class ManualEvaluationLabelRequest(StrictModel):
    expected_output: dict[str, object] = Field(default_factory=dict)
    quality_scores: dict[str, float] = Field(default_factory=dict)
    notes: str | None = Field(default=None, max_length=4_000)

    @model_validator(mode="after")
    def validate_quality_scores(self):
        if any(
            not math.isfinite(value) or value < 0 or value > 1
            for value in self.quality_scores.values()
        ):
            raise ValueError("Las puntuaciones manuales deben estar entre 0 y 1.")
        return self


class AIInteractionTraceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    trace_id: str
    session_id: str | None
    incident_id: int | None
    feature: str
    model_name: str
    prompt_version: str
    latency_ms: float
    input_tokens: int
    output_tokens: int
    estimated_cost_usd: float
    success: bool
    result_metadata: dict[str, object]
    created_at: datetime
    manual_label: dict[str, object] | None = None


class OperationalSessionCreateResponse(StrictModel):
    session_id: str
    messages: list[ChatMessage] = Field(default_factory=list)
    model_name: str
    prompt_version: str


class OperationalSessionResponse(StrictModel):
    session_id: str
    messages: list[ChatMessage] = Field(default_factory=list)
    model_name: str | None = None
    prompt_version: str


class LegalQueryRequest(StrictModel):
    query: str = Field(min_length=3, max_length=4_000)
    document_keys: list[str] | None = Field(default=None, max_length=20)
    audience: Literal["administrative", "police"] = "administrative"
    operational_context: str | None = Field(default=None, max_length=4_000)


class LegalCitation(StrictModel):
    source_id: str
    chunk_id: int
    document_key: str
    document_title: str
    source_filename: str
    pdf_page: int
    printed_page_label: str | None = None
    article_references: list[str] = Field(default_factory=list)
    source_category: str
    legal_force: str
    authority_scope: str
    allowed_classifications: list[str] = Field(default_factory=list)
    excerpt: str
    semantic_score: float
    lexical_score: float
    fusion_score: float


class LegalFinding(StrictModel):
    classification: Literal["legal_obligation", "municipal_authority", "recommended_procedure"]
    statement: str
    source_ids: list[str] = Field(min_length=1)
    applicability_note: str | None = None


class LegalQueryResponse(StrictModel):
    answer: str
    findings: list[LegalFinding] = Field(default_factory=list)
    citations: list[LegalCitation]
    retrieved_sources: list[LegalCitation] = Field(default_factory=list)
    retrieved_embeddings: int
    indexed_embeddings: int
    trace_id: str
    model_name: str
    embedding_model: str
    prompt_version: str
    corpus_version: str
    insufficient_evidence: bool = False
    caveats: list[str] = Field(default_factory=list)
    operational_guidance: list[str] = Field(default_factory=list)
    audience: Literal["administrative", "police"] = "administrative"
    usage: ModelUsage = Field(default_factory=ModelUsage)


class LegalCorpusDocumentStatus(StrictModel):
    document_key: str
    title: str
    page_count: int
    embeddings: int
    status: str
    source_sha256: str


class LegalCorpusStatus(StrictModel):
    corpus_version: str
    documents_in_manifest: int
    indexed_documents: int
    indexed_embeddings: int
    known_gaps: list[str] = Field(default_factory=list)
    documents: list[LegalCorpusDocumentStatus] = Field(default_factory=list)


class LegalIndexingResult(StrictModel):
    corpus_version: str
    documents_found: int
    documents_indexed: int
    documents_skipped: int
    documents_failed: int
    embeddings_created: int
    failures: list[str] = Field(default_factory=list)


class LegalIndexingRequest(StrictModel):
    force: bool = False


class ResolveReviewRequest(StrictModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    notes: str = Field(min_length=3, max_length=2_000)
    expected_status: ReviewStatus | None = None


class WorkflowTransitionRequest(ResolveReviewRequest):
    action: Literal["start", "resolve", "dismiss", "escalate"]


class ReviewAssessmentResponse(StrictModel):
    pending: int
    completed: int
    failed: int


class AssistantFeedbackRequest(StrictModel):
    trace_id: str
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2_000)


class AssistantFeedbackResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    trace_id: str
    actor_role: str
    rating: int
    comment: str | None
    created_at: datetime
