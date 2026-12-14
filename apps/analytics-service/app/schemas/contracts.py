from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


# --- Grading & Content Utilities (Assessment 05) ---
class QuestionSpec(BaseModel):
    question_id: str
    question_type: Literal["MCQ", "MULTI_SELECT", "TRUE_FALSE"]
    points: float = Field(gt=0)
    correct_option_ids: list[str] = Field(min_length=1)


class AnswerInput(BaseModel):
    question_id: str
    selected_option_ids: list[str] = Field(default_factory=list)


class GradeAssessmentRequest(BaseModel):
    assessment_id: str
    passing_score_percent: float = Field(default=70.0, ge=0, le=100)
    questions: list[QuestionSpec] = Field(min_length=1)
    answers: list[AnswerInput]


class QuestionGradeResult(BaseModel):
    question_id: str
    is_correct: bool
    points_awarded: float
    max_points: float


class GradeAssessmentResponse(BaseModel):
    assessment_id: str
    total_score: float
    max_score: float
    score_percent: float
    passed: bool
    letter_grade: str
    results: list[QuestionGradeResult]


class RubricCriterionInput(BaseModel):
    criterion_id: str
    title: str
    max_points: float = Field(gt=0)
    weight: float = Field(default=1.0, gt=0)
    awarded_score: float = Field(ge=0)


class RubricAggregateRequest(BaseModel):
    submission_id: str
    criteria: list[RubricCriterionInput] = Field(min_length=1)


class RubricAggregateResponse(BaseModel):
    submission_id: str
    weighted_score: float
    weighted_max: float
    score_percent: float
    letter_grade: str


class CsvImportRequest(BaseModel):
    csv_content: str = Field(min_length=1)
    idempotency_key: Optional[str] = None


class CsvImportRow(BaseModel):
    row_number: int
    email: str
    course_slug: str
    role: str


class CsvImportResponse(BaseModel):
    processed_count: int
    duplicate_count: int
    error_count: int
    rows: list[CsvImportRow]
    errors: list[dict[str, Any]]
    idempotent_hit: bool = False


class CertificatePrepRequest(BaseModel):
    learner_name: str = Field(min_length=2)
    course_title: str = Field(min_length=2)
    instructor_name: str = Field(min_length=2)
    final_score: float = Field(ge=0, le=100)
    completed_at_iso: str


class CertificatePrepResponse(BaseModel):
    verification_code: str
    learner_name: str
    course_title: str
    instructor_name: str
    final_score: float
    honors_tier: str
    issued_date: str


# --- Learning Analytics (Assessment 06) ---
class LearnerRecordInput(BaseModel):
    user_id: str
    learner_name: str
    course_id: str
    course_title: str
    progress_percent: float = Field(ge=0, le=100)
    days_enrolled: int = Field(ge=0)
    inactive_days: int = Field(ge=0)
    failed_attempts: int = Field(default=0, ge=0)
    missed_deadlines: int = Field(default=0, ge=0)
    average_grade: Optional[float] = Field(default=None, ge=0, le=100)
    completed: bool = False


class AtRiskThresholds(BaseModel):
    min_progress_after_14_days: float = 50.0
    max_inactive_days: int = 10
    repeated_failure_count: int = 2
    missed_deadline_count: int = 1
    low_grade_percent: float = 65.0


class CohortAnalyticsRequest(BaseModel):
    records: list[LearnerRecordInput]
    thresholds: AtRiskThresholds = Field(default_factory=AtRiskThresholds)
    page: int = Field(default=1, ge=1)
    limit: int = Field(default=20, ge=1, le=100)


# --- AI Knowledge Pipeline & Grounded Service (Assessments 05, 06, 07, 08) ---
class IngestDocumentInput(BaseModel):
    document_id: str
    tenant_id: str = "edusphere-default"
    course_id: Optional[str] = None
    owner_user_id: Optional[str] = None
    title: str
    content: str
    access_scope: Literal["PUBLIC", "COURSE_ENROLLED", "INSTRUCTOR_ONLY", "PRIVATE_USER", "ADMIN_ONLY"] = "COURSE_ENROLLED"
    allowed_roles: list[str] = Field(default_factory=lambda: ["LEARNER", "INSTRUCTOR", "COURSE_AUTHOR", "ASSESSOR", "ADMINISTRATOR"])
    is_revoked: bool = False


class BatchIngestRequest(BaseModel):
    documents: list[IngestDocumentInput]
    chunk_size: int = Field(default=400, ge=100, le=2000)
    chunk_overlap: int = Field(default=60, ge=0, le=400)


class GroundedQueryRequest(BaseModel):
    user_id: str
    tenant_id: str = "edusphere-default"
    role: str
    enrolled_course_ids: list[str] = Field(default_factory=list)
    query: str = Field(min_length=2, max_length=2000)
    top_k: int = Field(default=3, ge=1, le=10)
    simulate_outage: bool = False


class AgentPlanRequest(BaseModel):
    user_id: str
    goal: str = Field(min_length=5, max_length=500)
    weekly_hours: float = Field(default=5.0, ge=1, le=60)
    enrolled_courses: list[dict[str, Any]] = Field(default_factory=list)
    idempotency_key: str = Field(min_length=6)
    max_steps: int = Field(default=6, ge=2, le=12)
