import csv
import hashlib
import io
import re
from typing import Any
from app.schemas.contracts import (
    CertificatePrepRequest,
    CertificatePrepResponse,
    CsvImportRequest,
    CsvImportResponse,
    CsvImportRow,
    GradeAssessmentRequest,
    GradeAssessmentResponse,
    QuestionGradeResult,
    RubricAggregateRequest,
    RubricAggregateResponse,
)

_IDEMPOTENT_CSV_CACHE: dict[str, CsvImportResponse] = {}
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_VALID_ROLES = {"LEARNER", "INSTRUCTOR", "COURSE_AUTHOR", "ASSESSOR", "ADMINISTRATOR"}


def letter_grade(percent: float) -> str:
    if percent >= 90:
        return "A"
    if percent >= 80:
        return "B"
    if percent >= 70:
        return "C"
    if percent >= 60:
        return "D"
    return "F"


def grade_assessment_deterministic(req: GradeAssessmentRequest) -> GradeAssessmentResponse:
    answer_map = {a.question_id: sorted(set(a.selected_option_ids)) for a in req.answers}
    total_score = 0.0
    max_score = 0.0
    results: list[QuestionGradeResult] = []

    for q in req.questions:
        max_score += q.points
        selected = answer_map.get(q.question_id, [])
        expected = sorted(set(q.correct_option_ids))
        is_correct = selected == expected
        awarded = q.points if is_correct else 0.0
        total_score += awarded
        results.append(
            QuestionGradeResult(
                question_id=q.question_id,
                is_correct=is_correct,
                points_awarded=round(awarded, 2),
                max_points=round(q.points, 2),
            )
        )

    score_percent = round((total_score / max_score) * 100.0, 2) if max_score > 0 else 0.0
    return GradeAssessmentResponse(
        assessment_id=req.assessment_id,
        total_score=round(total_score, 2),
        max_score=round(max_score, 2),
        score_percent=score_percent,
        passed=score_percent >= req.passing_score_percent,
        letter_grade=letter_grade(score_percent),
        results=results,
    )


def aggregate_rubric(req: RubricAggregateRequest) -> RubricAggregateResponse:
    weighted_score = 0.0
    weighted_max = 0.0
    for c in req.criteria:
        if c.awarded_score > c.max_points:
            raise ValueError(f"Awarded score {c.awarded_score} exceeds max_points {c.max_points} for '{c.title}'")
        weighted_score += c.awarded_score * c.weight
        weighted_max += c.max_points * c.weight

    pct = round((weighted_score / weighted_max) * 100.0, 2) if weighted_max > 0 else 0.0
    return RubricAggregateResponse(
        submission_id=req.submission_id,
        weighted_score=round(weighted_score, 2),
        weighted_max=round(weighted_max, 2),
        score_percent=pct,
        letter_grade=letter_grade(pct),
    )


def import_enrollment_csv(req: CsvImportRequest) -> CsvImportResponse:
    if req.idempotency_key and req.idempotency_key in _IDEMPOTENT_CSV_CACHE:
        cached = _IDEMPOTENT_CSV_CACHE[req.idempotency_key]
        return cached.model_copy(update={"idempotent_hit": True})

    reader = csv.DictReader(io.StringIO(req.csv_content.strip()))
    required_cols = {"email", "course_slug", "role"}
    if not reader.fieldnames or not required_cols.issubset({f.strip().lower() for f in reader.fieldnames}):
        return CsvImportResponse(
            processed_count=0,
            duplicate_count=0,
            error_count=1,
            rows=[],
            errors=[{"row": 0, "reason": "CSV missing required columns: email, course_slug, role"}],
        )

    seen_keys: set[tuple[str, str]] = set()
    rows: list[CsvImportRow] = []
    errors: list[dict[str, Any]] = []
    duplicates = 0

    for idx, raw in enumerate(reader, start=2):
        norm = {(k or "").strip().lower(): (v or "").strip() for k, v in raw.items()}
        email = norm.get("email", "").lower()
        course_slug = norm.get("course_slug", "").lower()
        role = norm.get("role", "LEARNER").upper()

        if not _EMAIL_RE.match(email):
            errors.append({"row": idx, "reason": f"Invalid email format: '{email}'"})
            continue
        if not course_slug or len(course_slug) < 3:
            errors.append({"row": idx, "reason": f"Invalid course_slug: '{course_slug}'"})
            continue
        if role not in _VALID_ROLES:
            errors.append({"row": idx, "reason": f"Invalid role: '{role}'"})
            continue

        dedup_key = (email, course_slug)
        if dedup_key in seen_keys:
            duplicates += 1
            continue
        seen_keys.add(dedup_key)
        rows.append(CsvImportRow(row_number=idx, email=email, course_slug=course_slug, role=role))

    resp = CsvImportResponse(
        processed_count=len(rows),
        duplicate_count=duplicates,
        error_count=len(errors),
        rows=rows,
        errors=errors,
        idempotent_hit=False,
    )
    if req.idempotency_key:
        _IDEMPOTENT_CSV_CACHE[req.idempotency_key] = resp
    return resp


def prepare_certificate_data(req: CertificatePrepRequest) -> CertificatePrepResponse:
    digest = hashlib.sha256(
        f"{req.learner_name.strip().lower()}|{req.course_title.strip().lower()}|{req.completed_at_iso}".encode("utf-8")
    ).hexdigest()[:8].upper()
    honors = "With Distinction" if req.final_score >= 90 else "Merit" if req.final_score >= 80 else "Standard Completion"
    return CertificatePrepResponse(
        verification_code=f"EDUSPHERE-CERT-{req.completed_at_iso[:4]}-{digest}",
        learner_name=req.learner_name.strip(),
        course_title=req.course_title.strip(),
        instructor_name=req.instructor_name.strip(),
        final_score=round(req.final_score, 2),
        honors_tier=honors,
        issued_date=req.completed_at_iso[:10],
    )
