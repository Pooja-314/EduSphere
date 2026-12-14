import { Prisma, CourseStatus, DifficultyLevel } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { AppError } from '../../utils/errors';
import { verifyCourseManagePermission } from '../../middleware/auth';
import { enqueueAiIngestionJob } from '../../jobs/queues';
import type { UserRole } from '@edusphere/shared-types';

export class CoursesService {
  async listCategories() {
    return prisma.courseCategory.findMany({ orderBy: { name: 'asc' } });
  }

  async listCourses(query: {
    search?: string;
    category?: string;
    difficulty?: string;
    status?: string;
    page?: number;
    limit?: number;
    userId?: string;
    role?: UserRole;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(50, Math.max(1, query.limit || 12));
    const skip = (page - 1) * limit;

    const isStaff = query.role && ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR'].includes(query.role);
    const where: Prisma.CourseWhereInput = {};

    if (query.status && isStaff) {
      where.status = query.status as CourseStatus;
    } else if (!isStaff) {
      where.status = CourseStatus.PUBLISHED;
    }

    if (query.difficulty && ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].includes(query.difficulty)) {
      where.difficulty = query.difficulty as DifficultyLevel;
    }

    if (query.category) {
      where.category = { slug: query.category };
    }

    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { shortDescription: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [courses, total] = await Promise.all([
      prisma.course.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          category: true,
          instructors: {
            include: {
              user: { select: { id: true, firstName: true, lastName: true, bio: true } },
            },
          },
          _count: { select: { enrollments: true, topics: true, assessments: true, assignments: true } },
        },
      }),
      prisma.course.count({ where }),
    ]);

    let enrolledSet = new Set<string>();
    if (query.userId) {
      const myEnrollments = await prisma.enrollment.findMany({
        where: { userId: query.userId, status: { not: 'CANCELLED' } },
        select: { courseId: true },
      });
      enrolledSet = new Set(myEnrollments.map((e) => e.courseId));
    }

    return {
      items: courses.map((c) => ({
        ...c,
        isEnrolled: enrolledSet.has(c.id),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getCourseDetail(courseIdOrSlug: string, userId?: string, role?: UserRole) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseIdOrSlug);
    const course = await prisma.course.findFirst({
      where: isUuid ? { id: courseIdOrSlug } : { slug: courseIdOrSlug },
      include: {
        category: true,
        instructors: {
          include: { user: { select: { id: true, firstName: true, lastName: true, email: true, bio: true } } },
        },
        topics: {
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              orderBy: { orderIndex: 'asc' },
              include: {
                prerequisites: { select: { prerequisiteLessonId: true } },
                resources: true,
              },
            },
          },
        },
        assessments: {
          where: role && ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR'].includes(role) ? undefined : { status: 'PUBLISHED' },
          select: {
            id: true,
            title: true,
            description: true,
            status: true,
            timeLimitMinutes: true,
            maxAttempts: true,
            passingScorePercent: true,
            dueAt: true,
            _count: { select: { questions: true } },
          },
        },
        assignments: {
          include: {
            rubric: { include: { criteria: { orderBy: { orderIndex: 'asc' } } } },
          },
        },
        versions: { orderBy: { versionNumber: 'desc' }, take: 10 },
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) {
      throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
    }

    const isStaff = role && ['ADMINISTRATOR', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR'].includes(role);
    if (course.status !== 'PUBLISHED' && !isStaff) {
      throw new AppError(404, 'COURSE_NOT_FOUND', 'Course is not published');
    }

    let enrollment = null;
    if (userId) {
      enrollment = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId: course.id } },
      });
    }

    return { ...course, enrollment };
  }

  async createCourse(
    userId: string,
    input: {
      title: string;
      slug: string;
      shortDescription: string;
      description: string;
      categoryId: string;
      difficulty: DifficultyLevel;
      durationMinutes: number;
      priceCents: number;
      passingScorePercent: number;
      thumbnailUrl?: string | null;
    }
  ) {
    const course = await prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          ...input,
          status: CourseStatus.DRAFT,
          instructors: {
            create: { userId, isPrimary: true, canEdit: true },
          },
          versions: {
            create: {
              versionNumber: 1,
              snapshotJson: input,
              changeSummary: 'Initial course draft created',
              createdById: userId,
            },
          },
        },
        include: { category: true },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'COURSE_CREATED',
          resourceType: 'COURSE',
          resourceId: created.id,
          detailsJson: { title: created.title, slug: created.slug },
        },
      });
      return created;
    });
    return course;
  }

  async updateCourse(
    courseId: string,
    userId: string,
    role: UserRole,
    input: Record<string, unknown> & { changeSummary?: string }
  ) {
    const allowed = await verifyCourseManagePermission(userId, role, courseId);
    if (!allowed) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to edit this course');
    }

    const { changeSummary, ...fields } = input;

    return prisma.$transaction(async (tx) => {
      const existing = await tx.course.findUnique({ where: { id: courseId } });
      if (!existing) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');

      const nextVersion = existing.currentVersion + 1;
      const updated = await tx.course.update({
        where: { id: courseId },
        data: {
          ...fields,
          currentVersion: nextVersion,
          publishedAt: fields.status === 'PUBLISHED' && !existing.publishedAt ? new Date() : existing.publishedAt,
        },
      });

      await tx.courseVersion.create({
        data: {
          courseId,
          versionNumber: nextVersion,
          snapshotJson: { title: updated.title, status: updated.status, difficulty: updated.difficulty, priceCents: updated.priceCents },
          changeSummary: changeSummary || `Updated to version ${nextVersion}`,
          createdById: userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'COURSE_UPDATED',
          resourceType: 'COURSE',
          resourceId: courseId,
          detailsJson: { version: nextVersion, status: updated.status },
        },
      });

      return updated;
    });
  }

  async createTopic(courseId: string, userId: string, role: UserRole, input: { title: string; description?: string; orderIndex: number }) {
    const allowed = await verifyCourseManagePermission(userId, role, courseId);
    if (!allowed) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to modify topics for this course');

    return prisma.topic.create({
      data: {
        courseId,
        title: input.title,
        description: input.description,
        orderIndex: input.orderIndex,
      },
    });
  }

  async createLesson(
    courseId: string,
    topicId: string,
    userId: string,
    role: UserRole,
    input: {
      title: string;
      contentMarkdown: string;
      videoUrl?: string | null;
      videoProviderId?: string | null;
      durationMinutes: number;
      orderIndex: number;
      isPreview: boolean;
      prerequisiteLessonIds?: string[];
    }
  ) {
    const allowed = await verifyCourseManagePermission(userId, role, courseId);
    if (!allowed) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to add lessons to this course');

    const { prerequisiteLessonIds, ...lessonFields } = input;
    const lesson = await prisma.lesson.create({
      data: {
        topicId,
        ...lessonFields,
        prerequisites: prerequisiteLessonIds?.length
          ? { create: prerequisiteLessonIds.map((pid) => ({ prerequisiteLessonId: pid })) }
          : undefined,
      },
      include: { prerequisites: true, resources: true },
    });

    // Trigger background RAG re-indexing
    await enqueueAiIngestionJob({ sourceType: 'LESSON', sourceId: lesson.id, courseId }).catch(() => {});

    return lesson;
  }
}

export const coursesService = new CoursesService();
