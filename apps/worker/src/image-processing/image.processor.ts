import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { UnrecoverableError, type Job } from 'bullmq';

import { ImageProcessingService } from './image-processing.service';

@Processor('image-processing', {
  concurrency: 2,
})
export class ImageProcessor extends WorkerHost {
  private readonly logger = new Logger(ImageProcessor.name);

  constructor(private readonly imageProcessing: ImageProcessingService) {
    super();
  }

  async process(job: Job) {
    const jobId = job.id;
    if (jobId === undefined) {
      throw new UnrecoverableError('job id missing');
    }

    await this.imageProcessing.processFrame({
      jobId,
      data: job.data,
      attempt: job.attemptsMade + 1,
      maxAttempts: job.opts.attempts ?? 3,
    });
  }

  @OnWorkerEvent('active')
  onJobActive(job: Job) {
    this.logger.log(`Job started (id = ${job.id})`);
  }

  @OnWorkerEvent('completed')
  onJobCompleted(job: Job) {
    this.logger.log(`Job completed (id = ${job.id})`);
  }

  @OnWorkerEvent('failed')
  async onJobFailed(job: Job) {
    const jobId = job.id;
    if (jobId === undefined) throw new Error('job id missing');

    const state = await job.getState();
    const isTerminal = state === 'failed';

    await this.imageProcessing.handleFailedJob({
      jobId,
      data: job.data,
      attempt: job.attemptsMade,
      maxAttempts: job.opts.attempts ?? 3,
      isTerminal,
      errorMessage: job.failedReason,
    });
  }
}
