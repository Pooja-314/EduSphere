import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Valid email is required').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[a-z]/, 'Password must include a lowercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Z]/)
    .regex(/[a-z]/)
    .regex(/[0-9]/),
});

export const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(200),
  slug: z.string().trim().min(3).max(160).regex(/^[a-z0-9-]+$/),
  shortDescription: z.string().trim().min(10).max(400),
  description: z.string().trim().min(20).max(5000),
  categoryId: z.string().uuid(),
  difficulty: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
  durationMinutes: z.number().int().min(10).max(100000).default(120),
  priceCents: z.number().int().min(0).max(10000000).default(0),
  passingScorePercent: z.number().min(0).max(100).default(70),
  thumbnailUrl: z.string().url().optional().nullable(),
});

export const updateCourseSchema = createCourseSchema.partial().extend({
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  changeSummary: z.string().max(500).optional(),
});

export const createTopicSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().max(2000).optional(),
  orderIndex: z.number().int().min(0),
});

export const createLessonSchema = z.object({
  title: z.string().trim().min(2).max(200),
  contentMarkdown: z.string().min(10),
  videoUrl: z.string().max(1000).optional().nullable(),
  videoProviderId: z.string().max(255).optional().nullable(),
  durationMinutes: z.number().int().min(1).max(600).default(15),
  orderIndex: z.number().int().min(0),
  isPreview: z.boolean().default(false),
  prerequisiteLessonIds: z.array(z.string().uuid()).optional(),
});

export const createAssessmentSchema = z.object({
  courseId: z.string().uuid(),
  topicId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3).max(200),
  description: z.string().max(2000).optional(),
  timeLimitMinutes: z.number().int().min(1).max(360).default(30),
  maxAttempts: z.number().int().min(1).max(20).default(3),
  passingScorePercent: z.number().min(0).max(100).default(70),
  dueAt: z.string().datetime().optional().nullable(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED']).default('PUBLISHED'),
  questions: z
    .array(
      z.object({
        prompt: z.string().min(3).max(2000),
        type: z.enum(['MCQ', 'MULTI_SELECT', 'TRUE_FALSE']),
        points: z.number().positive().max(100).default(10),
        explanation: z.string().max(1000).optional(),
        options: z
          .array(
            z.object({
              text: z.string().min(1).max(1000),
              isCorrect: z.boolean(),
            })
          )
          .min(2),
      })
    )
    .optional(),
});

export const submitAttemptSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      selectedOptionIds: z.array(z.string().uuid()),
    })
  ),
});

export const createSubmissionSchema = z.object({
  textContent: z.string().max(20000).optional(),
  fileKey: z.string().max(500).optional(),
  fileName: z.string().max(255).optional(),
  fileSizeBytes: z.number().int().min(0).max(52428800).optional(),
  submitFinal: z.boolean().default(true),
});

export const gradeSubmissionSchema = z.object({
  rubricScores: z
    .array(
      z.object({
        criterionId: z.string().uuid(),
        score: z.number().min(0),
        comment: z.string().max(1000).optional(),
      })
    )
    .optional(),
  manualScore: z.number().min(0).max(100).optional(),
  feedbackComment: z.string().min(2).max(5000),
  status: z.enum(['GRADED', 'RETURNED']).default('GRADED'),
  isReevaluation: z.boolean().default(false),
});

export const aiChatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  courseId: z.string().uuid().optional(),
  lessonId: z.string().uuid().optional(),
  taskType: z
    .enum([
      'EXPLAIN_CONCEPT',
      'SUMMARIZE_LESSON',
      'COURSE_QA',
      'PRACTICE_QUESTIONS',
      'RECOMMEND_RESOURCES',
      'EXPLAIN_FEEDBACK',
      'LEARNING_SUGGESTIONS',
      'DRAFT_COURSE_DESCRIPTION',
      'SUMMARIZE_PERFORMANCE',
    ])
    .default('COURSE_QA'),
  message: z.string().trim().min(2).max(2000),
});

export const startLearningPlanAgentSchema = z.object({
  courseId: z.string().uuid().optional(),
  goal: z.string().trim().min(5).max(500),
  weeklyHours: z.number().min(1).max(60).default(5),
  idempotencyKey: z.string().min(8).max(128),
});

export const agentApprovalSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  comment: z.string().max(1000).optional(),
});
