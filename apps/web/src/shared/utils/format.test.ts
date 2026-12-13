import { expect, it } from 'vitest';
import { fmtDateIn, fmtDateTime, fmtDay } from './format';

it('formats dates day-first with a 4-digit year and no comma (B28)', () => {
  const v = '2026-12-13T01:05:09Z';
  expect(fmtDateIn(v, 'Asia/Ho_Chi_Minh')).toBe('13/12/2026 08:05');
  expect(fmtDateIn(v, 'UTC')).toBe('13/12/2026 01:05');
  expect(fmtDateTime(v)).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/);
  expect(fmtDay(v)).toMatch(/^\d{2}\/\d{2}\/2026$/);
});
