import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { videoService } from '../../services/integrations/video.service';
import { enqueueEmailJob } from '../../jobs/queues';
import type { UserRole } from '@edusphere/shared-types';

export class EnrollmentsService {
  async enrollFreeCourse(userId: string, courseId: string) {
    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course || course.status !== 'PUBLISHED') {
      throw new AppError(404, 'COURSE_NOT_FOUND', 'Published course not found');
    }
    if (course.priceCents > 0) {
      throw new AppError(402, 'PAYMENT_REQUIRED', 'This course requires sandbox payment checkout before enrollment');
    }

    const existing = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existing && existing.status !== 'CANCELLED') {
      throw new AppError(409, 'ALREADY_ENROLLED', 'You are already enrolled in this course');
    }

    const enrollment = await prisma.$transaction(async (tx) => {
      const record = existing
        ? await tx.enrollment.update({
            where: { id: existing.id },
            data: { status: 'ACTIVE', lastAccessedAt: new Date() },
          })
        : await tx.enrollment.create({
            data: { userId, courseId, status: 'ACTIVE' },
          });

      await tx.learningActivity.create({
        data: {
          userId,
          courseId,
          activityType: 'COURSE_ENROLLED',
          summary: `Enrolled in "${course.title}"`,
        },
      });

      await tx.notification.create({
        data: {
          userId,
          type: 'COURSE_ENROLLED',
          title: 'Enrollment Confirmed',
          message: `You are now enrolled in ${course.title}. Start learning anytime!`,
          linkUrl: `/courses/${course.id}`,
        },
      });

      return record;
    });

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, firstName: true } });
    if (user) {
      await enqueueEmailJob({
        to: user.email,
        subject: `Enrolled in ${course.title}`,
        template: 'course_enrolled',
        variables: { firstName: user.firstName, courseTitle: course.title },
        idempotencyKey: `enroll-${userId}-${courseId}`,
      }).catch(() => {});
    }

    return enrollment;
  }

  async getMyEnrollments(userId: string) {
    return prisma.enrollment.findMany({
      where: { userId, status: { not: 'CANCELLED' } },
      orderBy: { lastAccessedAt: 'desc' },
      include: {
        course: {
          include: {
            category: true,
            instructors: { include: { user: { select: { firstName: true, lastName: true } } } },
            _count: { select: { topics: true, assessments: true, assignments: true } },
          },
        },
      },
    });
  }

  async getCoursePlayerState(userId: string, role: UserRole, courseId: string) {
    const isStaff = ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR'].includes(role);
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });

    if (!enrollment && !isStaff) {
      throw new AppError(403, 'NOT_ENROLLED', 'You must enroll in this course before accessing its lessons');
    }

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        topics: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
              include: {
                prerequisites: true,
                resources: true,
              },
            },
          },
        },
        assessments: {
          where: { status: 'PUBLISHED' },
          select: { id: true, title: true, timeLimitMinutes: true, maxAttempts: true, passingScorePercent: true, dueAt: true },
        },
        assignments: {
          select: { id: true, title: true, maxScore: true, dueAt: true, allowResubmission: true },
        },
      },
    });

    if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');

    const progressRows = await prisma.lessonProgress.findMany({
      where: { userId, lesson: { topic: { courseId } } },
    });
    const progressMap = new Map(progressRows.map((p) => [p.lessonId, p]));
    const completedSet = new Set(progressRows.filter((p) => p.status === 'COMPLETED').map((p) => p.lessonId));

    const topicsWithState = course.topics.map((topic) => ({
      ...topic,
      lessons: topic.lessons.map((lesson) => {
        const prereqIds = lesson.prerequisites.map((p) => p.prerequisiteLessonId);
        const unmetPrereqs = isStaff ? [] : prereqIds.filter((pid) => !completedSet.has(pid));
        const isLocked = unmetPrereqs.length > 0 && !lesson.isPreview;
        const prog = progressMap.get(lesson.id);

        return {
          id: lesson.id,
          topicId: lesson.topicId,
          title: lesson.title,
          orderIndex: lesson.orderIndex,
          durationMinutes: lesson.durationMinutes,
          isPreview: lesson.isPreview,
          isLocked,
          unmetPrerequisiteIds: unmetPrereqs,
          status: isLocked ? 'LOCKED' : prog?.status || 'AVAILABLE',
          playbackPositionSecs: prog?.playbackPositionSecs || 0,
          completedAt: prog?.completedAt || null,
          contentMarkdown: isLocked ? null : lesson.contentMarkdown,
          video: isLocked ? null : videoService.resolvePlayback(lesson.videoUrl, lesson.videoProviderId, lesson.durationMinutes),
          resources: isLocked ? [] : lesson.resources,
        };
      }),
    }));

    return {
      courseId: course.id,
      title: course.title,
      enrollment,
      topics: topicsWithState,
      assessments: course.assessments,
      assignments: course.assignments,
    };
  }

  async updateLessonProgress(
    userId: string,
    role: UserRole,
    lessonId: string,
    input: { status?: 'IN_PROGRESS' | 'COMPLETED'; playbackPositionSecs?: number; timeSpentSecs?: number }
  ) {
    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: true,
        prerequisites: true,
      },
    });
    if (!lesson) throw new AppError(404, 'LESSON_NOT_FOUND', 'Lesson not found');

    const courseId = lesson.topic.courseId;
    const isStaff = ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR'].includes(role);

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!enrollment && !isStaff) {
      throw new AppError(403, 'NOT_ENROLLED', 'You must be enrolled in this course to track lesson progress');
    }

    // Server-side prerequisite enforcement (prevents browser manipulation / prerequisite bypass)
    if (!isStaff && lesson.prerequisites.length > 0) {
      const prereqIds = lesson.prerequisites.map((p) => p.prerequisiteLessonId);
      const completedCount = await prisma.lessonProgress.count({
        where: {
          userId,
          lessonId: { in: prereqIds },
          status: 'COMPLETED',
        },
      });
      if (completedCount < prereqIds.length) {
        throw new AppError(
          403,
          'PREREQUISITE_NOT_MET',
          'You must complete all prerequisite lessons before accessing or completing this lesson'
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      const nextStatus = input.status || 'IN_PROGRESS';
      const progress = await tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId } },
        update: {
          status: nextStatus,
          playbackPositionSecs: input.playbackPositionSecs ?? undefined,
          timeSpentSecs: input.timeSpentSecs ? { increment: input.timeSpentSecs } : undefined,
          completedAt: nextStatus === 'COMPLETED' ? new Date() : undefined,
        },
        create: {
          userId,
          lessonId,
          status: nextStatus,
          playbackPositionSecs: input.playbackPositionSecs || 0,
          timeSpentSecs: input.timeSpentSecs || 0,
          completedAt: nextStatus === 'COMPLETED' ? new Date() : null,
        },
      });

      // Recalculate course completion percentage server-side
      const totalLessons = await tx.lesson.count({ where: { topic: { courseId } } });
      const completedLessons = await tx.lessonProgress.count({
        where: { userId, lesson: { topic: { courseId } }, status: 'COMPLETED' },
      });

      const progressPercent = totalLessons > 0 ? Number(((completedLessons / totalLessons) * 100).toFixed(1)) : 0;

      if (enrollment) {
        await tx.enrollment.update({
          where: { id: enrollment.id },
          data: {
            progressPercent,
            lastAccessedAt: new Date(),
            status: progressPercent >= 100 ? 'COMPLETED' : 'ACTIVE',
            completedAt: progressPercent >= 100 && !enrollment.completedAt ? new Date() : enrollment.completedAt,
          },
        });
      }

      if (nextStatus === 'COMPLETED') {
        await tx.learningActivity.create({
          data: {
            userId,
            courseId,
            activityType: 'LESSON_COMPLETED',
            summary: `Completed lesson "${lesson.title}"`,
          },
        });
      }

      return { progress, courseProgressPercent: progressPercent, completedLessons, totalLessons };
    });
  }
}

export const enrollmentsService = new EnrollmentsService();
