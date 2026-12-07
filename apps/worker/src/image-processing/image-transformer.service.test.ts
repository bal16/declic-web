import { describe, expect, it } from 'bun:test';

import {
  BLUE_FIXTURE,
  RED_FIXTURE,
  fixtureBytes,
} from '../../test/helpers/fixtures';
import { ImageTransformerService } from './image-transformer.service';
import { IMAGE_PROCESSING_VARIANTS } from './variants';

function isWebp(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 4));
  const fmt = new TextDecoder().decode(bytes.slice(8, 12));
  return head === 'RIFF' && fmt === 'WEBP';
}

describe('ImageTransformerService', () => {
  it('scales large landscape images by longest side without upscaling', async () => {
    const svc = new ImageTransformerService();
    const small = await fixtureBytes(RED_FIXTURE);
    const largeLandscape = await new Bun.Image(small)
      .resize(1600, 1200, { fit: 'fill' })
      .png()
      .bytes();

    const expected: Array<[number, number]> = [
      [400, 300],
      [1200, 900],
      [1600, 1200],
    ];
    for (const [i, spec] of IMAGE_PROCESSING_VARIANTS.entries()) {
      const out = await svc.transform(largeLandscape, spec);
      const actualMeta = await new Bun.Image(out.bytes).metadata();
      expect([out.width, out.height]).toEqual(expected[i]);
      expect([actualMeta.width, actualMeta.height]).toEqual(expected[i]);
      expect(isWebp(out.bytes)).toBe(true);
    }
  });

  it('scales large portrait images by longest side without upscaling', async () => {
    const svc = new ImageTransformerService();
    const small = await fixtureBytes(BLUE_FIXTURE);
    const largePortrait = await new Bun.Image(small)
      .resize(1200, 1600, { fit: 'fill' })
      .png()
      .bytes();

    const expected: Array<[number, number]> = [
      [300, 400],
      [900, 1200],
      [1200, 1600],
    ];
    for (const [i, spec] of IMAGE_PROCESSING_VARIANTS.entries()) {
      const out = await svc.transform(largePortrait, spec);
      const actualMeta = await new Bun.Image(out.bytes).metadata();
      expect([out.width, out.height]).toEqual(expected[i]);
      expect([actualMeta.width, actualMeta.height]).toEqual(expected[i]);
      expect(isWebp(out.bytes)).toBe(true);
    }
  });

  it('does not upscale images smaller than the target maxDim', async () => {
    const svc = new ImageTransformerService();
    const input = await fixtureBytes(BLUE_FIXTURE);
    const out = await svc.transform(input, IMAGE_PROCESSING_VARIANTS[0]);
    const actualMeta = await new Bun.Image(out.bytes).metadata();
    expect([out.width, out.height]).toEqual([48, 64]);
    expect([actualMeta.width, actualMeta.height]).toEqual([48, 64]);
    expect(isWebp(out.bytes)).toBe(true);
  });
});
