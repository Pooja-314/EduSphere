# Assessment 07 — Progress & Assessment Engine + Stateful Agentic Workflow

## Objective
Enforce sequential lesson unlocking, prerequisites, attempt limits, grading states, re-evaluation, backend certificate eligibility, and a bounded stateful Learning Plan Agent.

## Implementation Details
Implemented transactional lesson completion + course progress recalculation, concurrency-safe assessment attempt creation, automatic grading, rubric re-evaluation, server-side certificate eligibility, and a bounded 5-node Personalized Learning Plan Agent with checkpoints, allowlisted tools, idempotency, and Human-in-the-Loop approval.

## Relevant File Locations
- `apps/api/src/modules/enrollments/enrollments.service.ts`
- `apps/api/src/modules/assessments/assessments.service.ts`
- `apps/api/src/modules/certificates/certificates.service.ts`
- `apps/api/src/modules/ai/agent.service.ts`

## Architecture Decisions
Every state transition is persisted in PostgreSQL inside ACID transactions; agent executions cannot persist LearningPlan records until an explicit AgentApproval is recorded by the owning learner.

## APIs & Contracts
PATCH /api/v1/enrollments/lessons/:id/progress, POST /api/v1/assessments/:id/attempts, POST /api/v1/certificates/issue/:courseId, POST /api/v1/ai/agent/learning-plan, POST /api/v1/ai/agent/executions/:id/decide.

## Automated Tests & Results
- **Test Suites**: Prerequisite bypass (403), duplicate attempt idempotency, premature certificate denial (403), and HITL agent approval verified in edusphere.integration.test.ts.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Open /courses/:id/learn and /dashboard/ai as Maya Patel.

## Known Limitations
None for core engine; agent uses deterministic planning logic when AI_PROVIDER=mock.
