import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { logger } from './utils/logger';

const app = createApp();
const server = app.listen(env.API_PORT, () => {
  logger.info(`EduSphere Express API listening on http://localhost:${env.API_PORT}`);
});

async function gracefulShutdown(signal: string) {
  logger.info(`Received ${signal}, shutting down API server gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    logger.info('HTTP server and database connections closed.');
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
