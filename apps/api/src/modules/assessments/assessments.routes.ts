import { Router } from 'express';
import { createAssessmentSchema, submitAttemptSchema } from '@edusphere/validation';
import { assessmentsService } from './assessments.service';
import { authenticate, requireRoles } from '../../middleware/auth';
import { sendSuccess } from '../../utils/errors';

export const assessmentsRouter = Router();

assessmentsRouter.post('/', authenticate, requireRoles('COURSE_AUTHOR', 'INSTRUCTOR', 'ADMINISTRATOR'), async (req, res, next) => {
  try {
    const input = createAssessmentSchema.parse(req.body);
    const assessment = await assessmentsService.createAssessment(req.user!.sub, req.user!.role, input);
    return sendSuccess(res, assessment, 201);
  } catch (err) {
    return next(err);
  }
});

assessmentsRouter.get('/:assessmentId', authenticate, async (req, res, next) => {
  try {
    const data = await assessmentsService.getAssessmentForUser(req.params.assessmentId, req.user!.sub, req.user!.role);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
});

assessmentsRouter.post('/:assessmentId/attempts', authenticate, async (req, res, next) => {
  try {
    const attempt = await assessmentsService.startAttempt(req.params.assessmentId, req.user!.sub);
    return sendSuccess(res, attempt, 201);
  } catch (err) {
    return next(err);
  }
});

assessmentsRouter.post('/attempts/:attemptId/submit', authenticate, async (req, res, next) => {
  try {
    const { answers } = submitAttemptSchema.parse(req.body);
    const result = await assessmentsService.submitAttempt(req.params.attemptId, req.user!.sub, answers);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});
