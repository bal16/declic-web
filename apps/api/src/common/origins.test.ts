import { describe, expect, it } from 'bun:test';

import { parseAllowedOrigins } from './origins';

describe('parseAllowedOrigins', () => {
  it('falls back to localhost when unset, empty, or whitespace', () => {
    expect(parseAllowedOrigins(undefined)).toEqual(['http://localhost:3000']);
    expect(parseAllowedOrigins('')).toEqual(['http://localhost:3000']);
    expect(parseAllowedOrigins('   ,  ')).toEqual(['http://localhost:3000']);
  });

  it('trims whitespace and strips trailing slashes from origins', () => {
    expect(
      parseAllowedOrigins(
        ' http://localhost:3000/ , https://declic.example.com// ',
      ),
    ).toEqual(['http://localhost:3000', 'https://declic.example.com']);
  });
});
