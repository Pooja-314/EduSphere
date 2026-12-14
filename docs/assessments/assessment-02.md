# Assessment 02 — LMS Backend APIs + LLM-Backed Application APIs

## Objective
Implement modular Express.js REST APIs for the full learning lifecycle alongside a provider-agnostic, versioned LLM orchestration boundary.

## Implementation Details
Built modular Express TypeScript service/route modules under apps/api/src/modules with correlation IDs, Zod validation, consistent JSON response/error envelopes, Swagger/OpenAPI docs, rate limiting, and provider-agnostic LLM client with timeout, exponential backoff retries, deterministic mock mode, and graceful fallback.

## Relevant File Locations
- `apps/api/src/app.ts`
- `apps/api/src/modules/courses/courses.service.ts`
- `apps/api/src/modules/enrollments/enrollments.service.ts`
- `apps/api/src/modules/assessments/assessments.service.ts`
- `apps/api/src/modules/assignments/assignments.service.ts`
- `apps/api/src/modules/certificates/certificates.service.ts`
- `apps/api/src/modules/ai/ai.service.ts`

## Architecture Decisions
Express owns all authoritative PostgreSQL writes. LLM provider credentials remain server-side only and usage metadata is logged without exposing secrets.

## APIs & Contracts
All /api/v1/* endpoints documented at http://localhost:4005/api/docs.

## Automated Tests & Results
- **Test Suites**: apps/api/tests/edusphere.integration.test.ts (Supertest + Vitest: 9/9 passing).
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Open http://localhost:4005/api/docs or import docs/api/postman-collection.json.

## Known Limitations
Defaults to AI_PROVIDER=mock locally; switch to AI_PROVIDER=openai-compatible with AI_API_KEY for hosted LLM calls.
