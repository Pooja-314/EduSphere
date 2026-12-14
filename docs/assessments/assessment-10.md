# Assessment 10 — Git & Course-Content Governance + Versioned Prompts & Agents

## Objective
Implement database-tracked CourseVersion, AssessmentVersion, AIPromptVersion, and Git governance conventions with rollback strategy.

## Implementation Details
Every course update increments currentVersion and persists a CourseVersion snapshot; assessments record AssessmentVersion; prompts are versioned in packages/shared-config and AIPromptVersion with owner metadata and rollback via AI_PROMPT_VERSION.

## Relevant File Locations
- `packages/shared-config/src/index.ts`
- `apps/api/src/modules/courses/courses.service.ts`
- `docs/security/security-and-ai-governance.md`

## Architecture Decisions
Treats prompts, agent graphs, and course curricula as immutable versioned artifacts with audit trails.

## APIs & Contracts
PATCH /api/v1/courses/:courseId (records CourseVersion), GET /api/v1/ai/status.

## Automated Tests & Results
- **Test Suites**: Course version creation verified in seed and author studio; prompt version verified in AI API tests.
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Update a course in /dashboard/author and observe incremented version number.

## Known Limitations
GitHub branch protection rules must be configured in repository settings after pushing to a remote.
