import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NativeLogger } from 'nestjs-pino';

import { WorkerModule } from '@/worker.module';

async function bootstrap(): Promise<void> {
  // Standalone application context: no HTTP server. BullMQ connections
  // (which keep the process alive) attach here in the next step
  // (PRD-Worker.md §3: image-processing consumer, concurrency 2).
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    bufferLogs: true,
  });
  app.enableShutdownHooks();

  const logger = app.get(NativeLogger);
  app.useLogger(logger);
  await app.init();
  logger.log('@declic/worker context ready');
  logger.debug(`ENV: ${process.env.NODE_ENV}`);
}

void bootstrap();
