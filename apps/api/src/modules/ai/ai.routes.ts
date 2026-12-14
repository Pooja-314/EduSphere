import { Router } from 'express';
import { z } from 'zod';
import { aiChatSchema, startLearningPlanAgentSchema, agentApprovalSchema } from '@edusphere/validation';
import { aiService } from './ai.service';
import { learningPlanAgentService } from './agent.service';
import { ragService } from './rag.service';
import { authenticate, requireRoles } from '../../middleware/auth';
import { createRateLimiter } from '../../middleware/rateLimit';
import { sendSuccess } from '../../utils/errors';
import { env } from '../../config/env';

export const aiRouter = Router();

const aiLimiter = createRateLimiter('ai', env.AI_RATE_LIMIT_PER_MIN, 60 * 1000);

aiRouter.get('/status', authenticate, (_req, res) => {
  return sendSuccess(res, {
    enabled: env.AI_ENABLED,
    provider: env.AI_PROVIDER,
    model: env.AI_PROVIDER === 'mock' ? 'edusphere-mock-v1' : env.AI_MODEL,
    promptVersion: env.AI_PROMPT_VERSION,
    agentMaxSteps: env.AI_AGENT_MAX_STEPS,
  });
});

aiRouter.post('/chat', authenticate, aiLimiter, async (req, res, next) => {
  try {
    const input = aiChatSchema.parse(req.body);
    const response = await aiService.chat({
      userId: req.user!.sub,
      role: req.user!.role,
      tenantId: req.user!.tenantId,
      correlationId: req.correlationId,
      ...input,
      simulateOutage: req.headers['x-simulate-ai-outage'] === 'true',
    });
    return sendSuccess(res, response);
  } catch (err) {
    return next(err);
  }
});

aiRouter.get('/conversations', authenticate, async (req, res, next) => {
  try {
    const list = await aiService.listConversations(req.user!.sub);
    return sendSuccess(res, list);
  } catch (err) {
    return next(err);
  }
});

aiRouter.post('/messages/:messageId/feedback', authenticate, async (req, res, next) => {
  try {
    const body = z.object({ rating: z.union([z.literal(1), z.literal(-1)]), note: z.string().max(500).optional() }).parse(req.body);
    const updated = await aiService.submitMessageFeedback(req.user!.sub, req.params.messageId, body.rating, body.note);
    return sendSuccess(res, updated);
  } catch (err) {
    return next(err);
  }
});

aiRouter.post('/agent/learning-plan', authenticate, aiLimiter, async (req, res, next) => {
  try {
    const input = startLearningPlanAgentSchema.parse(req.body);
    const execution = await learningPlanAgentService.startPlanWorkflow({
      userId: req.user!.sub,
      correlationId: req.correlationId,
      ...input,
    });
    return sendSuccess(res, execution, 201);
  } catch (err) {
    return next(err);
  }
});

aiRouter.post('/agent/executions/:executionId/decide', authenticate, async (req, res, next) => {
  try {
    const input = agentApprovalSchema.parse(req.body);
    const result = await learningPlanAgentService.decideApproval(req.params.executionId, req.user!.sub, input.decision, input.comment);
    return sendSuccess(res, result);
  } catch (err) {
    return next(err);
  }
});

aiRouter.get('/agent/learning-plans', authenticate, async (req, res, next) => {
  try {
    const data = await learningPlanAgentService.listExecutionsAndPlans(req.user!.sub);
    return sendSuccess(res, data);
  } catch (err) {
    return next(err);
  }
});

aiRouter.post('/rag/reindex', authenticate, requireRoles('ADMINISTRATOR', 'COURSE_AUTHOR'), async (req, res, next) => {
  try {
    const body = z.object({
      sourceType: z.string(),
      sourceId: z.string(),
      courseId: z.string().uuid().optional(),
      title: z.string().min(2),
      content: z.string().min(10),
    }).parse(req.body);
    const result = await ragService.indexDocument({
      ...body,
      accessScope: body.courseId ? 'COURSE_ENROLLED' : 'PUBLIC',
    });
    return sendSuccess(res, result, 201);
  } catch (err) {
    return next(err);
  }
});
