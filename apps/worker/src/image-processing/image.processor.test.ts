import { describe, expect, it } from 'bun:test';

import { UnrecoverableError } from 'bullmq';

import { jobWith, newProcessor } from '../../test/helpers/processor.doubles';
import { StorageObjectNotFoundError } from './object-storage.service';
import { IMAGE_PROCESSING_VARIANTS } from './variants';

const payload = {
  postId: 'post-1',
  photoItemId: 'item-1',
  s3Key: 'raw-uploads/a.jpg',
};

describe('ImageProcessor.process', () => {
  it('runs active check → fetch → exif → hash → 3 variants → persist → promote in order', async () => {
    const { processor, calls } = await newProcessor();
    await processor.process(jobWith(payload));
    const order = calls.map((c) => c.method);
    expect(order.slice(0, 5)).toEqual([
      'isFrameActive',
      'logAttempt',
      'getObject',
      'extractExif',
      'encode',
    ]);
    expect(order.filter((m) => m === 'transform')).toHaveLength(3);
    expect(order.slice(-3)).toEqual([
      'markFrameReady',
      'tryPromoteToPending',
      'logAttempt',
    ]);
  });

  it('persists the full derivative and exif payload', async () => {
    const { processor, calls } = await newProcessor({
      exif: { Make: 'Sony', Model: 'A7IV' },
    });
    await processor.process(jobWith(payload));
    const ready = calls.find((c) => c.method === 'markFrameReady');
    expect(ready?.args[0]).toEqual({
      photoItemId: 'item-1',
      blurhash: 'LEHV6nWB2yk8pyo0adR*',
      exifMetadata: { Make: 'Sony', Model: 'A7IV' },
      derivatives: IMAGE_PROCESSING_VARIANTS.map((spec) => ({
        variant: spec.variant,
        s3Key: `derivatives/item-1/${spec.file}`,
        url: `http://x/derivatives/item-1/${spec.file}`,
        width: 100,
        height: 50,
        sizeBytes: 3,
      })),
    });
    const promote = calls.find((c) => c.method === 'tryPromoteToPending');
    expect(promote?.args).toEqual(['post-1']);
  });

  it('throws UnrecoverableError for payloads outside the contract', async () => {
    const { processor } = await newProcessor();
    await expect(
      processor.process(jobWith({ nope: true })),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('throws UnrecoverableError without downloading when frame is missing or withdrawn', async () => {
    const { processor, calls } = await newProcessor({ frameActive: false });
    await expect(processor.process(jobWith(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(calls.some((c) => c.method === 'getObject')).toBe(false);
    expect(calls.some((c) => c.method === 'logAttempt')).toBe(false);
  });

  it('throws UnrecoverableError when the original object is missing', async () => {
    const { processor } = await newProcessor({
      getObjectError: new StorageObjectNotFoundError(payload.s3Key),
    });
    await expect(processor.process(jobWith(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('throws UnrecoverableError when blurhash decoding fails on corrupt input', async () => {
    const { processor } = await newProcessor({
      blurhashError: new Error('unsupported image format'),
    });
    await expect(processor.process(jobWith(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('throws UnrecoverableError when variant transform fails on corrupt input', async () => {
    const { processor } = await newProcessor({
      transformError: new Error('corrupt image'),
    });
    await expect(processor.process(jobWith(payload))).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('rethrows transient storage errors for BullMQ retry', async () => {
    const { processor } = await newProcessor({
      getObjectError: new Error('ECONNRESET'),
    });
    let caught: unknown;
    try {
      await processor.process(jobWith(payload));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(caught).not.toBeInstanceOf(UnrecoverableError);
  });
});

describe('ImageProcessor events', () => {
  it('logs active/completed without throwing', async () => {
    const { processor } = await newProcessor();
    const job = jobWith(payload);
    processor.onJobActive(job);
    processor.onJobCompleted(job);
  });
});

describe('ImageProcessor.onJobFailed', () => {
  it('logs failed_terminal and marks the work failed on terminal failure', async () => {
    const { processor, calls } = await newProcessor();
    await processor.onJobFailed(jobWith(payload, 'failed'));
    const logCall = calls.find((c) => c.method === 'logAttempt');
    expect(logCall?.args[0]).toMatchObject({
      postId: 'post-1',
      photoItemId: 'item-1',
      status: 'failed_terminal',
      errorMessage: 'test error',
    });
    expect(calls.find((c) => c.method === 'markPostFailed')?.args).toEqual([
      'post-1',
    ]);
  });

  it('logs failed_retryable without marking post failed while retries remain', async () => {
    const { processor, calls } = await newProcessor();
    await processor.onJobFailed(jobWith(payload, 'delayed'));
    const logCall = calls.find((c) => c.method === 'logAttempt');
    expect(logCall?.args[0]).toMatchObject({
      postId: 'post-1',
      photoItemId: 'item-1',
      status: 'failed_retryable',
    });
    expect(calls.some((c) => c.method === 'markPostFailed')).toBe(false);
  });

  it('stays quiet on unparseable payloads', async () => {
    const { processor, calls } = await newProcessor();
    await processor.onJobFailed(jobWith({ nope: true }, 'failed'));
    expect(calls.some((c) => c.method === 'logAttempt')).toBe(false);
    expect(calls.some((c) => c.method === 'markPostFailed')).toBe(false);
  });
});
