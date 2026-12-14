# Assessment 04 — Learning Authorization + AI Security & Responsible Access

## Objective
Enforce JWT authentication with refresh rotation/revocation, 5-role RBAC, resource-level authorization, and AI security controls.

## Implementation Details
Implemented bcrypt password hashing, JWT access/refresh rotation with family reuse detection, password reset flow, requireRoles middleware, course ownership checks, assessor assignment checks, prompt-injection detection, indirect injection scrubbing, tool allowlists, and Human-in-the-Loop approvals.

## Relevant File Locations
- `apps/api/src/modules/auth/auth.service.ts`
- `apps/api/src/middleware/auth.ts`
- `apps/api/src/modules/ai/security.ts`
- `docs/security/security-and-ai-governance.md`

## Architecture Decisions
Never trust frontend role flags; every sensitive API endpoint and agent tool independently validates JWT claims and PostgreSQL ownership/enrollment records.

## APIs & Contracts
POST /api/v1/auth/register, /login, /refresh, /logout, /forgot-password, /reset-password, GET /me.

## Automated Tests & Results
- **Test Suites**: Unauthorized RBAC access (403), token reuse revocation (401), prompt injection (400), and cross-user agent approval denial (403) all verified in edusphere.integration.test.ts.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Attempt admin endpoints or prompt injection while signed in as Learner.

## Known Limitations
Rate limiter uses in-memory buckets locally; multi-instance production should use Redis-backed rate limiting.
