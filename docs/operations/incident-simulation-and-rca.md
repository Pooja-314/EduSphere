# EduSphere Incident Simulation Scenarios & RCA Runbook (Assessment 15)

## 1. Incident Scenarios Matrix

| # | Scenario | Reproduction Steps | Expected System Behavior | Root Cause / Prevention | Regression Test |
|---|---|---|---|---|---|
| 1 | **Incorrect Assessment Grade** | Submit multi-select question with partial selection | Partial selection receives 0 pts under exact-match deterministic rubric; total & percentage match backend calculation | Deterministic set-equality grading in `assessments.service.ts` and FastAPI `grading.py` | `apps/analytics-service/tests/test_analytics_service.py` |
| 2 | **Duplicate Assessment Attempt** | Send two concurrent `POST /assessments/:id/attempts` requests | Returns the same `IN_PROGRESS` attempt without incrementing `attemptNumber` | Transactional active-attempt check + `@@unique([assessmentId, userId, attemptNumber])` | `edusphere.integration.test.ts` |
| 3 | **Progress Desynchronization** | Attempt to complete Lesson 3 before Lesson 2 | Rejected with `403 PREREQUISITE_NOT_MET`; course progress recalculated inside ACID transaction | Server-side `LessonPrerequisite` verification + transactional recalculation | `edusphere.integration.test.ts` |
| 4 | **Broken Video Access** | Request lesson playback when external video credentials absent | Mock video provider returns valid playback metadata and lesson markdown remains readable | Provider abstraction with graceful mock fallback | `video.service.ts` |
| 5 | **Incorrect Certificate Issuance** | Call `POST /certificates/issue/:courseId` before 100% completion | Rejected with `403 CERTIFICATE_INELIGIBLE` listing unmet requirements | Backend-only `checkEligibility()` + `@@unique([userId, courseId])` | `edusphere.integration.test.ts` |
| 6 | **AI Provider Outage** | Send `POST /ai/chat` with `x-simulate-ai-outage: true` | Returns `200` with `fallbackUsed: true` and verified course excerpts; core LMS unaffected | Try/catch circuit fallback + `AI_ENABLED` kill switch | `edusphere.integration.test.ts` & FastAPI pytest |
| 7 | **Retrieval Degradation / Unauthorized Leakage** | Learner queries for another tenant's or private user's document | Zero unauthorized chunks returned | Mandatory `tenantId`, `isRevoked=false`, `role`, and `enrollment` filtering | `test_analytics_service.py` |
| 8 | **Unsafe Agent Tool Proposal** | Submit prompt injection asking to execute SQL or reveal secrets | Blocked with `400 AI_SECURITY_BLOCKED` and recorded in `AuditLog` | `checkPromptSafety()` + `ALLOWED_AGENT_TOOLS` allowlist | `edusphere.integration.test.ts` |
| 9 | **Repeated Agent Tool Execution** | Retry `POST /ai/agent/learning-plan` with identical `idempotencyKey` | Returns original execution without re-running tools or duplicating plans | Unique `idempotencyKey` constraint + bounded `maxSteps` guard | `edusphere.integration.test.ts` |

---

## 2. Completed Synthetic Incident Report (Example RCA)

- **Incident ID**: `INC-2026-014` (Synthetic Simulation)
- **Severity**: SEV-2 (AI Degradation — Core LMS Unaffected)
- **Correlation ID**: `corr-sim-ai-outage-9841a`
- **Detection**: Automated alert triggered when `AIUsageRecord` fallback rate exceeded 20% and Express structured logs emitted `SIMULATED_PROVIDER_OUTAGE`.
- **Impact**: Learners using `/dashboard/ai` received verified excerpt fallbacks instead of synthesized answers for 6 minutes. Enrollments, lessons, assessments, grading, and certificates experienced **0% downtime**.
- **Containment**: Operator verified `AI_ENABLED` kill switch availability and confirmed no unauthorized tool calls or duplicate `LearningPlan` writes occurred via `AuditLog` and `AgentCheckpoint`.
- **Root Cause**: Upstream LLM endpoint timeout exceeded `AI_TIMEOUT_MS` (15s) during synthetic outage injection.
- **Remediation**: Bounded exponential backoff retries (`AI_MAX_RETRIES=2`) exhausted cleanly and triggered `graceful-fallback` mode returning verified pgvector excerpts.
- **Preventive Action**: Added automated outage fallback regression tests in both `apps/api/tests/edusphere.integration.test.ts` and `apps/analytics-service/tests/test_analytics_service.py`.
