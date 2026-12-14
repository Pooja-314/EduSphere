# Assessment 08 — EdTech Integrations + Tool Calling & MCP-Compatible Registry

## Objective
Implement provider abstractions for video, S3/MinIO object storage, email, calendar, and HMAC-verified sandbox payments plus MCP-compatible agent tool definitions.

## Implementation Details
Built VideoProvider (MockVideoProvider), S3 StorageService (MinIO with local fallback + MIME/size validation), MockEmailService, MockCalendarService, SandboxPaymentService (HMAC-SHA256 webhook verification + PaymentEvent idempotency), and /api/v1/mcp/tools returning machine-readable JSON schemas distinguishing read-only vs write-requires-approval tools.

## Relevant File Locations
- `apps/api/src/services/integrations/payment.service.ts`
- `apps/api/src/services/integrations/storage.service.ts`
- `apps/api/src/services/integrations/video.service.ts`
- `apps/api/src/services/integrations/email.service.ts`
- `apps/api/src/services/integrations/calendar.service.ts`
- `apps/analytics-service/app/ai/orchestrator.py`

## Architecture Decisions
Every external dependency sits behind an explicit interface with clearly marked mock/sandbox mode and documented production swap paths.

## APIs & Contracts
POST /api/v1/integrations/payments/checkout, /payments/webhook, /calendar/reminders, GET /integrations/status, GET /api/v1/mcp/tools (FastAPI).

## Automated Tests & Results
- **Test Suites**: Invalid HMAC signature (401), valid webhook activation (200), idempotent replay, and MCP tool schema verification all passing.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Enroll in the paid course ($49 Sandbox) via /courses and complete the 1-click sandbox webhook.

## Known Limitations
Video, email, calendar, and payment gateways are sandbox/mock adapters by design for local reproducibility.
