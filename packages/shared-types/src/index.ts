export type UserRole =
  | 'LEARNER'
  | 'INSTRUCTOR'
  | 'COURSE_AUTHOR'
  | 'ASSESSOR'
  | 'ADMINISTRATOR';

export type CourseStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type DifficultyLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';
export type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type LessonStatus = 'LOCKED' | 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED';
export type AssessmentStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';
export type QuestionType = 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE';
export type SubmissionStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'GRADED' | 'RETURNED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
export type AgentExecutionStatus = 'PENDING' | 'RUNNING' | 'AWAITING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'FAILED' | 'ESCALATED';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: {
    requestId?: string;
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  avatarUrl?: string | null;
  tenantId: string;
  isActive: boolean;
}

export interface AICitation {
  documentId: string;
  chunkId: string;
  title: string;
  courseId?: string | null;
  excerpt: string;
  similarity: number;
  sourceType: string;
}

export interface AIAssistantResponse {
  conversationId: string;
  messageId: string;
  answer: string;
  groundedFacts: string[];
  generatedSuggestions: string[];
  citations: AICitation[];
  promptVersion: string;
  model: string;
  provider: string;
  fallbackUsed: boolean;
  latencyMs: number;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
}
