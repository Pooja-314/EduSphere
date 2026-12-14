# EduSphere Deployment, Operations & Observability Guide

## 1. Deployment Architecture
EduSphere ships with production-style containerization and reverse proxy configuration:
- `docker-compose.yml`: Orchestrates PostgreSQL (`pgvector/pgvector:pg16`), Redis 7, MinIO S3, Express API, BullMQ Worker, FastAPI Analytics/AI Service, and Next.js Web across isolated networks (`edusphere_internal` and `edusphere_edge`).
- `infrastructure/docker/nginx.conf`: HTTPS-ready reverse proxy with TLS 1.2/1.3, HSTS, X-Frame-Options, and X-Content-Type-Options.
- Non-root container users (`edusphere`, `nextjs`) across all custom Dockerfiles.
- Private database networking: PostgreSQL and Redis bind only to `edusphere_internal` in production deployments (remove host port mappings in production overlays).

> **Note on Production Verification**: Live cloud DNS, TLS certificate provisioning, and remote hosting are documented as deployment-ready configurations because cloud hosting credentials are not present in this local environment.

## 2. Backup & Restore Procedures
- **Backup**: `./infrastructure/scripts/backup-postgres.sh` (creates timestamped gzipped `pg_dump` archives).
- **Restore**: `./infrastructure/scripts/restore-postgres.sh backups/edusphere_YYYYMMDD_HHMMSS.sql.gz`.

## 3. Observability & AI Monitoring
- **Correlation IDs**: Every API request carries `x-correlation-id` in headers, error responses, and structured JSON logs.
- **Health & Readiness**:
  - Express API: `GET /health` and `GET /ready` (verifies PostgreSQL connectivity, Redis status, AI feature flag).
  - FastAPI Service: `GET /health` and `GET /ready`.
- **AI Observability**:
  - Tracked in `AIUsageRecord` and surfaced in the Administrator Control Center (`/dashboard/admin`): request counts, total tokens, estimated USD cost, average latency, fallback frequency, and cost alert threshold (`AI_COST_ALERT_THRESHOLD_USD`).
- **Feature Flags & Graceful Degradation**:
  - Set `AI_ENABLED=false` to disable all AI/agent endpoints immediately without impacting enrollment, lessons, assessments, grading, or certificates.
  - On external LLM timeout/outage, the API returns verified RAG excerpts (`fallbackUsed: true`) instead of crashing.

## 4. Mock / Sandbox Integrations & Production Replacement Guide

| Integration | Local / Assessment Mode | Replacement Procedure for Production |
|---|---|---|
| **Video Streaming** | `MockVideoProvider` (`video.service.ts`) | Implement `VideoProvider` using Mux, Vimeo, or Cloudflare Stream signed playback URLs. |
| **Object Storage** | MinIO S3 (`@aws-sdk/client-s3`) with local fallback | Point `S3_ENDPOINT`, `S3_BUCKET`, and IAM credentials to AWS S3 / GCS / Cloudflare R2. |
| **Email** | `MockEmailService` logging to `IntegrationEvent` | Swap adapter with SendGrid, Postmark, or AWS SES API client. |
| **Calendar** | `MockCalendarService` | Swap adapter with Google Calendar or Microsoft Graph OAuth API. |
| **Payments** | `SandboxPaymentService` with HMAC-SHA256 webhooks | Swap with Stripe Checkout & Stripe Webhook signature verification. |
| **LLM & Embeddings** | Deterministic mock (`AI_PROVIDER=mock`) | Set `AI_PROVIDER=openai-compatible`, `AI_API_BASE_URL`, `AI_API_KEY`, and `AI_MODEL`. |
