import { imageProcessingJobSchema } from '@declic/contracts';
import { Injectable, Logger } from '@nestjs/common';
import { UnrecoverableError } from 'bullmq';

import { BlurhashService } from './blurhash.service';
import { ExifService } from './exif.service';
import { FrameRepository, type DerivativeInput } from './frame.repository';
import { ImageTransformerService } from './image-transformer.service';
import { JobLogsRepository } from './job-log.repository';
import {
  ObjectStorageService,
  StorageObjectNotFoundError,
  buildDerivativeKey,
} from './object-storage.service';
import { IMAGE_PROCESSING_VARIANTS } from './variants';

export interface ProcessFrameParams {
  jobId: string;
  data: unknown;
  attempt: number;
  maxAttempts: number;
}

export interface HandleFailedJobParams {
  jobId: string;
  data: unknown;
  attempt: number;
  maxAttempts: number;
  isTerminal: boolean;
  errorMessage?: string;
}

function errorMessageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

@Injectable()
export class ImageProcessingService {
  private readonly logger = new Logger(ImageProcessingService.name);

  constructor(
    private readonly imageTransformerService: ImageTransformerService,
    private readonly blurhashService: BlurhashService,
    private readonly exifService: ExifService,
    private readonly storage: ObjectStorageService,
    private readonly frames: FrameRepository,
    private readonly jobLogs: JobLogsRepository,
  ) {}

  async processFrame(params: ProcessFrameParams): Promise<void> {
    const parsed = imageProcessingJobSchema.safeParse(params.data);
    if (!parsed.success) {
      throw new UnrecoverableError(
        `Invalid image-processing job payload: ${parsed.error.message}`,
      );
    }

    const input = parsed.data;
    const startedAt = Date.now();

    const active = await this.frames.isFrameActive(
      input.postId,
      input.photoItemId,
    );
    if (!active) {
      throw new UnrecoverableError(
        `Frame ${input.photoItemId} of work ${input.postId} is missing or withdrawn`,
      );
    }

    this.logger.log(
      `Processing frame ${input.photoItemId} of work ${input.postId}`,
    );

    await this.jobLogs.logAttempt({
      jobId: params.jobId,
      postId: input.postId,
      photoItemId: input.photoItemId,
      attempt: params.attempt,
      maxAttempts: params.maxAttempts,
      status: 'running',
    });

    let original: Buffer;
    try {
      original = await this.storage.getObject(input.s3Key);
    } catch (err) {
      if (err instanceof StorageObjectNotFoundError) {
        throw new UnrecoverableError(err.message);
      }
      throw err;
    }

    const exifMetadata = await this.exifService.extract(original);

    let blurhash: string;
    try {
      blurhash = await this.blurhashService.encode(original);
    } catch (err) {
      throw new UnrecoverableError(
        `Corrupt or unsupported image (${input.s3Key}): ${errorMessageOf(err)}`,
      );
    }

    const derivatives: DerivativeInput[] = [];
    for (const spec of IMAGE_PROCESSING_VARIANTS) {
      let transformed: Awaited<
        ReturnType<ImageTransformerService['transform']>
      >;
      try {
        transformed = await this.imageTransformerService.transform(
          original,
          spec,
        );
      } catch (err) {
        throw new UnrecoverableError(
          `Corrupt or unsupported image (${input.s3Key}): ${errorMessageOf(err)}`,
        );
      }

      const stored = await this.storage.putObject(
        buildDerivativeKey(input.photoItemId, spec.file),
        transformed.bytes,
        'image/webp',
      );
      derivatives.push({
        variant: spec.variant,
        s3Key: stored.s3Key,
        url: stored.url,
        width: transformed.width,
        height: transformed.height,
        sizeBytes: stored.sizeBytes,
      });
    }

    await this.frames.markFrameReady({
      photoItemId: input.photoItemId,
      blurhash,
      exifMetadata,
      derivatives,
    });
    const promoted = await this.frames.tryPromoteToPending(input.postId);
    this.logger.log(
      `Frame ${input.photoItemId} done in ${Date.now() - startedAt}ms ` +
        `(work promoted: ${promoted})`,
    );

    await this.jobLogs.logAttempt({
      jobId: params.jobId,
      postId: input.postId,
      photoItemId: input.photoItemId,
      attempt: params.attempt,
      maxAttempts: params.maxAttempts,
      status: 'completed',
      durationMs: Date.now() - startedAt,
    });
  }

  async handleFailedJob(params: HandleFailedJobParams): Promise<void> {
    const parsed = imageProcessingJobSchema.safeParse(params.data);
    if (!parsed.success) {
      this.logger.error(
        `Terminal failure with unparseable payload (job ${params.jobId})`,
      );
      return;
    }

    await this.jobLogs.logAttempt({
      jobId: params.jobId,
      postId: parsed.data.postId,
      photoItemId: parsed.data.photoItemId,
      attempt: params.attempt,
      maxAttempts: params.maxAttempts,
      status: params.isTerminal ? 'failed_terminal' : 'failed_retryable',
      errorMessage: params.errorMessage,
    });

    if (params.isTerminal) {
      await this.frames.markPostFailed(parsed.data.postId);
      this.logger.error(`Work ${parsed.data.postId} marked FAILED_PROCESSING`);
    }
  }
}
