import { Injectable } from '@nestjs/common';

import type { IMAGE_PROCESSING_VARIANTS } from './variants';

export type VariantSpec = (typeof IMAGE_PROCESSING_VARIANTS)[number];

export interface TransformedImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

@Injectable()
export class ImageTransformerService {
  async transform(
    buffer: Uint8Array,
    spec: VariantSpec,
  ): Promise<TransformedImage> {
    const bytes = await new Bun.Image(buffer)
      .resize(spec.maxDim, spec.maxDim, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: spec.quality })
      .bytes();
    const outMeta = await new Bun.Image(bytes).metadata();
    return { bytes, width: outMeta.width, height: outMeta.height };
  }
}
