import { Injectable } from '@nestjs/common';
import exifr from 'exifr';

export type SanitizedExif = Record<string, string | number | boolean>;

const BLOCKED_EXIF_KEYS = new Set(['latitude', 'longitude', 'altitude']);

function isGpsKey(key: string): boolean {
  return /^gps/i.test(key) || BLOCKED_EXIF_KEYS.has(key.toLowerCase());
}

/** Strips GPS/location fields and keeps JSONB-safe scalar EXIF values. */
export function sanitizeExif(
  raw: Record<string, unknown> | null | undefined,
): SanitizedExif | null {
  if (!raw || typeof raw !== 'object') return null;

  const cleaned: SanitizedExif = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isGpsKey(key)) continue;
    if (value instanceof Date) {
      cleaned[key] = value.toISOString();
    } else if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      cleaned[key] = value;
    }
  }

  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

@Injectable()
export class ExifService {
  async extract(buffer: Uint8Array): Promise<SanitizedExif | null> {
    try {
      const parsed: unknown = await exifr.parse(buffer, {
        tiff: true,
        exif: true,
        gps: false,
        xmp: false,
        iptc: false,
        icc: false,
        ihdr: false,
      });
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return null;
      }
      return sanitizeExif(Object.fromEntries(Object.entries(parsed)));
    } catch {
      return null;
    }
  }
}
