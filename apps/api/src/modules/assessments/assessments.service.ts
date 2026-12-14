import { prisma } from '../../config/prisma';
import { AppError, computeLetterGrade } from '../../utils/errors';
import { verifyCourseManagePermission } from '../../middleware/auth';
import type { UserRole } from '@edusphere/shared-types';

/**
 * Small server-side grace window (5 seconds) to absorb network transit latency
 * when a learner submits right as their attempt timer reaches zero.
 */
const SUBMISSION_EXPIRATION_GRACE_MS = 5_000;

export class AssessmentsService {
  async createAssessment(
    userId: string,
    role: UserRole,
    input: {
      courseId: string;
      topicId?: string | null;
      title: string;
      description?: string;
      timeLimitMinutes: number;
      maxAttempts: number;
      passingScorePercent: number;
      dueAt?: string | null;
      status: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
      questions?: Array<{
        prompt: string;
        type: 'MCQ' | 'MULTI_SELECT' | 'TRUE_FALSE';
        points: number;
        explanation?: string;
        options: Array<{ text: string; isCorrect: boolean }>;
      }>;
    }
  ) {
    const allowed = await verifyCourseManagePermission(userId, role, input.courseId);
    if (!allowed) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to author assessments for this course');
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.assessment.create({
        data: {
          courseId: input.courseId,
          topicId: input.topicId || null,
          title: input.title,
          description: input.description,
          timeLimitMinutes: input.timeLimitMinutes,
          maxAttempts: input.maxAttempts,
          passingScorePercent: input.passingScorePercent,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          status: input.status,
          questions: input.questions?.length
            ? {
                create: input.questions.map((q, qi) => ({
                  prompt: q.prompt,
                  type: q.type,
                  points: q.points,
                  orderIndex: qi,
                  explanation: q.explanation,
                  options: {
                    create: q.options.map((o, oi) => ({
                      text: o.text,
                      isCorrect: o.isCorrect,
                      orderIndex: oi,
                    })),
                  },
                })),
              }
            : undefined,
          versions: {
            create: {
              versionNumber: 1,
              snapshotJson: { title: input.title, maxAttempts: input.maxAttempts, questionCount: input.questions?.length || 0 },
              changeNote: 'Initial assessment created',
              createdById: userId,
            },
          },
        },
        include: { questions: { include: { options: true } } },
      });

      return created;
    });
  }

  async getAssessmentForUser(assessmentId: string, userId: string, role: UserRole) {
    const isStaff = ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR'].includes(role);
    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: {
        course: { select: { id: true, title: true } },
        questions: {
          orderBy: { orderIndex: 'asc' },
          select: {
            id: true,
            assessmentId: true,
            prompt: true,
            type: true,
            points: true,
            orderIndex: true,
            ...(isStaff ? { explanation: true } : {}),
            options: {
              orderBy: { orderIndex: 'asc' },
              select: {
                id: true,
                text: true,
                orderIndex: true,
                ...(isStaff ? { isCorrect: true } : {}),
              },
            },
          },
        },
      },
    });

    if (!assessment) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Assessment not found');

    if (!isStaff) {
      if (assessment.status !== 'PUBLISHED') {
        throw new AppError(403, 'ASSESSMENT_UNAVAILABLE', 'Assessment is not currently published');
      }
      const enrollment = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: assessment.courseId } },
      });
      if (!enrollment || enrollment.status === 'CANCELLED') {
        throw new AppError(403, 'NOT_ENROLLED', 'You must be enrolled in the course to access this assessment');
      }
    }

    const attempts = await prisma.assessmentAttempt.findMany({
      where: { assessmentId, userId },
      orderBy: { attemptNumber: 'desc' },
    });

    return {
      ...assessment,
      attempts,
      attemptsRemaining: Math.max(0, assessment.maxAttempts - attempts.length),
    };
  }

  async startAttempt(assessmentId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.findUnique({ where: { id: assessmentId } });
      if (!assessment) throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Assessment not found');
      if (assessment.status !== 'PUBLISHED') {
        throw new AppError(400, 'ASSESSMENT_CLOSED', 'Assessment is not open for attempts');
      }
      const now = new Date();
      if (assessment.dueAt && assessment.dueAt < now) {
        throw new AppError(400, 'ASSESSMENT_DEADLINE_PASSED', 'Assessment deadline has passed');
      }

      const enrollment = await tx.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: assessment.courseId } },
      });
      if (!enrollment || enrollment.status === 'CANCELLED') {
        throw new AppError(403, 'NOT_ENROLLED', 'Active course enrollment is required to take this assessment');
      }

      // Transition any previously timed-out IN_PROGRESS attempts to EXPIRED
      await tx.assessmentAttempt.updateMany({
        where: {
          assessmentId,
          userId,
          status: 'IN_PROGRESS',
          expiresAt: { lte: now },
        },
        data: { status: 'EXPIRED' },
      });

      const existingAttempts = await tx.assessmentAttempt.findMany({
        where: { assessmentId, userId },
        orderBy: { attemptNumber: 'desc' },
      });

      // Return an existing non-expired IN_PROGRESS attempt (prevents duplicate active attempts & enables recovery)
      const active = existingAttempts.find((a) => a.status === 'IN_PROGRESS' && a.expiresAt > now);
      if (active) {
        return active;
      }

      if (existingAttempts.length >= assessment.maxAttempts) {
        throw new AppError(403, 'ATTEMPT_LIMIT_REACHED', `Maximum attempts (${assessment.maxAttempts}) reached for this assessment`);
      }

      const nextAttemptNumber = (existingAttempts[0]?.attemptNumber || 0) + 1;
      const expiresAt = new Date(now.getTime() + assessment.timeLimitMinutes * 60 * 1000);

      return tx.assessmentAttempt.create({
        data: {
          assessmentId,
          userId,
          attemptNumber: nextAttemptNumber,
          status: 'IN_PROGRESS',
          expiresAt,
        },
      });
    });
  }

  async submitAttempt(
    attemptId: string,
    userId: string,
    answers: Array<{ questionId: string; selectedOptionIds: string[] }>
  ) {
    const outcome = await prisma.$transaction(async (tx) => {
      const attempt = await tx.assessmentAttempt.findUnique({
        where: { id: attemptId },
        include: {
          assessment: {
            include: {
              questions: {
                orderBy: { orderIndex: 'asc' },
                include: { options: { orderBy: { orderIndex: 'asc' } } },
              },
            },
          },
        },
      });

      if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Assessment attempt not found');
      if (attempt.userId !== userId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only submit your own assessment attempt');
      }
      if (attempt.status === 'EXPIRED') {
        throw new AppError(400, 'ATTEMPT_EXPIRED', 'This assessment attempt has expired and can no longer be submitted');
      }
      if (attempt.status !== 'IN_PROGRESS') {
        throw new AppError(409, 'ATTEMPT_ALREADY_SUBMITTED', 'This assessment attempt has already been submitted');
      }

      // Server-side expiration enforcement (with small network grace window)
      const now = new Date();
      if (now.getTime() > attempt.expiresAt.getTime() + SUBMISSION_EXPIRATION_GRACE_MS) {
        const expiredUpdate = await tx.assessmentAttempt.updateMany({
          where: { id: attemptId, userId, status: 'IN_PROGRESS' },
          data: { status: 'EXPIRED' },
        });
        // Commit the EXPIRED status transition by returning a sentinel rather than throwing inside the tx
        return { kind: 'EXPIRED' as const, transitioned: expiredUpdate.count > 0 };
      }

      // Validate submitted answer payload before claiming the attempt
      const questionMap = new Map(attempt.assessment.questions.map((q) => [q.id, q]));
      const seenQuestionIds = new Set<string>();
      const normalizedAnswers = new Map<string, string[]>();

      for (const ans of answers) {
        if (seenQuestionIds.has(ans.questionId)) {
          throw new AppError(400, 'DUPLICATE_QUESTION_ANSWER', `Duplicate answer entry for question ${ans.questionId}`);
        }
        seenQuestionIds.add(ans.questionId);

        const question = questionMap.get(ans.questionId);
        if (!question) {
          throw new AppError(400, 'INVALID_QUESTION_ID', `Question ${ans.questionId} does not belong to this assessment`);
        }

        const validOptionIds = new Set(question.options.map((o) => o.id));
        const uniqueSelected = Array.from(new Set(ans.selectedOptionIds));

        for (const optId of uniqueSelected) {
          if (!validOptionIds.has(optId)) {
            throw new AppError(
              400,
              'INVALID_OPTION_ID',
              `Option ${optId} does not belong to question ${question.id}`
            );
          }
        }

        if (question.type === 'MCQ' && uniqueSelected.length > 1) {
          throw new AppError(400, 'INVALID_ANSWER_SELECTION', 'Single-choice MCQ questions accept at most one option');
        }
        if (question.type === 'TRUE_FALSE' && uniqueSelected.length > 1) {
          throw new AppError(400, 'INVALID_ANSWER_SELECTION', 'True/False questions accept exactly one option when answered');
        }

        normalizedAnswers.set(question.id, uniqueSelected.sort());
      }

      // Atomic conditional claim: under PostgreSQL READ COMMITTED, updateMany acquires a row-level lock
      // on the AssessmentAttempt row. Only one concurrent request can match status = 'IN_PROGRESS'.
      const claim = await tx.assessmentAttempt.updateMany({
        where: { id: attemptId, userId, status: 'IN_PROGRESS' },
        data: { status: 'SUBMITTED' },
      });
      if (claim.count === 0) {
        throw new AppError(409, 'ATTEMPT_ALREADY_SUBMITTED', 'This assessment attempt has already been submitted');
      }

      let totalScore = 0;
      let maxScore = 0;

      const questionResults: Array<{
        questionId: string;
        prompt: string;
        isCorrect: boolean;
        pointsAwarded: number;
        maxPoints: number;
        explanation: string | null;
        selectedOptionIds: string[];
        selectedOptionTexts: string[];
      }> = [];

      for (const q of attempt.assessment.questions) {
        maxScore += q.points;
        const selected = normalizedAnswers.get(q.id) || [];
        const selectedSet = new Set(selected);
        const correctIds = q.options
          .filter((o) => o.isCorrect)
          .map((o) => o.id)
          .sort();

        const isCorrect =
          selected.length === correctIds.length && selected.every((id, idx) => id === correctIds[idx]);
        const pointsAwarded = isCorrect ? q.points : 0;
        totalScore += pointsAwarded;

        await tx.attemptAnswer.upsert({
          where: { attemptId_questionId: { attemptId, questionId: q.id } },
          update: { selectedOptionIds: selected, isCorrect, pointsAwarded },
          create: { attemptId, questionId: q.id, selectedOptionIds: selected, isCorrect, pointsAwarded },
        });

        questionResults.push({
          questionId: q.id,
          prompt: q.prompt,
          isCorrect,
          pointsAwarded,
          maxPoints: q.points,
          explanation: q.explanation,
          selectedOptionIds: selected,
          selectedOptionTexts: q.options.filter((o) => selectedSet.has(o.id)).map((o) => o.text),
        });
      }

      const scorePercent = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(1)) : 0;
      const passed = scorePercent >= attempt.assessment.passingScorePercent;

      const updatedAttempt = await tx.assessmentAttempt.update({
        where: { id: attemptId },
        data: {
          status: 'GRADED',
          score: totalScore,
          maxScore,
          scorePercent,
          passed,
          submittedAt: now,
        },
      });

      await tx.grade.create({
        data: {
          userId,
          courseId: attempt.assessment.courseId,
          sourceType: 'ASSESSMENT',
          sourceId: attempt.assessmentId,
          score: totalScore,
          maxScore,
          scorePercent,
          letterGrade: computeLetterGrade(scorePercent),
        },
      });

      await tx.learningActivity.create({
        data: {
          userId,
          courseId: attempt.assessment.courseId,
          activityType: 'ASSESSMENT_SUBMITTED',
          summary: `Completed "${attempt.assessment.title}" with ${scorePercent}% (${passed ? 'Passed' : 'Not Passed'})`,
        },
      });

      return { kind: 'GRADED' as const, attempt: updatedAttempt, results: questionResults };
    });

    if (outcome.kind === 'EXPIRED') {
      throw new AppError(400, 'ATTEMPT_EXPIRED', 'This assessment attempt has expired and can no longer be submitted');
    }

    return { attempt: outcome.attempt, results: outcome.results };
  }
}

export const assessmentsService = new AssessmentsService();
