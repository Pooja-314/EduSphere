from collections import defaultdict
from typing import Any
from app.schemas.contracts import CohortAnalyticsRequest


def evaluate_cohort_analytics(req: CohortAnalyticsRequest) -> dict[str, Any]:
    t = req.thresholds
    total = len(req.records)
    completed_count = sum(1 for r in req.records if r.completed or r.progress_percent >= 100.0)
    avg_progress = round(sum(r.progress_percent for r in req.records) / total, 2) if total else 0.0
    graded = [r.average_grade for r in req.records if r.average_grade is not None]
    avg_grade = round(sum(graded) / len(graded), 2) if graded else 0.0

    by_course: dict[str, list[Any]] = defaultdict(list)
    at_risk_learners: list[dict[str, Any]] = []

    for r in req.records:
        by_course[r.course_id].append(r)
        reasons: list[str] = []
        if not r.completed:
            if r.days_enrolled >= 14 and r.progress_percent < t.min_progress_after_14_days:
                reasons.append(f"Low progress ({r.progress_percent}% after {r.days_enrolled} days)")
            if r.inactive_days >= t.max_inactive_days:
                reasons.append(f"Prolonged inactivity ({r.inactive_days} days >= {t.max_inactive_days}d)")
            if r.failed_attempts >= t.repeated_failure_count:
                reasons.append(f"Repeated assessment failures ({r.failed_attempts} >= {t.repeated_failure_count})")
            if r.missed_deadlines >= t.missed_deadline_count:
                reasons.append(f"Missed deadlines ({r.missed_deadlines} >= {t.missed_deadline_count})")
            if r.average_grade is not None and r.average_grade < t.low_grade_percent:
                reasons.append(f"Low average grade ({r.average_grade}% < {t.low_grade_percent}%)")

        if reasons:
            at_risk_learners.append(
                {
                    "user_id": r.user_id,
                    "learner_name": r.learner_name,
                    "course_id": r.course_id,
                    "course_title": r.course_title,
                    "progress_percent": r.progress_percent,
                    "risk_level": "HIGH" if len(reasons) >= 2 else "MEDIUM",
                    "reasons": reasons,
                    "methodology": "Transparent configurable rule-based classifier (not ML)",
                }
            )

    course_breakdown = []
    for cid, items in by_course.items():
        c_total = len(items)
        c_completed = sum(1 for x in items if x.completed or x.progress_percent >= 100.0)
        course_breakdown.append(
            {
                "course_id": cid,
                "course_title": items[0].course_title,
                "enrolled_count": c_total,
                "completion_rate": round((c_completed / c_total) * 100.0, 2) if c_total else 0.0,
                "average_progress": round(sum(x.progress_percent for x in items) / c_total, 2) if c_total else 0.0,
            }
        )

    # Paginate at-risk learners
    start = (req.page - 1) * req.limit
    end = start + req.limit

    return {
        "summary": {
            "total_enrollments": total,
            "completed_enrollments": completed_count,
            "completion_rate": round((completed_count / total) * 100.0, 2) if total else 0.0,
            "average_progress_percent": avg_progress,
            "average_grade_percent": avg_grade,
            "at_risk_count": len(at_risk_learners),
            "methodology": "Explainable threshold rules",
        },
        "thresholds_used": t.model_dump(),
        "course_breakdown": course_breakdown,
        "at_risk_learners": at_risk_learners[start:end],
        "pagination": {
            "page": req.page,
            "limit": req.limit,
            "total": len(at_risk_learners),
        },
    }
