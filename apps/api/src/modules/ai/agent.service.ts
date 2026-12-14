import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import { checkPromptSafety, validateToolCall } from './security';

interface AgentState {
  step: number;
  node: string;
  userId: string;
  courseId?: string;
  goal: string;
  weeklyHours: number;
  progressSummary?: Record<string, unknown>;
  recommendedResources?: Array<{ title: string; type: string; reason: string }>;
  proposedPlan?: {
    title: string;
    weeklyHours: number;
    weeks: Array<{ week: number; focus: string; tasks: string[]; estimatedHours: number }>;
  };
  approvalRequired: boolean;
}

// Controlled, authorization-enforcing Agent Tools
async function toolGetLearnerProgress(callerUserId: string, targetUserId: string, courseId?: string) {
  const check = validateToolCall('get_learner_progress');
  if (!check.allowed) throw new AppError(403, 'TOOL_NOT_ALLOWED', check.reason!);
  if (callerUserId !== targetUserId) {
    throw new AppError(403, 'TOOL_AUTH_DENIED', 'Tool get_learner_progress cannot read another learner record');
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { userId: targetUserId, ...(courseId ? { courseId } : {}), status: { not: 'CANCELLED' } },
    include: {
      course: { select: { id: true, title: true, difficulty: true } },
    },
  });

  const failedAttempts = await prisma.assessmentAttempt.count({
    where: { userId: targetUserId, passed: false },
  });

  return {
    enrolledCourses: enrollments.map((e) => ({
      courseId: e.courseId,
      courseTitle: e.course.title,
      progressPercent: e.progressPercent,
      status: e.status,
    })),
    failedAssessmentAttempts: failedAttempts,
  };
}

async function toolRecommendLearningResources(callerUserId: string, courseId?: string) {
  const check = validateToolCall('recommend_learning_resources');
  if (!check.allowed) throw new AppError(403, 'TOOL_NOT_ALLOWED', check.reason!);

  const enrollments = await prisma.enrollment.findMany({
    where: { userId: callerUserId, status: { not: 'CANCELLED' } },
    select: { courseId: true },
  });
  const allowedCourses = enrollments.map((e) => e.courseId);
  const filterCourses = courseId && allowedCourses.includes(courseId) ? [courseId] : allowedCourses;

  const incompleteLessons = await prisma.lesson.findMany({
    where: {
      topic: { courseId: { in: filterCourses } },
      progressRecords: { none: { userId: callerUserId, status: 'COMPLETED' } },
    },
    take: 4,
    orderBy: { orderIndex: 'asc' },
    include: { topic: { include: { course: { select: { title: true } } } } },
  });

  return incompleteLessons.map((l) => ({
    title: l.title,
    type: 'LESSON',
    reason: `Next uncompleted lesson in "${l.topic.course.title}" (${l.durationMinutes} min)`,
  }));
}

export class LearningPlanAgentService {
  async startPlanWorkflow(params: {
    userId: string;
    courseId?: string;
    goal: string;
    weeklyHours: number;
    idempotencyKey: string;
    correlationId: string;
  }) {
    if (!env.AI_ENABLED) {
      throw new AppError(503, 'AI_DISABLED', 'Agentic workflows are disabled via AI_ENABLED feature flag.');
    }

    const safety = checkPromptSafety(params.goal);
    if (!safety.safe) {
      throw new AppError(400, 'AI_SECURITY_BLOCKED', safety.reason!);
    }

    // Idempotency: return existing execution if already initiated with same key
    const existing = await prisma.agentExecution.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: { checkpoints: { orderBy: { stepNumber: 'asc' } }, approvals: true },
    });
    if (existing) {
      if (existing.userId !== params.userId) {
        throw new AppError(403, 'FORBIDDEN', 'Idempotency key belongs to another user');
      }
      return existing;
    }

    const maxSteps = env.AI_AGENT_MAX_STEPS;
    const execution = await prisma.agentExecution.create({
      data: {
        userId: params.userId,
        workflowName: 'PERSONALIZED_LEARNING_PLAN_AGENT',
        workflowVersion: 'v1.0.0',
        idempotencyKey: params.idempotencyKey,
        status: 'RUNNING',
        currentState: 'VALIDATE_REQUEST',
        stepCount: 0,
        maxSteps,
        inputJson: { courseId: params.courseId, goal: params.goal, weeklyHours: params.weeklyHours },
        correlationId: params.correlationId,
      },
    });

    const state: AgentState = {
      step: 0,
      node: 'VALIDATE_REQUEST',
      userId: params.userId,
      courseId: params.courseId,
      goal: params.goal,
      weeklyHours: params.weeklyHours,
      approvalRequired: true,
    };

    const checkpoint = async (nodeName: string) => {
      state.step += 1;
      if (state.step > maxSteps) {
        throw new AppError(500, 'AGENT_MAX_STEPS_EXCEEDED', 'Agent exceeded maximum bounded steps');
      }
      state.node = nodeName;
      await prisma.agentCheckpoint.create({
        data: {
          executionId: execution.id,
          stepNumber: state.step,
          nodeName,
          stateJson: JSON.parse(JSON.stringify(state)),
        },
      });
    };

    try {
      // State 1: Validate Request
      await checkpoint('VALIDATE_REQUEST');

      // State 2: Tool Call — get_learner_progress
      state.progressSummary = await toolGetLearnerProgress(params.userId, params.userId, params.courseId);
      await checkpoint('RETRIEVE_LEARNER_PROGRESS');

      // State 3: Tool Call — recommend_learning_resources
      state.recommendedResources = await toolRecommendLearningResources(params.userId, params.courseId);
      await checkpoint('RECOMMEND_RESOURCES');

      // State 4: Analyze Gaps & Generate Structured Proposal
      const resourceTasks = state.recommendedResources.length
        ? state.recommendedResources.map((r) => `Complete "${r.title}" — ${r.reason}`)
        : ['Enroll in a published EduSphere course aligned with your learning goal', 'Complete Module 1 and baseline quiz'];

      state.proposedPlan = {
        title: `Personalized Study Plan: ${params.goal.slice(0, 60)}`,
        weeklyHours: params.weeklyHours,
        weeks: [
          {
            week: 1,
            focus: 'Core Foundations & Gap Closure',
            tasks: resourceTasks.slice(0, 2),
            estimatedHours: Math.min(params.weeklyHours, 4),
          },
          {
            week: 2,
            focus: 'Applied Practice, Assessment & Assignment Submission',
            tasks: [
              ...(resourceTasks.slice(2, 4).length ? resourceTasks.slice(2, 4) : ['Review lesson resources & take practice quiz']),
              'Complete course assessment and submit rubric-backed assignment',
            ],
            estimatedHours: params.weeklyHours,
          },
        ],
      };
      await checkpoint('PROPOSE_LEARNING_PLAN');

      // State 5: Pause for Human-in-the-Loop Approval before persisting LearningPlan
      const approval = await prisma.agentApproval.create({
        data: {
          executionId: execution.id,
          userId: params.userId,
          proposalJson: state.proposedPlan,
          decision: 'PENDING',
        },
      });

      const updated = await prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'AWAITING_APPROVAL',
          currentState: 'AWAITING_HUMAN_APPROVAL',
          stepCount: state.step,
          outputJson: JSON.parse(
            JSON.stringify({
              progressSummary: state.progressSummary,
              recommendedResources: state.recommendedResources,
              proposedPlan: state.proposedPlan,
              approvalId: approval.id,
            })
          ) as Prisma.InputJsonValue,
        },
        include: { checkpoints: { orderBy: { stepNumber: 'asc' } }, approvals: true },
      });

      return updated;
    } catch (err) {
      await prisma.agentExecution.update({
        where: { id: execution.id },
        data: {
          status: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Unknown agent error',
          stepCount: state.step,
        },
      });
      throw err;
    }
  }

  async decideApproval(executionId: string, userId: string, decision: 'APPROVE' | 'REJECT', comment?: string) {
    return prisma.$transaction(async (tx) => {
      const execution = await tx.agentExecution.findUnique({
        where: { id: executionId },
        include: { approvals: true },
      });
      if (!execution) throw new AppError(404, 'EXECUTION_NOT_FOUND', 'Agent execution not found');
      if (execution.userId !== userId) {
        throw new AppError(403, 'FORBIDDEN', 'Only the owning learner can approve or reject this agent proposal');
      }
      if (execution.status !== 'AWAITING_APPROVAL') {
        throw new AppError(409, 'INVALID_STATE', `Execution is in state ${execution.status} and cannot be decided again`);
      }

      const approval = execution.approvals[0];
      if (!approval) throw new AppError(404, 'APPROVAL_NOT_FOUND', 'Approval record not found');

      // Atomic conditional claim under PostgreSQL READ COMMITTED prevents concurrent duplicate approvals
      const claim = await tx.agentExecution.updateMany({
        where: { id: executionId, userId, status: 'AWAITING_APPROVAL' },
        data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'INVALID_STATE', 'Execution has already been decided');
      }

      await tx.agentApproval.update({
        where: { id: approval.id },
        data: {
          decision: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          comment,
          decidedAt: new Date(),
        },
      });

      if (decision === 'REJECT') {
        const rejected = await tx.agentExecution.update({
          where: { id: executionId },
          data: { status: 'REJECTED', currentState: 'REJECTED_BY_USER' },
          include: { checkpoints: { orderBy: { stepNumber: 'asc' } }, approvals: true },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            action: 'AGENT_PLAN_REJECTED',
            resourceType: 'AGENT_EXECUTION',
            resourceId: executionId,
            detailsJson: { comment },
          },
        });
        return { execution: rejected, learningPlan: null };
      }

      const input = execution.inputJson as { courseId?: string; goal: string; weeklyHours: number };
      const proposal = approval.proposalJson as { title: string; weeklyHours: number; weeks: unknown[] };

      const planJson = JSON.parse(JSON.stringify(proposal)) as Prisma.InputJsonValue;
      const plan = await tx.learningPlan.upsert({
        where: { agentExecutionId: executionId },
        update: { planJson },
        create: {
          userId,
          courseId: input.courseId || null,
          agentExecutionId: executionId,
          title: proposal.title,
          goal: input.goal,
          weeklyHours: input.weeklyHours,
          planJson,
        },
      });

      await tx.agentCheckpoint.create({
        data: {
          executionId,
          stepNumber: execution.stepCount + 1,
          nodeName: 'PERSIST_APPROVED_PLAN',
          stateJson: { learningPlanId: plan.id, approvedBy: userId },
        },
      });

      const completed = await tx.agentExecution.update({
        where: { id: executionId },
        data: {
          status: 'COMPLETED',
          currentState: 'COMPLETED',
          stepCount: execution.stepCount + 1,
        },
        include: { checkpoints: { orderBy: { stepNumber: 'asc' } }, approvals: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'AGENT_PLAN_APPROVED',
          resourceType: 'LEARNING_PLAN',
          resourceId: plan.id,
          detailsJson: { executionId, comment },
        },
      });

      return { execution: completed, learningPlan: plan };
    });
  }

  async listExecutionsAndPlans(userId: string) {
    const [executions, plans] = await Promise.all([
      prisma.agentExecution.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { checkpoints: { orderBy: { stepNumber: 'asc' } }, approvals: true },
      }),
      prisma.learningPlan.findMany({
        where: { userId, isActive: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return { executions, plans };
  }
}

export const learningPlanAgentService = new LearningPlanAgentService();
