# Assessment 06 — FastAPI Learning Analytics + Model & Retrieval Service

## Objective
Deliver cohort completion metrics, explainable rule-based at-risk learner indicators, and a grounded Q&A FastAPI endpoint with health/readiness probes.

## Implementation Details
Implemented evaluate_cohort_analytics with configurable AtRiskThresholds (explicitly labeled as transparent threshold rules, not ML), pagination, structured JSON timing logs, /health, /ready, and grounded Q&A with outage fallback.

## Relevant File Locations
- `apps/analytics-service/app/analytics/engine.py`
- `apps/analytics-service/app/ai/orchestrator.py`
- `apps/analytics-service/app/main.py`

## Architecture Decisions
Explicitly separates rule-based risk heuristics from machine learning claims and returns human-readable trigger reasons for every flagged learner.

## APIs & Contracts
POST /api/v1/analytics/cohort, POST /api/v1/ai/grounded-qa, GET /health, GET /ready.

## Automated Tests & Results
- **Test Suites**: Verified in test_analytics_service.py including <500ms latency benchmark and outage fallback test.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Sign in as Instructor or Admin to view live at-risk learner indicators (Jordan Rivera).

## Known Limitations
Analytics service accepts typed payloads from Express rather than duplicating authoritative business tables.
