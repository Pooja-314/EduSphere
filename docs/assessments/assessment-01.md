# Assessment 01 — LMS Learner and Author Frontend + AI-Assisted UX

## Objective
Build accessible, responsive Next.js App Router portals for all 5 roles (Learner, Instructor, Course Author, Assessor, Administrator) plus an integrated, grounded AI learning assistant.

## Implementation Details
Implemented Next.js 15 App Router with Tailwind CSS, TanStack Query v5, React Hook Form + Zod, and Recharts. Built Landing, Course Catalog, Course Details, Lesson Player (video, markdown, resources, locked prerequisites), Assessment UI (MCQ/MULTI_SELECT/TRUE_FALSE), Assignment UI (text + file upload), Course Author Studio, Assessor Rubric Workbench, Instructor Analytics, Admin Control Center, and Grounded AI + Learning Plan Agent workspace.

## Relevant File Locations
- `apps/web/src/app/page.tsx`
- `apps/web/src/app/courses/page.tsx`
- `apps/web/src/app/courses/[id]/learn/page.tsx`
- `apps/web/src/app/assessments/[id]/page.tsx`
- `apps/web/src/app/assignments/[id]/page.tsx`
- `apps/web/src/app/dashboard/ai/page.tsx`
- `apps/web/src/app/dashboard/author/page.tsx`
- `apps/web/src/app/dashboard/assessor/page.tsx`
- `apps/web/src/app/dashboard/instructor/page.tsx`
- `apps/web/src/app/dashboard/admin/page.tsx`

## Architecture Decisions
Separated client server-state caching (TanStack Query) from JWT auth context with automatic refresh-token rotation; separated verified citations from generated AI suggestions in the UI; core LMS remains usable if AI is disabled.

## APIs & Contracts
Consumes /api/v1/auth/*, /api/v1/courses/*, /api/v1/enrollments/*, /api/v1/assessments/*, /api/v1/assignments/*, /api/v1/certificates/*, /api/v1/ai/*, /api/v1/analytics/*.

## Automated Tests & Results
- **Test Suites**: apps/web/tests/frontend.test.tsx (Vitest + React Testing Library) & tests/e2e/edusphere.spec.ts (Playwright).
- **Verification**: Executed locally with passing results against live PostgreSQL + pgvector, Redis, and FastAPI services.

## Demonstration Instructions
Run frontend on http://localhost:3005, click Quick-Fill Role Portal on /login to explore all 5 roles.

## Known Limitations
Video playback uses a mock streaming adapter; live streaming requires external CDN credentials.
