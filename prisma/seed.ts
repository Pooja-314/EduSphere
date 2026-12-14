import { PrismaClient, RoleName, CourseStatus, DifficultyLevel, EnrollmentStatus, LessonProgressStatus, AssessmentStatus, QuestionType, AttemptStatus, SubmissionStatus, PaymentStatus, AccessScope } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const prisma = new PrismaClient();

function deterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    const hash = crypto.createHash('sha256').update(token).digest();
    for (let i = 0; i < dims; i++) {
      const byte = hash[i % hash.length];
      vec[i] += (byte / 255) * 2 - 1;
    }
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

async function main() {
  console.log('Seeding EduSphere database...');

  // 1. Roles
  const roleDefs: Array<{ name: RoleName; description: string; permissions: string[] }> = [
    {
      name: RoleName.LEARNER,
      description: 'Enrolls in courses, completes lessons, takes assessments, submits assignments, earns certificates',
      permissions: ['courses:read', 'enrollments:create', 'lessons:progress', 'assessments:attempt', 'assignments:submit', 'certificates:read', 'ai:chat', 'agent:plan'],
    },
    {
      name: RoleName.INSTRUCTOR,
      description: 'Manages assigned courses, monitors learners, grades assignments, views cohort analytics',
      permissions: ['courses:read', 'courses:manage_assigned', 'assignments:grade', 'analytics:course', 'ai:chat', 'ai:draft_course'],
    },
    {
      name: RoleName.COURSE_AUTHOR,
      description: 'Authors and versions courses, topics, lessons, resources, and assessments',
      permissions: ['courses:create', 'courses:edit', 'topics:manage', 'lessons:manage', 'assessments:manage', 'ai:draft_course'],
    },
    {
      name: RoleName.ASSESSOR,
      description: 'Evaluates assigned learner submissions using rubrics and provides feedback',
      permissions: ['submissions:read_assigned', 'submissions:grade', 'rubrics:score', 'feedback:create'],
    },
    {
      name: RoleName.ADMINISTRATOR,
      description: 'Full platform governance, user/role management, moderation, audit logs, and system analytics',
      permissions: ['*'],
    },
  ];

  const roles: Record<string, string> = {};
  for (const r of roleDefs) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description, permissions: r.permissions },
      create: { name: r.name, description: r.description, permissions: r.permissions },
    });
    roles[r.name] = role.id;
  }

  // 2. Demo Users (Synthetic only)
  const passwordHashes = {
    admin: await bcrypt.hash('Admin123!', 10),
    instructor: await bcrypt.hash('Instructor123!', 10),
    author: await bcrypt.hash('Author123!', 10),
    assessor: await bcrypt.hash('Assessor123!', 10),
    learner: await bcrypt.hash('Learner123!', 10),
  };

  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
  const daysFromNow = (d: number) => new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@edusphere.edu' },
    update: {},
    create: {
      email: 'admin@edusphere.edu',
      passwordHash: passwordHashes.admin,
      firstName: 'Elena',
      lastName: 'Vance',
      bio: 'Platform Administrator overseeing academic operations and governance.',
      roleId: roles[RoleName.ADMINISTRATOR],
      learningStreak: 12,
      lastActiveAt: now,
    },
  });

  const instructor1 = await prisma.user.upsert({
    where: { email: 'instructor@edusphere.edu' },
    update: {},
    create: {
      email: 'instructor@edusphere.edu',
      passwordHash: passwordHashes.instructor,
      firstName: 'Dr. Marcus',
      lastName: 'Chen',
      bio: 'Principal Systems Architect & Lead Instructor for Distributed Systems and Applied AI.',
      roleId: roles[RoleName.INSTRUCTOR],
      learningStreak: 8,
      lastActiveAt: now,
    },
  });

  const instructor2 = await prisma.user.upsert({
    where: { email: 'instructor2@edusphere.edu' },
    update: {},
    create: {
      email: 'instructor2@edusphere.edu',
      passwordHash: passwordHashes.instructor,
      firstName: 'Prof. Amara',
      lastName: 'Okafor',
      bio: 'Senior Software Engineering Educator specializing in TypeScript and Data Engineering.',
      roleId: roles[RoleName.INSTRUCTOR],
      learningStreak: 5,
      lastActiveAt: daysAgo(1),
    },
  });

  const author = await prisma.user.upsert({
    where: { email: 'author@edusphere.edu' },
    update: {},
    create: {
      email: 'author@edusphere.edu',
      passwordHash: passwordHashes.author,
      firstName: 'Clara',
      lastName: 'Lindqvist',
      bio: 'Curriculum Designer & Course Author building structured competency pathways.',
      roleId: roles[RoleName.COURSE_AUTHOR],
      learningStreak: 6,
      lastActiveAt: now,
    },
  });

  const assessor = await prisma.user.upsert({
    where: { email: 'assessor@edusphere.edu' },
    update: {},
    create: {
      email: 'assessor@edusphere.edu',
      passwordHash: passwordHashes.assessor,
      firstName: 'David',
      lastName: 'Kowalski',
      bio: 'Lead Technical Assessor focused on rubric-aligned project evaluation.',
      roleId: roles[RoleName.ASSESSOR],
      learningStreak: 4,
      lastActiveAt: now,
    },
  });

  const learner1 = await prisma.user.upsert({
    where: { email: 'learner@edusphere.edu' },
    update: {},
    create: {
      email: 'learner@edusphere.edu',
      passwordHash: passwordHashes.learner,
      firstName: 'Maya',
      lastName: 'Patel',
      bio: 'Full-Stack Developer advancing into AI Systems Architecture.',
      roleId: roles[RoleName.LEARNER],
      learningStreak: 7,
      lastActiveAt: now,
    },
  });

  const learnerAtRisk = await prisma.user.upsert({
    where: { email: 'learner.atrisk@edusphere.edu' },
    update: {},
    create: {
      email: 'learner.atrisk@edusphere.edu',
      passwordHash: passwordHashes.learner,
      firstName: 'Jordan',
      lastName: 'Rivera',
      bio: 'Career switcher studying backend architecture.',
      roleId: roles[RoleName.LEARNER],
      learningStreak: 0,
      lastActiveAt: daysAgo(18),
    },
  });

  const learnerAdvanced = await prisma.user.upsert({
    where: { email: 'learner.advanced@edusphere.edu' },
    update: {},
    create: {
      email: 'learner.advanced@edusphere.edu',
      passwordHash: passwordHashes.learner,
      firstName: 'Liam',
      lastName: 'Nakamura',
      bio: 'Senior Engineer specializing in distributed data pipelines.',
      roleId: roles[RoleName.LEARNER],
      learningStreak: 19,
      lastActiveAt: now,
    },
  });

  // 3. Categories
  const catData = [
    { name: 'Applied AI & LLMs', slug: 'applied-ai-llms', description: 'Production RAG, embeddings, evaluation, and stateful agent workflows.' },
    { name: 'Distributed Systems', slug: 'distributed-systems', description: 'Scalable APIs, PostgreSQL transactions, queues, and observability.' },
    { name: 'Full-Stack Engineering', slug: 'full-stack-engineering', description: 'Modern TypeScript, Next.js App Router, REST APIs, and testing.' },
    { name: 'Data Engineering', slug: 'data-engineering', description: 'Analytics pipelines, Python FastAPI services, and data governance.' },
  ];

  const categories: Record<string, string> = {};
  for (const c of catData) {
    const cat = await prisma.courseCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description },
      create: c,
    });
    categories[c.slug] = cat.id;
  }

  // 4. Courses
  const courseAI = await prisma.course.upsert({
    where: { slug: 'enterprise-ai-rag-engineering' },
    update: {},
    create: {
      title: 'Enterprise AI & RAG Systems Engineering',
      slug: 'enterprise-ai-rag-engineering',
      shortDescription: 'Design production Retrieval-Augmented Generation, pgvector search, prompt governance, and bounded agent workflows.',
      description: 'Master end-to-end enterprise AI engineering. Build grounded retrieval pipelines with PostgreSQL pgvector, enforce tenant and role-based access control on embeddings, defend against prompt injection, and orchestrate stateful LangGraph workflows with human-in-the-loop approvals.',
      categoryId: categories['applied-ai-llms'],
      difficulty: DifficultyLevel.ADVANCED,
      status: CourseStatus.PUBLISHED,
      durationMinutes: 420,
      priceCents: 0,
      passingScorePercent: 70,
      ratingAverage: 4.9,
      ratingCount: 142,
      publishedAt: daysAgo(45),
    },
  });

  const courseDist = await prisma.course.upsert({
    where: { slug: 'distributed-backend-architecture' },
    update: {},
    create: {
      title: 'Distributed Backend Architecture with Node.js & PostgreSQL',
      slug: 'distributed-backend-architecture',
      shortDescription: 'Build resilient REST APIs, ACID transactions, Redis/BullMQ queues, and zero-downtime database migrations.',
      description: 'Learn how to architect mission-critical backend systems. Covers Express modular architecture, Prisma transactions, concurrency control, idempotency keys, JWT refresh rotation, and asynchronous background job processing with BullMQ.',
      categoryId: categories['distributed-systems'],
      difficulty: DifficultyLevel.INTERMEDIATE,
      status: CourseStatus.PUBLISHED,
      durationMinutes: 360,
      priceCents: 4900, // Paid course ($49.00 sandbox)
      passingScorePercent: 70,
      ratingAverage: 4.8,
      ratingCount: 98,
      publishedAt: daysAgo(60),
    },
  });

  const courseFullStack = await prisma.course.upsert({
    where: { slug: 'modern-fullstack-typescript' },
    update: {},
    create: {
      title: 'Modern Full-Stack TypeScript Foundations',
      slug: 'modern-fullstack-typescript',
      shortDescription: 'Ship accessible, type-safe applications with Next.js App Router, Tailwind CSS, TanStack Query, and Zod.',
      description: 'A practical course on end-to-end TypeScript web engineering. Build responsive interfaces, shared validation schemas, authenticated client data fetching, and automated Playwright end-to-end tests.',
      categoryId: categories['full-stack-engineering'],
      difficulty: DifficultyLevel.BEGINNER,
      status: CourseStatus.PUBLISHED,
      durationMinutes: 240,
      priceCents: 0,
      passingScorePercent: 70,
      ratingAverage: 4.7,
      ratingCount: 215,
      publishedAt: daysAgo(90),
    },
  });

  const courseDraft = await prisma.course.upsert({
    where: { slug: 'python-fastapi-analytics-mastery' },
    update: {},
    create: {
      title: 'Python FastAPI Analytics & Deterministic Grading Pipelines',
      slug: 'python-fastapi-analytics-mastery',
      shortDescription: 'Create high-throughput Python services with Pydantic contracts, CSV ingestion, and explainable risk analytics.',
      description: 'Build production Python microservices using FastAPI, Pydantic v2, HTTPX, and Pytest. Implement deterministic scoring engines, cohort analytics, and structured observability.',
      categoryId: categories['data-engineering'],
      difficulty: DifficultyLevel.INTERMEDIATE,
      status: CourseStatus.DRAFT,
      durationMinutes: 300,
      priceCents: 2900,
      passingScorePercent: 75,
      ratingAverage: 4.6,
      ratingCount: 18,
    },
  });

  // Course Instructors
  const instructorLinks = [
    { courseId: courseAI.id, userId: instructor1.id, isPrimary: true },
    { courseId: courseAI.id, userId: author.id, isPrimary: false },
    { courseId: courseDist.id, userId: instructor1.id, isPrimary: true },
    { courseId: courseFullStack.id, userId: instructor2.id, isPrimary: true },
    { courseId: courseFullStack.id, userId: author.id, isPrimary: false },
    { courseId: courseDraft.id, userId: author.id, isPrimary: true },
    { courseId: courseDraft.id, userId: instructor2.id, isPrimary: false },
  ];
  for (const link of instructorLinks) {
    await prisma.courseInstructor.upsert({
      where: { courseId_userId: { courseId: link.courseId, userId: link.userId } },
      update: {},
      create: link,
    });
  }

  // Course Versions
  for (const c of [courseAI, courseDist, courseFullStack, courseDraft]) {
    await prisma.courseVersion.upsert({
      where: { courseId_versionNumber: { courseId: c.id, versionNumber: 1 } },
      update: {},
      create: {
        courseId: c.id,
        versionNumber: 1,
        snapshotJson: { title: c.title, status: c.status, difficulty: c.difficulty },
        changeSummary: 'Initial baseline curriculum published',
        createdById: author.id,
      },
    });
  }

  // 5. Topics & Lessons for courseAI (with sequential prerequisites)
  const topicAI1 = await prisma.topic.upsert({
    where: { courseId_orderIndex: { courseId: courseAI.id, orderIndex: 0 } },
    update: {},
    create: {
      courseId: courseAI.id,
      title: 'Module 1: Grounded Retrieval & pgvector Architecture',
      description: 'Chunking strategies, vector indexing, and access-controlled retrieval in PostgreSQL.',
      orderIndex: 0,
    },
  });

  const topicAI2 = await prisma.topic.upsert({
    where: { courseId_orderIndex: { courseId: courseAI.id, orderIndex: 1 } },
    update: {},
    create: {
      courseId: courseAI.id,
      title: 'Module 2: Stateful Agents & AI Security Controls',
      description: 'Bounded LangGraph orchestration, tool allowlists, and prompt-injection defense.',
      orderIndex: 1,
    },
  });

  const lessonAI1 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicAI1.id, orderIndex: 0 } },
    update: {},
    create: {
      topicId: topicAI1.id,
      title: 'Introduction to Enterprise RAG & Groundedness',
      contentMarkdown: `# Introduction to Enterprise RAG & Groundedness\n\nRetrieval-Augmented Generation (RAG) grounds LLM outputs in authoritative system records rather than relying solely on parametric memory.\n\n## Key Architectural Principles\n1. **Authoritative Source of Truth**: PostgreSQL remains the system of record for course content, enrollments, and learner progress.\n2. **Access-Controlled Retrieval**: Every vector search MUST filter by tenant ID, user role, and course enrollment before chunks reach the prompt context.\n3. **Fact vs. Suggestion Separation**: Responses clearly distinguish verified records from generated study recommendations.\n\n## Why Grounding Matters\nUngrounded models can hallucinate policies, deadlines, or grades. By attaching chunk citations (\`documentId\`, \`chunkId\`, \`similarity\`), learners and instructors can audit every claim.`,
      videoUrl: 'mock://video/rag-foundations-101',
      videoProviderId: 'vid_rag_101',
      durationMinutes: 18,
      orderIndex: 0,
      isPreview: true,
    },
  });

  const lessonAI2 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicAI1.id, orderIndex: 1 } },
    update: {},
    create: {
      topicId: topicAI1.id,
      title: 'Document Chunking, Embeddings & pgvector Similarity',
      contentMarkdown: `# Document Chunking, Embeddings & pgvector Similarity\n\nEffective retrieval begins with deterministic document normalization and overlap-aware chunking.\n\n## Chunking Pipeline\n- Normalize whitespace and strip unsafe HTML/control sequences.\n- Split into semantic segments (250-500 tokens) with metadata preservation.\n- Generate normalized vector embeddings and store them in PostgreSQL using the \`pgvector\` extension.\n- Compute cosine similarity (\`1 - (vector <=> query_vector)\`) with metadata filters (\`is_revoked = false\`).`,
      videoUrl: 'mock://video/pgvector-indexing-102',
      videoProviderId: 'vid_pgvector_102',
      durationMinutes: 24,
      orderIndex: 1,
      isPreview: false,
    },
  });

  const lessonAI3 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicAI2.id, orderIndex: 0 } },
    update: {},
    create: {
      topicId: topicAI2.id,
      title: 'Bounded Agentic Workflows & Human-in-the-Loop Approval',
      contentMarkdown: `# Bounded Agentic Workflows & Human-in-the-Loop Approval\n\nUnlike open-ended chatbots, production agentic workflows use explicit state machines (such as LangGraph).\n\n## Safety Invariants\n- **Bounded Iterations**: Enforce a strict \`max_steps\` limit to prevent runaway loops.\n- **Least-Privilege Tools**: Expose only typed, allowlisted tools (e.g., \`get_learner_progress\`, \`recommend_learning_resources\`).\n- **Checkpointing**: Persist state after each node so executions can pause for approval and resume safely.\n- **Human Approval**: Any consequential write (such as persisting a learning plan) requires explicit user confirmation and idempotency keys.`,
      videoUrl: 'mock://video/langgraph-agents-201',
      videoProviderId: 'vid_agents_201',
      durationMinutes: 28,
      orderIndex: 0,
      isPreview: false,
    },
  });

  // Prerequisites: lessonAI2 requires lessonAI1; lessonAI3 requires lessonAI2
  await prisma.lessonPrerequisite.upsert({
    where: { lessonId_prerequisiteLessonId: { lessonId: lessonAI2.id, prerequisiteLessonId: lessonAI1.id } },
    update: {},
    create: { lessonId: lessonAI2.id, prerequisiteLessonId: lessonAI1.id },
  });
  await prisma.lessonPrerequisite.upsert({
    where: { lessonId_prerequisiteLessonId: { lessonId: lessonAI3.id, prerequisiteLessonId: lessonAI2.id } },
    update: {},
    create: { lessonId: lessonAI3.id, prerequisiteLessonId: lessonAI2.id },
  });

  // Lesson Resources
  const existingResources = await prisma.lessonResource.count({ where: { lessonId: lessonAI1.id } });
  if (existingResources === 0) {
    await prisma.lessonResource.createMany({
      data: [
        { lessonId: lessonAI1.id, title: 'Enterprise RAG Reference Architecture (PDF)', fileKey: 'resources/rag-architecture-guide.pdf', mimeType: 'application/pdf', fileSizeBytes: 245760 },
        { lessonId: lessonAI2.id, title: 'pgvector Indexing Cheatsheet (Markdown)', fileKey: 'resources/pgvector-cheatsheet.md', mimeType: 'text/markdown', fileSizeBytes: 14320 },
        { lessonId: lessonAI3.id, title: 'Agent Threat Model Checklist (PDF)', fileKey: 'resources/agent-threat-model.pdf', mimeType: 'application/pdf', fileSizeBytes: 189400 },
      ],
    });
  }

  // Topics & Lessons for courseFullStack (completed by learner1 for certificate!)
  const topicFS1 = await prisma.topic.upsert({
    where: { courseId_orderIndex: { courseId: courseFullStack.id, orderIndex: 0 } },
    update: {},
    create: {
      courseId: courseFullStack.id,
      title: 'Core TypeScript & Next.js App Router',
      description: 'Type-safe React server and client architecture.',
      orderIndex: 0,
    },
  });

  const lessonFS1 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicFS1.id, orderIndex: 0 } },
    update: {},
    create: {
      topicId: topicFS1.id,
      title: 'Type-Safe Contracts with Shared Zod Schemas',
      contentMarkdown: `# Type-Safe Contracts with Shared Zod Schemas\n\nSharing Zod validation schemas between Next.js forms and Express REST endpoints eliminates contract drift and guarantees server-side validation.`,
      videoUrl: 'mock://video/ts-zod-101',
      videoProviderId: 'vid_ts_101',
      durationMinutes: 20,
      orderIndex: 0,
      isPreview: true,
    },
  });

  const lessonFS2 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicFS1.id, orderIndex: 1 } },
    update: {},
    create: {
      topicId: topicFS1.id,
      title: 'Server-State Management with TanStack Query',
      contentMarkdown: `# Server-State Management with TanStack Query\n\nUse TanStack Query for caching, background refetching, optimistic mutations, and clean loading/error states across all LMS dashboards.`,
      videoUrl: 'mock://video/tanstack-query-102',
      videoProviderId: 'vid_tq_102',
      durationMinutes: 22,
      orderIndex: 1,
      isPreview: false,
    },
  });

  // Topics & Lessons for courseDist (paid course)
  const topicDist1 = await prisma.topic.upsert({
    where: { courseId_orderIndex: { courseId: courseDist.id, orderIndex: 0 } },
    update: {},
    create: {
      courseId: courseDist.id,
      title: 'Transactions, Concurrency & Idempotency',
      description: 'Preventing race conditions in high-concurrency APIs.',
      orderIndex: 0,
    },
  });

  const lessonDist1 = await prisma.lesson.upsert({
    where: { topicId_orderIndex: { topicId: topicDist1.id, orderIndex: 0 } },
    update: {},
    create: {
      topicId: topicDist1.id,
      title: 'ACID Transactions & Unique Constraints in PostgreSQL',
      contentMarkdown: `# ACID Transactions & Unique Constraints\n\nUse database-level unique constraints and serializable or row-locked transactions to prevent duplicate enrollments, duplicate assessment attempts, and double-charged payments.`,
      videoUrl: 'mock://video/acid-tx-101',
      videoProviderId: 'vid_acid_101',
      durationMinutes: 25,
      orderIndex: 0,
      isPreview: true,
    },
  });

  // 6. Assessments & Questions
  let assessmentAI = await prisma.assessment.findFirst({ where: { courseId: courseAI.id, title: 'RAG & Agentic Security Mastery Quiz' } });
  if (!assessmentAI) {
    assessmentAI = await prisma.assessment.create({
      data: {
        courseId: courseAI.id,
        topicId: topicAI1.id,
        title: 'RAG & Agentic Security Mastery Quiz',
        description: 'Evaluates your understanding of pgvector retrieval authorization, prompt injection defense, and bounded agent workflows.',
        status: AssessmentStatus.PUBLISHED,
        timeLimitMinutes: 20,
        maxAttempts: 3,
        passingScorePercent: 70,
        dueAt: daysFromNow(10),
        questions: {
          create: [
            {
              prompt: 'Which layer must enforce tenant and role-based access control during RAG retrieval?',
              type: QuestionType.MCQ,
              points: 10,
              orderIndex: 0,
              explanation: 'Authorization must be enforced server-side during retrieval before chunks are included in the prompt.',
              options: {
                create: [
                  { text: 'The backend retrieval query using verified user identity and enrollment scope', isCorrect: true, orderIndex: 0 },
                  { text: 'The browser localStorage role flag', isCorrect: false, orderIndex: 1 },
                  { text: 'The LLM system prompt alone without query filtering', isCorrect: false, orderIndex: 2 },
                  { text: 'CSS visibility rules on the frontend', isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              prompt: 'Select ALL required safeguards for a production agentic workflow performing consequential writes.',
              type: QuestionType.MULTI_SELECT,
              points: 15,
              orderIndex: 1,
              explanation: 'Bounded iterations, human-in-the-loop approval, and idempotency keys are all mandatory controls.',
              options: {
                create: [
                  { text: 'Explicit human approval before persisting consequential records', isCorrect: true, orderIndex: 0 },
                  { text: 'Idempotency keys to prevent duplicate writes on retry', isCorrect: true, orderIndex: 1 },
                  { text: 'Bounded step limits and tool allowlists', isCorrect: true, orderIndex: 2 },
                  { text: 'Unrestricted arbitrary SQL execution for flexibility', isCorrect: false, orderIndex: 3 },
                ],
              },
            },
            {
              prompt: 'True or False: The core LMS learning workflow should remain functional when the external LLM provider is unavailable.',
              type: QuestionType.TRUE_FALSE,
              points: 10,
              orderIndex: 2,
              explanation: 'AI must degrade gracefully without breaking core enrollment, lesson, or assessment workflows.',
              options: {
                create: [
                  { text: 'True', isCorrect: true, orderIndex: 0 },
                  { text: 'False', isCorrect: false, orderIndex: 1 },
                ],
              },
            },
          ],
        },
        versions: {
          create: {
            versionNumber: 1,
            snapshotJson: { title: 'RAG & Agentic Security Mastery Quiz', maxAttempts: 3 },
            changeNote: 'Initial published assessment version',
            createdById: author.id,
          },
        },
      },
    });
  }

  let assessmentFS = await prisma.assessment.findFirst({ where: { courseId: courseFullStack.id, title: 'Full-Stack TypeScript Final Assessment' } });
  if (!assessmentFS) {
    assessmentFS = await prisma.assessment.create({
      data: {
        courseId: courseFullStack.id,
        topicId: topicFS1.id,
        title: 'Full-Stack TypeScript Final Assessment',
        description: 'Final exam covering shared validation schemas and TanStack Query.',
        status: AssessmentStatus.PUBLISHED,
        timeLimitMinutes: 15,
        maxAttempts: 2,
        passingScorePercent: 70,
        dueAt: daysFromNow(30),
        questions: {
          create: [
            {
              prompt: 'Why should Zod schemas be enforced on the Express backend even when validated in React Hook Form?',
              type: QuestionType.MCQ,
              points: 10,
              orderIndex: 0,
              explanation: 'Client validation can be bypassed; server validation is the security boundary.',
              options: {
                create: [
                  { text: 'Clients are untrusted and API requests can bypass the browser UI', isCorrect: true, orderIndex: 0 },
                  { text: 'React Hook Form cannot validate strings', isCorrect: false, orderIndex: 1 },
                ],
              },
            },
          ],
        },
        versions: {
          create: {
            versionNumber: 1,
            snapshotJson: { title: 'Full-Stack TypeScript Final Assessment' },
            changeNote: 'Initial version',
            createdById: author.id,
          },
        },
      },
    });
  }

  // 7. Assignments & Rubrics
  let assignmentAI = await prisma.assignment.findFirst({ where: { courseId: courseAI.id } });
  if (!assignmentAI) {
    assignmentAI = await prisma.assignment.create({
      data: {
        courseId: courseAI.id,
        title: 'Design a Secure RAG Retrieval & Threat Model Specification',
        description: 'Author an architectural specification detailing how your RAG pipeline enforces tenant isolation, handles prompt injection, and logs observability metrics.',
        instructions: 'Submit a structured markdown design document (at least 150 words) or upload a PDF covering: (1) Metadata filtering & pgvector schema, (2) Prompt injection mitigation, and (3) Fallback behavior during LLM outages.',
        maxScore: 100,
        dueAt: daysFromNow(7),
        allowResubmission: true,
        rubric: {
          create: {
            title: 'RAG Architecture & Security Rubric',
            criteria: {
              create: [
                { title: 'Retrieval Authorization & Schema', description: 'Tenant/role filtering and revocation handling', maxPoints: 40, weight: 1.0, orderIndex: 0 },
                { title: 'AI Security & Prompt Injection Defense', description: 'Input sanitization, indirect injection defense, tool allowlists', maxPoints: 35, weight: 1.0, orderIndex: 1 },
                { title: 'Observability & Graceful Degradation', description: 'Latency/cost tracking and provider fallback plan', maxPoints: 25, weight: 1.0, orderIndex: 2 },
              ],
            },
          },
        },
      },
    });
  }

  // 8. Enrollments & Progress
  // Maya (learner1): enrolled in courseAI (33% progress) & courseFullStack (100% completed!)
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: learner1.id, courseId: courseAI.id } },
    update: {},
    create: {
      userId: learner1.id,
      courseId: courseAI.id,
      status: EnrollmentStatus.ACTIVE,
      progressPercent: 33.3,
      enrolledAt: daysAgo(12),
      lastAccessedAt: now,
    },
  });

  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId: learner1.id, lessonId: lessonAI1.id } },
    update: {},
    create: {
      userId: learner1.id,
      lessonId: lessonAI1.id,
      status: LessonProgressStatus.COMPLETED,
      playbackPositionSecs: 1080,
      timeSpentSecs: 1120,
      completedAt: daysAgo(5),
    },
  });

  await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId: learner1.id, lessonId: lessonAI2.id } },
    update: {},
    create: {
      userId: learner1.id,
      lessonId: lessonAI2.id,
      status: LessonProgressStatus.IN_PROGRESS,
      playbackPositionSecs: 420,
      timeSpentSecs: 480,
    },
  });

  // Maya completed courseFullStack -> eligible & issued Certificate
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: learner1.id, courseId: courseFullStack.id } },
    update: {},
    create: {
      userId: learner1.id,
      courseId: courseFullStack.id,
      status: EnrollmentStatus.COMPLETED,
      progressPercent: 100,
      enrolledAt: daysAgo(35),
      completedAt: daysAgo(10),
      lastAccessedAt: daysAgo(10),
    },
  });

  for (const l of [lessonFS1, lessonFS2]) {
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: learner1.id, lessonId: l.id } },
      update: {},
      create: {
        userId: learner1.id,
        lessonId: l.id,
        status: LessonProgressStatus.COMPLETED,
        playbackPositionSecs: 1200,
        timeSpentSecs: 1250,
        completedAt: daysAgo(12),
      },
    });
  }

  // Jordan (learnerAtRisk): enrolled 25 days ago, 0% progress, 2 failed attempts!
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: learnerAtRisk.id, courseId: courseAI.id } },
    update: {},
    create: {
      userId: learnerAtRisk.id,
      courseId: courseAI.id,
      status: EnrollmentStatus.ACTIVE,
      progressPercent: 0,
      enrolledAt: daysAgo(25),
      lastAccessedAt: daysAgo(18),
    },
  });

  // Liam (learnerAdvanced): enrolled in courseAI (67%) & courseDist (paid, 100%)
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: learnerAdvanced.id, courseId: courseAI.id } },
    update: {},
    create: {
      userId: learnerAdvanced.id,
      courseId: courseAI.id,
      status: EnrollmentStatus.ACTIVE,
      progressPercent: 66.7,
      enrolledAt: daysAgo(15),
      lastAccessedAt: daysAgo(1),
    },
  });

  for (const l of [lessonAI1, lessonAI2]) {
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: learnerAdvanced.id, lessonId: l.id } },
      update: {},
      create: {
        userId: learnerAdvanced.id,
        lessonId: l.id,
        status: LessonProgressStatus.COMPLETED,
        playbackPositionSecs: 1000,
        timeSpentSecs: 1050,
        completedAt: daysAgo(3),
      },
    });
  }

  // Sandbox Payment for Liam in courseDist
  const payment = await prisma.payment.upsert({
    where: { idempotencyKey: 'seed-pay-liam-dist-001' },
    update: {},
    create: {
      userId: learnerAdvanced.id,
      courseId: courseDist.id,
      amountCents: 4900,
      currency: 'USD',
      provider: 'sandbox',
      providerSessionId: 'sbx_sess_liam_dist_001',
      idempotencyKey: 'seed-pay-liam-dist-001',
      status: PaymentStatus.SUCCEEDED,
    },
  });

  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: learnerAdvanced.id, courseId: courseDist.id } },
    update: {},
    create: {
      userId: learnerAdvanced.id,
      courseId: courseDist.id,
      status: EnrollmentStatus.COMPLETED,
      progressPercent: 100,
      enrolledAt: daysAgo(20),
      completedAt: daysAgo(4),
      lastAccessedAt: daysAgo(4),
      paymentId: payment.id,
    },
  });

  // 9. Assessment Attempts & Grades
  await prisma.assessmentAttempt.upsert({
    where: { assessmentId_userId_attemptNumber: { assessmentId: assessmentFS.id, userId: learner1.id, attemptNumber: 1 } },
    update: {},
    create: {
      assessmentId: assessmentFS.id,
      userId: learner1.id,
      attemptNumber: 1,
      status: AttemptStatus.GRADED,
      score: 10,
      maxScore: 10,
      scorePercent: 100,
      passed: true,
      startedAt: daysAgo(11),
      expiresAt: daysAgo(11),
      submittedAt: daysAgo(11),
    },
  });

  // Failed attempts for Jordan (at-risk learner)
  for (const num of [1, 2]) {
    await prisma.assessmentAttempt.upsert({
      where: { assessmentId_userId_attemptNumber: { assessmentId: assessmentAI.id, userId: learnerAtRisk.id, attemptNumber: num } },
      update: {},
      create: {
        assessmentId: assessmentAI.id,
        userId: learnerAtRisk.id,
        attemptNumber: num,
        status: AttemptStatus.GRADED,
        score: 10,
        maxScore: 35,
        scorePercent: 28.6,
        passed: false,
        startedAt: daysAgo(20 - num),
        expiresAt: daysAgo(20 - num),
        submittedAt: daysAgo(20 - num),
      },
    });
  }

  // 10. Assignment Submissions (1 pending for assessor queue, 1 graded)
  await prisma.assignmentSubmission.upsert({
    where: { assignmentId_userId_submissionVersion: { assignmentId: assignmentAI.id, userId: learner1.id, submissionVersion: 1 } },
    update: {},
    create: {
      assignmentId: assignmentAI.id,
      userId: learner1.id,
      assignedAssessorId: assessor.id,
      submissionVersion: 1,
      status: SubmissionStatus.SUBMITTED,
      textContent: '## RAG Retrieval Authorization Architecture\n\n1. Every Document row tracks `tenantId`, `courseId`, `accessScope`, and `isRevoked`.\n2. Before vector similarity search in PostgreSQL pgvector, the backend verifies JWT claims and active enrollments.\n3. Indirect prompt injection is mitigated via input sanitization, strict JSON schema output validation, and tool allowlists.\n4. If the LLM provider times out, the API degrades gracefully with cached lesson summaries and logs latency + fallback flags.',
      fileName: 'maya-rag-spec.md',
      submittedAt: daysAgo(1),
    },
  });

  const gradedSub = await prisma.assignmentSubmission.upsert({
    where: { assignmentId_userId_submissionVersion: { assignmentId: assignmentAI.id, userId: learnerAdvanced.id, submissionVersion: 1 } },
    update: {},
    create: {
      assignmentId: assignmentAI.id,
      userId: learnerAdvanced.id,
      assignedAssessorId: assessor.id,
      submissionVersion: 1,
      status: SubmissionStatus.GRADED,
      textContent: '## Production RAG Threat Model & pgvector Design\n\nComprehensive specification covering tenant-scoped cosine distance queries, prompt versioning, and circuit-breaker fallback.',
      fileName: 'liam-rag-threat-model.pdf',
      submittedAt: daysAgo(4),
      gradedAt: daysAgo(2),
    },
  });

  const existingGrade = await prisma.grade.findUnique({ where: { submissionId: gradedSub.id } });
  if (!existingGrade) {
    await prisma.grade.create({
      data: {
        userId: learnerAdvanced.id,
        gradedById: assessor.id,
        submissionId: gradedSub.id,
        courseId: courseAI.id,
        sourceType: 'ASSIGNMENT',
        sourceId: assignmentAI.id,
        score: 92,
        maxScore: 100,
        scorePercent: 92,
        letterGrade: 'A',
      },
    });
    await prisma.feedback.create({
      data: {
        submissionId: gradedSub.id,
        authorId: assessor.id,
        recipientId: learnerAdvanced.id,
        comment: 'Excellent breakdown of tenant-scoped pgvector filtering and graceful fallback behavior. Consider adding token-budget alert thresholds.',
      },
    });
  }

  // 11. Certificate for Maya (Full-Stack TypeScript)
  await prisma.certificate.upsert({
    where: { userId_courseId: { userId: learner1.id, courseId: courseFullStack.id } },
    update: {},
    create: {
      verificationCode: 'EDUSPHERE-CERT-2026-FS001',
      userId: learner1.id,
      courseId: courseFullStack.id,
      finalScore: 96.5,
      issuedAt: daysAgo(10),
      metadataJson: {
        learnerName: `${learner1.firstName} ${learner1.lastName}`,
        courseTitle: courseFullStack.title,
        instructorName: `${instructor2.firstName} ${instructor2.lastName}`,
      },
    },
  });

  // 12. Notifications & Learning Activities
  const notifCount = await prisma.notification.count({ where: { userId: learner1.id } });
  if (notifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: learner1.id,
          type: 'CERTIFICATE_ISSUED',
          title: 'Certificate Earned!',
          message: 'Congratulations! Your certificate for Modern Full-Stack TypeScript Foundations is ready to download and verify.',
          linkUrl: '/dashboard/certificates',
        },
        {
          userId: learner1.id,
          type: 'ASSIGNMENT_REMINDER',
          title: 'Submission Received',
          message: 'Your submission for "Design a Secure RAG Retrieval & Threat Model Specification" is queued for assessor review.',
          linkUrl: `/courses/${courseAI.id}`,
        },
        {
          userId: assessor.id,
          type: 'GRADING_ASSIGNED',
          title: 'New Submission Awaiting Review',
          message: 'Maya Patel submitted an assignment in Enterprise AI & RAG Systems Engineering.',
          linkUrl: '/dashboard/assessor',
        },
      ],
    });
  }

  const activityCount = await prisma.learningActivity.count({ where: { userId: learner1.id } });
  if (activityCount === 0) {
    await prisma.learningActivity.createMany({
      data: [
        { userId: learner1.id, courseId: courseAI.id, activityType: 'LESSON_COMPLETED', summary: 'Completed "Introduction to Enterprise RAG & Groundedness"', createdAt: daysAgo(5) },
        { userId: learner1.id, courseId: courseAI.id, activityType: 'ASSIGNMENT_SUBMITTED', summary: 'Submitted "Design a Secure RAG Retrieval & Threat Model Specification"', createdAt: daysAgo(1) },
        { userId: learner1.id, courseId: courseFullStack.id, activityType: 'CERTIFICATE_EARNED', summary: 'Earned verified certificate for Modern Full-Stack TypeScript Foundations', createdAt: daysAgo(10) },
      ],
    });
  }

  // 13. AI Prompt Versions
  const prompts = [
    {
      name: 'COURSE_QA',
      version: 'v1.0.0',
      owner: 'edusphere-ai-platform-team',
      template: 'Answer the learner question grounded strictly in authorized EduSphere course chunks. Separate Verified Course Records from Generated Suggestions.',
      changeNote: 'Initial production-ready grounded Q&A template',
    },
    {
      name: 'LEARNING_PLAN_AGENT',
      version: 'v1.0.0',
      owner: 'edusphere-ai-platform-team',
      template: 'Analyze authorized learner progress and course prerequisites to propose a weekly study plan requiring explicit human approval.',
      changeNote: 'Initial bounded LangGraph planning prompt',
    },
  ];
  for (const p of prompts) {
    await prisma.aIPromptVersion.upsert({
      where: { name_version: { name: p.name, version: p.version } },
      update: {},
      create: p,
    });
  }

  // 14. Seed Grounded RAG Documents + Chunks + pgvector Embeddings
  const lessonsToIndex = [
    { lesson: lessonAI1, courseId: courseAI.id },
    { lesson: lessonAI2, courseId: courseAI.id },
    { lesson: lessonAI3, courseId: courseAI.id },
    { lesson: lessonFS1, courseId: courseFullStack.id },
    { lesson: lessonFS2, courseId: courseFullStack.id },
    { lesson: lessonDist1, courseId: courseDist.id },
  ];

  for (const item of lessonsToIndex) {
    const contentHash = sha256(item.lesson.contentMarkdown);
    const doc = await prisma.document.upsert({
      where: { sourceType_sourceId: { sourceType: 'LESSON', sourceId: item.lesson.id } },
      update: { title: item.lesson.title, contentHash },
      create: {
        courseId: item.courseId,
        sourceType: 'LESSON',
        sourceId: item.lesson.id,
        title: item.lesson.title,
        accessScope: AccessScope.COURSE_ENROLLED,
        allowedRoles: ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'],
        contentHash,
      },
    });

    const chunk = await prisma.documentChunk.upsert({
      where: { documentId_chunkIndex: { documentId: doc.id, chunkIndex: 0 } },
      update: { content: item.lesson.contentMarkdown },
      create: {
        documentId: doc.id,
        chunkIndex: 0,
        content: item.lesson.contentMarkdown,
        tokenCount: Math.ceil(item.lesson.contentMarkdown.length / 4),
        metadataJson: { lessonId: item.lesson.id, courseId: item.courseId, title: item.lesson.title },
      },
    });

    const vec = deterministicEmbedding(`${item.lesson.title} ${item.lesson.contentMarkdown}`, 64);
    const emb = await prisma.embedding.upsert({
      where: { chunkId: chunk.id },
      update: { vectorJson: vec },
      create: {
        chunkId: chunk.id,
        embeddingModel: 'edusphere-deterministic-v1',
        embeddingVersion: 'v1',
        dimensions: 64,
        vectorJson: vec,
      },
    });

    // Update pgvector column via raw SQL if vector extension is installed
    try {
      const vecLiteral = `[${vec.join(',')}]`;
      await prisma.$executeRawUnsafe(
        `UPDATE "Embedding" SET vector = $1::vector WHERE id = $2`,
        vecLiteral,
        emb.id
      );
    } catch {
      // Fallback gracefully if pgvector column not yet populated
    }
  }

  // 15. Initial Audit Log
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: 'SYSTEM_SEED_COMPLETED',
      resourceType: 'SYSTEM',
      detailsJson: { courses: 4, users: 8, documentsIndexed: lessonsToIndex.length },
    },
  });

  console.log('EduSphere seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
