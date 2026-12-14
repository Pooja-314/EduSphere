import { prisma } from '../../config/prisma';
import { AppError, computeLetterGrade } from '../../utils/errors';
import { verifyCourseManagePermission } from '../../middleware/auth';
import type { UserRole } from '@edusphere/shared-types';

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
          include: {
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
      if (assessment.dueAt && assessment.dueAt < new Date()) {
        throw new AppError(400, 'ASSESSMENT_DEADLINE_PASSED', 'Assessment deadline has passed');
      }

      const enrollment = await tx.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: assessment.courseId } },
      });
      if (!enrollment || enrollment.status === 'CANCELLED') {
        throw new AppError(403, 'NOT_ENROLLED', 'Active course enrollment is required to take this assessment');
      }

      const existingAttempts = await tx.assessmentAttempt.findMany({
        where: { assessmentId, userId },
        orderBy: { attemptNumber: 'desc' },
      });

      // Prevent duplicate concurrent active attempts
      const active = existingAttempts.find((a) => a.status === 'IN_PROGRESS' && a.expiresAt > new Date());
      if (active) {
        return active;
      }

      if (existingAttempts.length >= assessment.maxAttempts) {
        throw new AppError(403, 'ATTEMPT_LIMIT_REACHED', `Maximum attempts (${assessment.maxAttempts}) reached for this assessment`);
      }

      const nextAttemptNumber = (existingAttempts[0]?.attemptNumber || 0) + 1;
      const expiresAt = new Date(Date.now() + assessment.timeLimitMinutes * 60 * 1000);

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
    return prisma.$transaction(async (tx) => {
      const attempt = await tx.assessmentAttempt.findUnique({
        where: { id: attemptId },
        include: {
          assessment: {
            include: {
              questions: { include: { options: true } },
            },
          },
        },
      });

      if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Assessment attempt not found');
      if (attempt.userId !== userId) {
        throw new AppError(403, 'FORBIDDEN', 'You can only submit your own assessment attempt');
      }
      if (attempt.status !== 'IN_PROGRESS') {
        throw new AppError(409, 'ATTEMPT_ALREADY_SUBMITTED', 'This assessment attempt has already been submitted');
      }

      const answerMap = new Map(answers.map((a) => [a.questionId, a.selectedOptionIds]));
      let totalScore = 0;
      let maxScore = 0;

      const questionResults: Array<{
        questionId: string;
        prompt: string;
        isCorrect: boolean;
        pointsAwarded: number;
        maxPoints: number;
        explanation: string | null;
      }> = [];

      for (const q of attempt.assessment.questions) {
        maxScore += q.points;
        const selected = Array.from(new Set(answerMap.get(q.id) || [])).sort();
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
          submittedAt: new Date(),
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

      return { attempt: updatedAttempt, results: questionResults };
    });
  }
}

export const assessmentsService = new AssessmentsService();
