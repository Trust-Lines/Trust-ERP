import { describe, expect, it } from 'vitest';
import { DM, DMY, DMY_TIME, formatDay, formatDayMonth, formatDayTime } from '@/lib/formatDate';
import { isoDateToDMY } from '@/lib/formatters';
import { fmtDay } from '@/components/platform/trust-stock/store';

describe('dates read day / month / year', () => {
  it('formats dates, times and day-month', () => {
    expect(formatDay('2026-05-12')).toBe('12/05/2026');
    expect(formatDay(new Date(2026, 11, 3, 15, 4))).toBe('03/12/2026');
    expect(formatDayTime(new Date(2026, 11, 3, 15, 4))).toBe('03/12/2026 15:04');
    expect(formatDayMonth('2026-01-09')).toBe('09/01');
    expect(formatDay(null)).toBe('—');
    expect(formatDay('not a date', '')).toBe('');
  });
  it('replaces the old Intl formatters and month-first helpers', () => {
    expect(DMY.format(new Date(2026, 4, 12))).toBe('12/05/2026');
    expect(DM.format(new Date(2026, 4, 12))).toBe('12/05');
    expect(DMY_TIME.format(new Date(2026, 4, 12, 9, 7))).toBe('12/05/2026 09:07');
    expect(isoDateToDMY('2026-05-12T10:00:00Z')).toBe('12/05/2026');
    expect(fmtDay('2026-05-12')).toBe('12/05/2026');
  });
});
