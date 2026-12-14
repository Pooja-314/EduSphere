# EduSphere — Enterprise AI-Powered Learning Management System

EduSphere is a full-stack, enterprise-grade Learning Management System (LMS) engineered as a modular monorepo with strict service boundaries, server-enforced business rules, PostgreSQL + `pgvector` semantic retrieval, a separately deployable Python FastAPI analytics & grading service, BullMQ asynchronous workers, and a bounded Human-in-the-Loop Personalized Learning Plan Agent.

---

## Key Features

- **5 Role-Based Portals (Server-Enforced RBAC + Resource Authorization)**:
  - **Learner**: Course discovery, enrollment, sequential lesson player with prerequisite locking, timed assessments, file/text assignments, verified certificates, and grounded AI assistant.
  - **Instructor**: Course analytics, Recharts progress/completion visualizations, pending grading counts, and explainable at-risk learner monitoring.
  - **Course Author**: Course creation, versioned snapshots (`CourseVersion`), topic/lesson/assessment authoring, Draft/Published/Archived lifecycle, and AI course description drafting.
  - **Assessor**: Assigned grading queue, rubric criterion scoring, instructor feedback, and re-evaluation support.
  - **Administrator**: Platform KPIs, user & role management, sandbox revenue tracking, audit logs, AI observability, and system health.
- **Grounded AI Assistant & Bounded Learning Plan Agent**:
  - Provider-agnostic LLM abstraction (OpenAI-compatible endpoint + deterministic mock provider for zero-credential local operation & CI).
  - Tenant-, role-, and enrollment-scoped `pgvector` retrieval with citations distinguishing Verified Records from Generated Suggestions.
  - Prompt-injection detection, indirect-injection sanitization, tool allowlists (`get_learner_progress`, `recommend_learning_resources`), checkpoint persistence, idempotency, and mandatory Human-in-the-Loop approval.
  - Graceful degradation (`AI_ENABLED` feature flag + provider outage fallback).

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query v5, React Hook Form, Zod, Recharts |
| **Core Backend** | Node.js 22, Express.js, TypeScript, Prisma ORM, JWT (Access + Refresh Rotation/Revocation), Swagger/OpenAPI |
| **Python Service** | Python 3.12/3.13, FastAPI, Pydantic v2, HTTPX, Pytest |
| **Database** | PostgreSQL 16 + `pgvector` extension, Prisma Migrations |
| **Cache & Jobs** | Redis 7, BullMQ (retries, exponential backoff, DLQ event logging) |
| **Storage & Integrations** | MinIO (S3-compatible) with local fallback; Mock Video, Email, Calendar, and HMAC-verified Sandbox Payments |
| **Testing** | Vitest, Supertest, React Testing Library, Pytest, HTTPX, Playwright |
| **Infrastructure & CI/CD** | Docker, Docker Compose, Nginx HTTPS Reverse Proxy, GitHub Actions |

---

## Architecture

- `apps/web` — Next.js App Router frontend (port `3005`)
- `apps/api` — Authoritative Express REST API & BullMQ worker (port `4005`)
- `apps/analytics-service` — Separately deployable FastAPI service for deterministic grading, CSV ingestion, explainable cohort analytics, Python knowledge pipeline, and MCP-compatible tool registry (port `8005`)
- `packages/shared-types`, `packages/validation`, `packages/shared-config` — Shared TypeScript contracts, Zod schemas, thresholds, and versioned prompt registry
- `prisma/` — Normalized relational + `pgvector` schema, SQL migrations, and synthetic seed data
- `infrastructure/` — Multi-stage non-root Dockerfiles, Nginx HTTPS config, PostgreSQL backup/restore scripts
- `docs/` — Architecture diagrams, Postman collection, security & AI governance, deployment guide, incident RCA, and all 15 individual assessment reports

See [docs/architecture/architecture-diagrams.md](docs/architecture/architecture-diagrams.md) for Mermaid system, ER, service communication, RAG, and agent workflow diagrams.

---

## Prerequisites

- Node.js >= 20 (tested with Node v22.13)
- Python >= 3.11 (tested with Python 3.13)
- Docker & Docker Compose

---

## Local Setup & Quick Start

1. **Configure Environment**:
   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   ```
   Per-service environment templates are provided for cloud & local parity:
   - Root Docker/Monorepo: [`.env.example`](.env.example)
   - Express API & Worker: [`apps/api/.env.example`](apps/api/.env.example)
   - Next.js Web Portal: [`apps/web/.env.example`](apps/web/.env.example)
   - FastAPI Analytics & AI Service: [`apps/analytics-service/.env.example`](apps/analytics-service/.env.example)

   *(Default local ports are mapped to `5435` Postgres, `6385` Redis, `9005` MinIO, `4005` API, `8005` FastAPI, `3005` Web to avoid conflicts with other local services.)*

2. **Start Infrastructure (PostgreSQL + pgvector, Redis, MinIO)**:
   ```bash
   docker compose up -d postgres redis minio
   ```

3. **Install Dependencies, Build Shared Packages, Migrate & Seed Database**:
   ```bash
   npm install
   npm run build:packages
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```

4. **Start Services Locally**:
   - Express API: `npm run dev:api` (Swagger docs at `http://localhost:4005/api/docs`)
   - BullMQ Worker: `npm run dev:worker`
   - FastAPI Service:
     ```bash
     cd apps/analytics-service
     python -m venv .venv
     .venv/Scripts/activate   # or source .venv/bin/activate
     pip install -r requirements.txt
     uvicorn app.main:app --port 8005 --reload
     ```
   - Next.js Web: `npm run dev:web` (`http://localhost:3005`)

5. **Full Docker Compose Startup**:
   ```bash
   docker compose up -d --build
   ```

---

## Synthetic Demo Credentials

All seeded records use 100% synthetic data. Use the Quick-Fill Role Portal on `/login` or enter:

| Role | Email | Password |
|---|---|---|
| **Administrator** | `admin@edusphere.edu` | `Admin123!` |
| **Instructor** | `instructor@edusphere.edu` | `Instructor123!` |
| **Course Author** | `author@edusphere.edu` | `Author123!` |
| **Assessor** | `assessor@edusphere.edu` | `Assessor123!` |
| **Learner (Active + Cert)** | `learner@edusphere.edu` | `Learner123!` |
| **Learner (At-Risk Demo)** | `learner.atrisk@edusphere.edu` | `Learner123!` |
| **Learner (Advanced)** | `learner.advanced@edusphere.edu` | `Learner123!` |

**Public Certificate Verification Code**: `EDUSPHERE-CERT-2026-FS001` (verify at `/verify`).

---

## Running Tests & Quality Checks

```bash
# TypeScript type-checking across all 5 workspaces
npm run typecheck

# Express API integration, security, workflow & AI evaluation tests
npm run test:api

# Next.js frontend unit & component tests
npm run test:web

# FastAPI grading, analytics, RAG isolation & agent graph tests
cd apps/analytics-service && pytest -v

# Production builds
npm run build

# End-to-End Playwright tests (requires API + Web running)
npm run test:e2e
```

---

## API Documentation & Postman

- **Swagger UI (Express API)**: `http://localhost:4005/api/docs`
- **OpenAPI JSON (Express API)**: `http://localhost:4005/api/openapi.json`
- **FastAPI OpenAPI Docs**: `http://localhost:8005/docs`
- **Postman Collection**: [docs/api/postman-collection.json](docs/api/postman-collection.json)

---

## Cloud Deployment & QA Documentation

- **Zero-Cost Cloud Deployment Guide** (Vercel + Render + Neon `pgvector` + Upstash Redis + Cloudflare R2): [docs/operations/zero-cost-cloud-deployment.md](docs/operations/zero-cost-cloud-deployment.md)
- **Production Operations, Nginx HTTPS & Backups**: [docs/operations/deployment-and-observability.md](docs/operations/deployment-and-observability.md)
- **Complete QA Audit Report & Evidence**: [docs/qa/final-qa-audit-report.md](docs/qa/final-qa-audit-report.md)

---

## Known Limitations & Mocked Integrations

- **Video, Email, Calendar, and Payments** use clearly marked mock/sandbox adapters so the entire platform operates locally without paid credentials. See [docs/operations/deployment-and-observability.md](docs/operations/deployment-and-observability.md) for production replacement steps.
- **LLM Provider**: Defaults to `AI_PROVIDER=mock` for deterministic local execution and CI gating; switch to `AI_PROVIDER=openai-compatible` with `AI_API_KEY` for live LLM inference.
- **Cloud Hosting / Live HTTPS**: Production Nginx HTTPS configuration and PostgreSQL backup/restore scripts are provided and ready to deploy, but live cloud DNS/TLS provisioning requires external cloud credentials.
