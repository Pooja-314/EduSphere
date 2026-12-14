# Assessment 03 — Learning Data Model + AI-Ready Embeddings & Retrieval

## Objective
Design a normalized PostgreSQL schema with ACID transactions, uniqueness constraints, Prisma migrations, and pgvector-backed RAG tables.

## Implementation Details
Authored 35+ Prisma models in prisma/schema.prisma covering Users, Roles, RefreshTokens, Courses, CourseVersions, Topics, Lessons, LessonPrerequisites, Enrollments, LessonProgress, Assessments, AssessmentVersions, Questions, Attempts, Assignments, Rubrics, RubricScores, Grades, Certificates, Payments, PaymentEvents, AuditLogs, Documents, DocumentChunks, Embeddings (vector(64)), AIUsageRecords, AgentExecutions, AgentCheckpoints, and AgentApprovals.

## Relevant File Locations
- `prisma/schema.prisma`
- `prisma/migrations/20261214083058_init/migration.sql`
- `prisma/seed.ts`
- `apps/api/src/modules/ai/rag.service.ts`

## Architecture Decisions
Combined native PostgreSQL pgvector column with normalized JSON vector companion for deterministic local/CI testing. Enforced unique constraints preventing duplicate enrollments, attempts, payments, and certificates.

## APIs & Contracts
POST /api/v1/ai/rag/reindex, POST /api/v1/ai/chat.

## Automated Tests & Results
- **Test Suites**: Prisma migration + seed verified against live PostgreSQL 16 + pgvector; retrieval tenant/role isolation verified in both Vitest and Pytest.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Run npm run prisma:migrate && npm run prisma:seed.

## Known Limitations
Deterministic 64-dim embeddings are used in mock mode; production deployments configure OpenAI-compatible 1536-dim embeddings.
