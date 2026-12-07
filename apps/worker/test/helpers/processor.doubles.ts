import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import type { Job } from 'bullmq';

import { BlurhashService } from '@/image-processing/blurhash.service';
import {
  ExifService,
  type SanitizedExif,
} from '@/image-processing/exif.service';
import { FrameRepository } from '@/image-processing/frame.repository';
import { ImageProcessingService } from '@/image-processing/image-processing.service';
import { ImageTransformerService } from '@/image-processing/image-transformer.service';
import { ImageProcessor } from '@/image-processing/image.processor';
import { JobLogsRepository } from '@/image-processing/job-log.repository';
import { ObjectStorageService } from '@/image-processing/object-storage.service';

export interface Call {
  method: string;
  args: unknown[];
}

export interface ProcessorDoubleOptions {
  exif?: SanitizedExif | null;
  frameActive?: boolean;
  getObjectError?: Error;
  blurhashError?: Error;
  transformError?: Error;
}

function track(calls: Call[], method: string) {
  return (...args: unknown[]) => {
    calls.push({ method, args });
  };
}

export async function newProcessor(options: ProcessorDoubleOptions = {}) {
  const calls: Call[] = [];
  const bytes = new Uint8Array([1, 2, 3]);
  const moduleRef = await Test.createTestingModule({
    imports: [],
    providers: [
      ImageProcessor,
      ImageProcessingService,
      {
        provide: ImageTransformerService,
        useValue: {
          transform: async (input: Uint8Array, spec: unknown) => {
            track(calls, 'transform')(input, spec);
            if (options.transformError) throw options.transformError;
            return { bytes, width: 100, height: 50 };
          },
        },
      },
      {
        provide: BlurhashService,
        useValue: {
          encode: async (input: Uint8Array) => {
            track(calls, 'encode')(input);
            if (options.blurhashError) throw options.blurhashError;
            return 'LEHV6nWB2yk8pyo0adR*';
          },
        },
      },
      {
        provide: ExifService,
        useValue: {
          extract: async (input: Uint8Array) => {
            track(calls, 'extractExif')(input);
            return options.exif ?? null;
          },
        },
      },
      {
        provide: ObjectStorageService,
        useValue: {
          getObject: async (key: string) => {
            track(calls, 'getObject')(key);
            if (options.getObjectError) throw options.getObjectError;
            return Buffer.from(bytes);
          },
          putObject: async (key: string, data: Uint8Array) => {
            track(calls, 'putObject')(key, data);
            return { s3Key: key, url: `http://x/${key}`, sizeBytes: 3 };
          },
        },
      },
      {
        provide: FrameRepository,
        useValue: {
          isFrameActive: async (postId: string, photoItemId: string) => {
            track(calls, 'isFrameActive')(postId, photoItemId);
            return options.frameActive ?? true;
          },
          markFrameReady: async (args: unknown) => {
            track(calls, 'markFrameReady')(args);
          },
          tryPromoteToPending: async (postId: string) => {
            track(calls, 'tryPromoteToPending')(postId);
            return true;
          },
          markPostFailed: async (postId: string) => {
            track(calls, 'markPostFailed')(postId);
          },
        },
      },
      {
        provide: JobLogsRepository,
        useValue: {
          logAttempt: async (params: unknown) => {
            track(calls, 'logAttempt')(params);
          },
        },
      },
      {
        provide: getQueueToken('image-processing'),
        useValue: {},
      },
    ],
  }).compile();
  return { processor: moduleRef.get(ImageProcessor), calls };
}

export function jobWith(data: unknown, state = 'completed'): Job {
  return {
    id: `job-${Date.now()}`,
    data,
    opts: { attempts: 3 },
    attemptsMade: state === 'failed' ? 3 : 0,
    failedReason: state === 'failed' ? 'test error' : undefined,
    getState: async () => state,
  } as unknown as Job;
}
