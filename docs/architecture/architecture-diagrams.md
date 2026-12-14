# EduSphere Architecture & System Diagrams

## 1. High-Level System Architecture

```mermaid
flowchart TB
    Browser["Web Browser (5 Role Portals)"] --> Nginx["Nginx HTTPS Reverse Proxy"]
    Nginx --> Web["Next.js App Router (apps/web :3005)"]
    Nginx --> API["Express REST API (apps/api :4005)"]
    Web --> API
    API --> PG[("PostgreSQL 16 + pgvector (:5435)")]
    API --> Redis[("Redis 7 Cache & BullMQ (:6385)")]
    API --> MinIO[("MinIO S3 Storage (:9005)")]
    API --> FastAPI["FastAPI Analytics, Grading & AI Service (:8005)"]
    Worker["BullMQ Background Worker"] --> Redis
    Worker --> PG
    API --> LLM["Provider-Agnostic LLM Adapter (OpenAI-Compatible / Deterministic Mock)"]
```

## 2. Service Communication & Data Ownership

```mermaid
sequenceDiagram
    participant U as User Browser
    participant W as Next.js Web
    participant A as Express API (System of Record Owner)
    participant DB as PostgreSQL + pgvector
    participant Q as Redis / BullMQ Worker
    participant P as FastAPI Analytics & AI Service

    U->>W: User Action (Enroll / Submit / Ask AI)
    W->>A: Authenticated REST Request + x-correlation-id
    A->>DB: Validate RBAC, Resource Auth, ACID Transaction
    A->>Q: Enqueue Async Email / RAG Indexing Job (Idempotent)
    opt Analytics or Batch Grading
        A->>P: Pydantic-Validated Service Contract
        P-->>A: Deterministic Grading / Explainable Cohort Metrics
    end
    A-->>W: Standardized ApiResponse + x-correlation-id
    W-->>U: Updated UI State via TanStack Query
```

## 3. Database Entity-Relationship Diagram (Core Domain)

```mermaid
erDiagram
    Role ||--o{ User : assigns
    User ||--o{ RefreshToken : owns
    CourseCategory ||--o{ Course : categorizes
    Course ||--o{ CourseInstructor : taught_by
    Course ||--o{ CourseVersion : versions
    Course ||--o{ Topic : contains
    Topic ||--o{ Lesson : contains
    Lesson ||--o{ LessonPrerequisite : requires
    Lesson ||--o{ LessonResource : attaches
    User ||--o{ Enrollment : enrolls
    Course ||--o{ Enrollment : has
    User ||--o{ LessonProgress : tracks
    Course ||--o{ Assessment : evaluates
    Assessment ||--o{ Question : contains
    Question ||--o{ QuestionOption : has
    Assessment ||--o{ AssessmentAttempt : attempted
    Course ||--o{ Assignment : assigns
    Assignment ||--|| Rubric : graded_by
    Assignment ||--o{ AssignmentSubmission : receives
    AssignmentSubmission ||--o{ RubricScore : scored
    AssignmentSubmission ||--o| Grade : produces
    User ||--o{ Certificate : earns
    Course ||--o{ Document : indexed_as
    Document ||--o{ DocumentChunk : split_into
    DocumentChunk ||--|| Embedding : vectorized_as
    User ||--o{ AgentExecution : initiates
    AgentExecution ||--o{ AgentCheckpoint : checkpoints
    AgentExecution ||--o{ AgentApproval : requires_hitl
```

## 4. AI / RAG Retrieval Architecture

```mermaid
flowchart LR
    Query["Authenticated User Query"] --> Safety["Prompt Injection & Policy Guard"]
    Safety --> AuthScope["Resolve tenantId + role + active enrollments"]
    AuthScope --> VectorSearch["PostgreSQL pgvector Similarity Search (isRevoked=false)"]
    VectorSearch --> Sanitize["Sanitize Retrieved Chunks (Strip Indirect Directives)"]
    Sanitize --> Prompt["Versioned Prompt Template (v1.0.0)"]
    Prompt --> Provider["LLM Provider (OpenAI-Compatible or Deterministic Mock)"]
    Provider -- Outage / Timeout --> Fallback["Graceful Fallback (Verified Excerpts Only)"]
    Provider --> Response["Structured Response: Verified Facts + Generated Suggestions + Citations"]
    Response --> Usage["Persist AIUsageRecord (Tokens, Latency, Cost)"]
```

## 5. Bounded Personalized Learning Plan Agent Workflow

```mermaid
stateDiagram-v2
    [*] --> VALIDATE_REQUEST
    VALIDATE_REQUEST --> RETRIEVE_LEARNER_PROGRESS : Validated (Tool: get_learner_progress)
    RETRIEVE_LEARNER_PROGRESS --> RECOMMEND_RESOURCES : Authorized (Tool: recommend_learning_resources)
    RECOMMEND_RESOURCES --> PROPOSE_LEARNING_PLAN : Structured Output Validated
    PROPOSE_LEARNING_PLAN --> AWAITING_HUMAN_APPROVAL : Checkpoint Persisted
    AWAITING_HUMAN_APPROVAL --> PERSIST_APPROVED_PLAN : User Approves (Idempotent)
    AWAITING_HUMAN_APPROVAL --> REJECTED_BY_USER : User Rejects
    PERSIST_APPROVED_PLAN --> COMPLETED
    REJECTED_BY_USER --> [*]
    COMPLETED --> [*]
```
