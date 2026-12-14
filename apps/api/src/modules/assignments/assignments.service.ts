import { prisma } from '../../config/prisma';
import { AppError, computeLetterGrade } from '../../utils/errors';
import type { UserRole } from '@edusphere/shared-types';

export class AssignmentsService {
  async getAssignment(assignmentId: string, userId: string, role: UserRole) {
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        course: { select: { id: true, title: true } },
        rubric: { include: { criteria: { orderBy: { orderIndex: 'asc' } } } },
      },
    });
    if (!assignment) throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');

    const isStaff = ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR'].includes(role);
    const submissions = await prisma.assignmentSubmission.findMany({
      where: isStaff ? { assignmentId } : { assignmentId, userId },
      orderBy: { submissionVersion: 'desc' },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        rubricScores: { include: { criterion: true } },
        grade: true,
        feedbacks: { include: { author: { select: { firstName: true, lastName: true, role: { select: { name: true } } } } } },
      },
    });

    return { ...assignment, submissions };
  }

  async submitAssignment(
    assignmentId: string,
    userId: string,
    input: {
      textContent?: string;
      fileKey?: string;
      fileName?: string;
      fileSizeBytes?: number;
      submitFinal: boolean;
    }
  ) {
    const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
    if (!assignment) throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Assignment not found');

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: assignment.courseId } },
    });
    if (!enrollment || enrollment.status === 'CANCELLED') {
      throw new AppError(403, 'NOT_ENROLLED', 'You must be enrolled in this course to submit assignments');
    }

    if (!input.textContent && !input.fileKey) {
      throw new AppError(400, 'EMPTY_SUBMISSION', 'Please provide text content or upload a file');
    }

    const existing = await prisma.assignmentSubmission.findMany({
      where: { assignmentId, userId },
      orderBy: { submissionVersion: 'desc' },
    });

    const latest = existing[0];
    if (latest && latest.status === 'SUBMITTED' && !assignment.allowResubmission) {
      throw new AppError(409, 'DUPLICATE_SUBMISSION', 'Resubmission is not permitted for this assignment');
    }
    if (latest && latest.status === 'GRADED' && !assignment.allowResubmission) {
      throw new AppError(409, 'ALREADY_GRADED', 'This assignment has already been graded and cannot be resubmitted');
    }

    // Assign default assessor
    const assessor = await prisma.user.findFirst({
      where: { role: { name: 'ASSESSOR' }, isActive: true },
      select: { id: true },
    });

    const nextVersion = (latest?.submissionVersion || 0) + 1;
    const isLate = new Date() > assignment.dueAt;

    const submission = await prisma.$transaction(async (tx) => {
      const created = await tx.assignmentSubmission.create({
        data: {
          assignmentId,
          userId,
          assignedAssessorId: assessor?.id || null,
          submissionVersion: nextVersion,
          status: input.submitFinal ? 'SUBMITTED' : 'DRAFT',
          textContent: input.textContent,
          fileKey: input.fileKey,
          fileName: input.fileName,
          fileSizeBytes: input.fileSizeBytes,
          isLate,
          submittedAt: input.submitFinal ? new Date() : null,
        },
      });

      if (input.submitFinal) {
        await tx.learningActivity.create({
          data: {
            userId,
            courseId: assignment.courseId,
            activityType: 'ASSIGNMENT_SUBMITTED',
            summary: `Submitted "${assignment.title}" (v${nextVersion})`,
          },
        });
      }

      return created;
    });

    return submission;
  }

  async getGradingQueue(userId: string, role: UserRole) {
    if (!['ASSESSOR', 'INSTRUCTOR', 'ADMINISTRATOR'].includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to access the grading queue');
    }

    const where =
      role === 'ADMINISTRATOR'
        ? { status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'GRADED', 'RETURNED'] as ('SUBMITTED' | 'UNDER_REVIEW' | 'GRADED' | 'RETURNED')[] } }
        : role === 'ASSESSOR'
          ? { assignedAssessorId: userId }
          : {
              assignment: {
                course: { instructors: { some: { userId } } },
              },
            };

    return prisma.assignmentSubmission.findMany({
      where,
      orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        assignment: {
          include: {
            course: { select: { id: true, title: true } },
            rubric: { include: { criteria: { orderBy: { orderIndex: 'asc' } } } },
          },
        },
        rubricScores: true,
        grade: true,
        feedbacks: true,
      },
    });
  }

  async gradeSubmission(
    submissionId: string,
    graderId: string,
    role: UserRole,
    input: {
      rubricScores?: Array<{ criterionId: string; score: number; comment?: string }>;
      manualScore?: number;
      feedbackComment: string;
      status: 'GRADED' | 'RETURNED';
      isReevaluation: boolean;
    }
  ) {
    if (!['ASSESSOR', 'INSTRUCTOR', 'ADMINISTRATOR'].includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Only assessors, instructors, or administrators may grade submissions');
    }

    return prisma.$transaction(async (tx) => {
      const submission = await tx.assignmentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          assignment: {
            include: {
              course: { include: { instructors: true } },
              rubric: { include: { criteria: true } },
            },
          },
        },
      });
      if (!submission) throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');

      // Resource-level authorization
      if (role === 'ASSESSOR' && submission.assignedAssessorId && submission.assignedAssessorId !== graderId) {
        throw new AppError(403, 'FORBIDDEN', 'Assessors can only grade submissions assigned to them');
      }
      if (role === 'INSTRUCTOR') {
        const teaches = submission.assignment.course.instructors.some((i) => i.userId === graderId);
        if (!teaches) {
          throw new AppError(403, 'FORBIDDEN', 'Instructors can only grade submissions in their own courses');
        }
      }

      let finalScore = input.manualScore ?? 0;
      const maxScore = submission.assignment.maxScore;

      if (input.rubricScores && input.rubricScores.length > 0 && submission.assignment.rubric) {
        const criteriaMap = new Map(submission.assignment.rubric.criteria.map((c) => [c.id, c]));
        let totalRubric = 0;
        for (const rs of input.rubricScores) {
          const crit = criteriaMap.get(rs.criterionId);
          if (!crit) throw new AppError(400, 'INVALID_CRITERION', `Invalid rubric criterion: ${rs.criterionId}`);
          if (rs.score > crit.maxPoints) {
            throw new AppError(400, 'SCORE_EXCEEDS_MAX', `Score ${rs.score} exceeds max ${crit.maxPoints} for "${crit.title}"`);
          }
          totalRubric += rs.score;
          await tx.rubricScore.upsert({
            where: { submissionId_criterionId: { submissionId, criterionId: rs.criterionId } },
            update: { score: rs.score, comment: rs.comment },
            create: { submissionId, criterionId: rs.criterionId, score: rs.score, comment: rs.comment },
          });
        }
        finalScore = totalRubric;
      }

      if (finalScore > maxScore) {
        throw new AppError(400, 'SCORE_EXCEEDS_MAX', `Score cannot exceed assignment maximum of ${maxScore}`);
      }

      const scorePercent = maxScore > 0 ? Number(((finalScore / maxScore) * 100).toFixed(1)) : 0;

      const updatedSub = await tx.assignmentSubmission.update({
        where: { id: submissionId },
        data: { status: input.status, gradedAt: new Date() },
      });

      const grade = await tx.grade.upsert({
        where: { submissionId },
        update: {
          gradedById: graderId,
          score: finalScore,
          maxScore,
          scorePercent,
          letterGrade: computeLetterGrade(scorePercent),
          isReevaluated: input.isReevaluation,
          gradedAt: new Date(),
        },
        create: {
          userId: submission.userId,
          gradedById: graderId,
          submissionId,
          courseId: submission.assignment.courseId,
          sourceType: 'ASSIGNMENT',
          sourceId: submission.assignmentId,
          score: finalScore,
          maxScore,
          scorePercent,
          letterGrade: computeLetterGrade(scorePercent),
          isReevaluated: input.isReevaluation,
        },
      });

      const feedback = await tx.feedback.create({
        data: {
          submissionId,
          authorId: graderId,
          recipientId: submission.userId,
          comment: input.feedbackComment,
        },
      });

      await tx.notification.create({
        data: {
          userId: submission.userId,
          type: 'ASSIGNMENT_GRADED',
          title: input.isReevaluation ? 'Assignment Re-evaluated' : 'Assignment Graded',
          message: `Your submission for "${submission.assignment.title}" received ${scorePercent}% (${grade.letterGrade}).`,
          linkUrl: `/courses/${submission.assignment.courseId}`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: graderId,
          action: input.isReevaluation ? 'SUBMISSION_REEVALUATED' : 'SUBMISSION_GRADED',
          resourceType: 'ASSIGNMENT_SUBMISSION',
          resourceId: submissionId,
          detailsJson: { score: finalScore, scorePercent, status: input.status },
        },
      });

      return { submission: updatedSub, grade, feedback };
    });
  }
}

export const assignmentsService = new AssignmentsService();
