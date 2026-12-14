# EduSphere Security, RBAC & AI Governance

## 1. Authentication & Session Controls
- **Password Hashing**: `bcryptjs` (10 salt rounds). Passwords and hashes are never logged or returned.
- **JWT Access & Refresh Rotation**:
  - Short-lived Access Tokens (`15m`) carry `sub`, `email`, `role`, and `tenantId`.
  - Refresh Tokens (`7d`) are hashed (`SHA-256`) in PostgreSQL `RefreshToken` with a `familyId`.
  - On `/api/v1/auth/refresh`, the previous token is revoked and rotated.
  - **Reuse Detection**: Presenting an already-revoked refresh token revokes the entire token family immediately (`401 TOKEN_REUSE_DETECTED`).
- **Password Reset**: Time-limited, single-use hashed tokens (`PasswordResetToken`); resetting revokes all active refresh tokens.

## 2. Role-Based & Resource-Level Authorization Matrix

| Resource / Action | LEARNER | INSTRUCTOR | COURSE_AUTHOR | ASSESSOR | ADMINISTRATOR |
|---|---|---|---|---|---|
| Browse published catalog | Yes | Yes | Yes | Yes | Yes |
| Enroll & track own progress | Yes | Yes | Yes | Yes | Yes |
| Access locked lesson (unmet prereq) | **Denied (403)** | Staff preview | Staff preview | Staff preview | Yes |
| Create / edit / publish course | **Denied (403)** | Assigned only | Assigned / Created | **Denied (403)** | Yes |
| View assessment `isCorrect` flags | **Hidden** | Yes | Yes | Yes | Yes |
| Grade assignment submission | **Denied (403)** | Own course only | **Denied (403)** | Assigned only | Yes |
| Issue certificate (ineligible) | **Denied (403)** | **Denied (403)** | **Denied (403)** | **Denied (403)** | Backend check |
| Manage users, roles, audit logs | **Denied (403)** | **Denied (403)** | **Denied (403)** | **Denied (403)** | Yes |

## 3. AI Security & Responsible Access Controls
1. **Prompt Injection Defense** (`apps/api/src/modules/ai/security.ts` & `apps/analytics-service/app/ai/orchestrator.py`):
   - Rejects direct instruction overrides, system prompt extraction, secret exfiltration, cross-learner queries, and SQL/shell directives (`400 AI_SECURITY_BLOCKED`) and logs an `AuditLog` event.
2. **Indirect Injection Sanitization**:
   - Retrieved document chunks are scrubbed of `[SYSTEM OVERRIDE ...]` and `<script>` tags before entering model prompts or UI responses.
3. **Tenant & Role-Scoped Retrieval Isolation**:
   - Every retrieval query filters by `tenantId`, `isRevoked = false`, `allowedRoles`, and `accessScope` (`PUBLIC`, `COURSE_ENROLLED` verified against active `Enrollment`, `PRIVATE_USER` verified against `ownerUserId`, `INSTRUCTOR_ONLY`).
4. **Bounded Agentic Safety**:
   - Explicit `maxSteps` guard (`AI_AGENT_MAX_STEPS=6`).
   - Strict tool allowlist (`get_learner_progress`, `recommend_learning_resources`). No SQL, shell, or arbitrary HTTP tools exist.
   - Human-in-the-loop approval (`AgentApproval`) is mandatory before persisting `LearningPlan`.
   - Idempotency keys prevent duplicate executions or duplicate writes on retries.
5. **Prompt & Agent Governance**:
   - Prompts are stored in `packages/shared-config/src/index.ts` and persisted in `AIPromptVersion` with version identifiers (`v1.0.0`), owners, and change notes.
   - Rollback is performed by pinning `AI_PROMPT_VERSION` to a previously approved version and redeploying.
