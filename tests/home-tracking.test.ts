import { describe, expect, it } from 'vitest';
import { homeTrackingCode } from '../src/lib/home-tracking';
describe('homepage public tracking input', () => {
  it('normalizes a valid freight code for the existing lookup', () => {
    expect(homeTrackingCode('  ped-a1b2c3d4  ')).toBe('PED-A1B2C3D4');
  });
  it('rejects empty, short, oversized and non-code input', () => {
    for (const code of ['', '   ', 'abc', 'A'.repeat(41), '../private', 'PED A123', '<script>']) {
      expect(homeTrackingCode(code)).toBeNull();
    }
  });
});
