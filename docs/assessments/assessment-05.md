# Assessment 05 — Python Grading & Content Utilities + Python AI Knowledge Pipeline

## Objective
Build a separately deployable FastAPI service for deterministic grading, rubric aggregation, CSV imports, certificate prep, and a typed AI knowledge ingestion pipeline.

## Implementation Details
Implemented deterministic MCQ/MULTI_SELECT/TRUE_FALSE grading, weighted rubric aggregation with bounds validation, deduplicated/idempotent CSV import with malformed-row isolation, certificate verification code preparation, and a resumable/idempotent Python chunking + embedding pipeline.

## Relevant File Locations
- `apps/analytics-service/app/services/grading.py`
- `apps/analytics-service/app/retrieval/pipeline.py`
- `apps/analytics-service/app/schemas/contracts.py`

## Architecture Decisions
Strict Pydantic v2 contracts isolate bad rows without aborting valid batch records; content hashing makes re-ingestion idempotent.

## APIs & Contracts
POST /api/v1/grading/assessment, /grading/rubric, /content/csv-import, /certificates/prepare, /pipeline/ingest.

## Automated Tests & Results
- **Test Suites**: apps/analytics-service/tests/test_analytics_service.py (7/7 Pytest tests passing).
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Run pytest -v in apps/analytics-service or explore http://localhost:8005/docs.

## Known Limitations
In-memory pipeline store resets on service restart unless connected to external PostgreSQL persistence.
