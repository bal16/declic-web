import { describe, expect, it } from 'bun:test';

import { BLUE_FIXTURE, fixtureBytes } from '../../test/helpers/fixtures';
import { ExifService, sanitizeExif } from './exif.service';

describe('sanitizeExif', () => {
  it('strips GPS fields and keeps JSONB-safe camera metadata', () => {
    const takenAt = new Date('2026-09-01T10:00:00.000Z');
    const result = sanitizeExif({
      Make: 'Fujifilm',
      Model: 'X-T5',
      FNumber: 2.8,
      ISO: 400,
      DateTimeOriginal: takenAt,
      GPSLatitude: [-7.05, 110.39],
      GPSLongitude: 110.39,
      GPSAltitude: 250,
      latitude: -7.05,
      longitude: 110.39,
      altitude: 250,
      MakerNote: new Uint8Array([1, 2, 3]),
    });

    expect(result).toEqual({
      Make: 'Fujifilm',
      Model: 'X-T5',
      FNumber: 2.8,
      ISO: 400,
      DateTimeOriginal: '2026-09-01T10:00:00.000Z',
    });
  });

  it('returns null for nullish or GPS-only metadata', () => {
    expect(sanitizeExif(null)).toBeNull();
    expect(sanitizeExif(undefined)).toBeNull();
    expect(
      sanitizeExif({ GPSLatitude: 1, latitude: 1, longitude: 2 }),
    ).toBeNull();
  });
});

describe('ExifService.extract', () => {
  it('returns null for images without EXIF metadata', async () => {
    const svc = new ExifService();
    const png = await fixtureBytes(BLUE_FIXTURE);
    expect(await svc.extract(png)).toBeNull();
  });

  it('returns null for corrupt or non-image buffers', async () => {
    const svc = new ExifService();
    expect(await svc.extract(new Uint8Array([0, 1, 2, 3]))).toBeNull();
  });
});
