import { Router } from 'express';
import { createCourseSchema, updateCourseSchema, createTopicSchema, createLessonSchema } from '@edusphere/validation';
import { coursesService } from './courses.service';
import { authenticate, optionalAuth, requireRoles } from '../../middleware/auth';
import { sendSuccess } from '../../utils/errors';

export const coursesRouter = Router();

coursesRouter.get('/categories', async (_req, res, next) => {
  try {
    const categories = await coursesService.listCategories();
    return sendSuccess(res, categories);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.get('/', optionalAuth, async (req, res, next) => {
  try {
    const result = await coursesService.listCourses({
      search: req.query.search as string | undefined,
      category: req.query.category as string | undefined,
      difficulty: req.query.difficulty as string | undefined,
      status: req.query.status as string | undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 12,
      userId: req.user?.sub,
      role: req.user?.role,
    });
    return sendSuccess(res, result.items, 200, result.meta);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.get('/:idOrSlug', optionalAuth, async (req, res, next) => {
  try {
    const course = await coursesService.getCourseDetail(req.params.idOrSlug, req.user?.sub, req.user?.role);
    return sendSuccess(res, course);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.post('/', authenticate, requireRoles('COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const input = createCourseSchema.parse(req.body);
    const course = await coursesService.createCourse(req.user!.sub, input);
    return sendSuccess(res, course, 201);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.patch('/:courseId', authenticate, requireRoles('COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const input = updateCourseSchema.parse(req.body);
    const course = await coursesService.updateCourse(req.params.courseId, req.user!.sub, req.user!.role, input);
    return sendSuccess(res, course);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.post('/:courseId/topics', authenticate, requireRoles('COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const input = createTopicSchema.parse(req.body);
    const topic = await coursesService.createTopic(req.params.courseId, req.user!.sub, req.user!.role, input);
    return sendSuccess(res, topic, 201);
  } catch (err) {
    return next(err);
  }
});

coursesRouter.post('/:courseId/topics/:topicId/lessons', authenticate, requireRoles('COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const input = createLessonSchema.parse(req.body);
    const lesson = await coursesService.createLesson(req.params.courseId, req.params.topicId, req.user!.sub, req.user!.role, input);
    return sendSuccess(res, lesson, 201);
  } catch (err) {
    return next(err);
  }
});
