import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { getRedis, isRedisAvailable } from './config/redis';
import { correlationMiddleware } from './middleware/correlation';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { coursesRouter } from './modules/courses/courses.routes';
import { enrollmentsRouter } from './modules/enrollments/enrollments.routes';
import { assessmentsRouter } from './modules/assessments/assessments.routes';
import { assignmentsRouter } from './modules/assignments/assignments.routes';
import { certificatesRouter } from './modules/certificates/certificates.routes';
import { aiRouter } from './modules/ai/ai.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { integrationsRouter } from './modules/integrations/integrations.routes';
import { openApiSpec } from './modules/docs/openapi';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(correlationMiddleware);

  // Health & Readiness endpoints
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'edusphere-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.get('/ready', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.json({
        status: 'ready',
        database: 'connected',
        redis: isRedisAvailable() ? 'connected' : 'degraded',
        aiEnabled: env.AI_ENABLED,
      });
    } catch {
      return res.status(503).json({ status: 'not_ready', database: 'disconnected' });
    }
  });

  // Swagger / OpenAPI Documentation
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // Versioned REST API routes
  const v1 = express.Router();
  v1.use('/auth', authRouter);
  v1.use('/courses', coursesRouter);
  v1.use('/enrollments', enrollmentsRouter);
  v1.use('/assessments', assessmentsRouter);
  v1.use('/assignments', assignmentsRouter);
  v1.use('/certificates', certificatesRouter);
  v1.use('/ai', aiRouter);
  v1.use('/analytics', analyticsRouter);
  v1.use('/integrations', integrationsRouter);

  app.use('/api/v1', v1);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND', message: 'API endpoint not found' },
    });
  });

  app.use(errorHandler);
  return app;
}

getRedis();
