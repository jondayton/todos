import { describe, expect, it } from 'vitest';
import { nextOccurrenceAfter } from './rrule';

describe('nextOccurrenceAfter', () => {
  it('daily: returns tomorrow if today matches the anchor', () => {
    expect(nextOccurrenceAfter('FREQ=DAILY', '2026-06-01', '2026-06-14')).toBe('2026-06-15');
  });

  it('daily: jumps several days if `after` is well past the anchor', () => {
    expect(nextOccurrenceAfter('FREQ=DAILY', '2026-06-01', '2026-06-30')).toBe('2026-07-01');
  });

  it('weekly on Mon+Wed: picks the next Monday or Wednesday strictly after', () => {
    // 2026-06-14 is a Sunday → next is Monday 2026-06-15
    expect(nextOccurrenceAfter('FREQ=WEEKLY;BYDAY=MO,WE', '2026-06-01', '2026-06-14')).toBe(
      '2026-06-15',
    );
    // 2026-06-15 (Mon) → next is Wed 2026-06-17
    expect(nextOccurrenceAfter('FREQ=WEEKLY;BYDAY=MO,WE', '2026-06-01', '2026-06-15')).toBe(
      '2026-06-17',
    );
  });

  it('monthly on the 15th: rolls to next month when the current month is past the 15th', () => {
    expect(nextOccurrenceAfter('FREQ=MONTHLY;BYMONTHDAY=15', '2026-01-15', '2026-06-20')).toBe(
      '2026-07-15',
    );
  });

  it('yearly: rolls to the next year when this year is past', () => {
    expect(nextOccurrenceAfter('FREQ=YEARLY', '2026-04-01', '2026-06-14')).toBe('2027-04-01');
  });
});
