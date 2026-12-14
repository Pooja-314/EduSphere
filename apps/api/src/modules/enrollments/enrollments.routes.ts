import { Router } from 'express';
import { z } from 'zod';
import { enrollmentsService } from './enrollments.service';
import { authenticate } from '../../middleware/auth';
import { sendSuccess } from '../../utils/errors';

export const enrollmentsRouter = Router();

enrollmentsRouter.get('/me', authenticate, async (req, res, next) => {
  try {
    const enrollments = await enrollmentsService.getMyEnrollments(req.user!.sub);
    return sendSuccess(res, enrollments);
  } catch (err) {
    return next(err);
  }
});

enrollmentsRouter.post('/:courseId', authenticate, async (req, res, next) => {
  try {
    const enrollment = await enrollmentsService.enrollFreeCourse(req.user!.sub, req.params.courseId);
    return sendSuccess(res, enrollment, 201);
  } catch (err) {
    return next(err);
  }
});

enrollmentsRouter.get('/:courseId/player', authenticate, async (req, res, next) => {
  try {
    const state = await enrollmentsService.getCoursePlayerState(req.user!.sub, req.user!.role, req.params.courseId);
    return sendSuccess(res, state);
  } catch (err) {
    return next(err);
  }
});

const lessonProgressSchema = z.object({
  status: z.enum(['IN_PROGRESS', 'COMPLETED']).optional(),
  playbackPositionSecs: z.number().int().min(0).optional(),
  timeSpentSecs: z.number().int().min(0).max(36000).optional(),
});

enrollmentsRouter.patch('/lessons/:lessonId/progress', authenticate, async (req, res, next) => {
  try {
    const input = lessonProgressSchema.parse(req.body);
    const result = await enrollmentsService.updateLessonProgress(req.user!.sub, req.user!.role, req.params.lessonId, input);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});
