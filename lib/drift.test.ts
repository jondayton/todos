import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  displayImportance,
  formatShort,
  IMPORTANCE_MAX,
  OneoffTask,
  parseIso,
  progress,
  progressToX,
  quadrantOf,
  relativeWord,
  RepeatingTask,
  spreadY,
  sweepRepeatingTask,
  todayIso,
} from './drift';

// ---------- fixtures ----------

function oneoff(overrides: Partial<OneoffTask> = {}): OneoffTask {
  return {
    kind: 'oneoff',
    id: 't1',
    title: 'Test task',
    baseImportance: 5,
    missCount: 0,
    done: false,
    urgent: null,
    deadline: null,
    scatter: 0.5,
    tags: [],
    completionOf: null,
    ...overrides,
  };
}

function repeating(overrides: Partial<RepeatingTask> = {}): RepeatingTask {
  return {
    kind: 'repeating',
    id: 'r1',
    title: 'Repeating task',
    baseImportance: 5,
    missCount: 0,
    done: false,
    isUrgent: false,
    rrule: 'FREQ=DAILY',
    rruleDtstart: '2026-01-01',
    deadline: '2026-06-20',
    scatter: 0.5,
    tags: [],
    ...overrides,
  };
}

// ---------- date helpers ----------

describe('todayIso', () => {
  it('formats a Date as YYYY-MM-DD in local time', () => {
    expect(todayIso(new Date(2026, 5, 14))).toBe('2026-06-14');
    expect(todayIso(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(todayIso(new Date(2026, 11, 31))).toBe('2026-12-31');
  });
});

describe('parseIso', () => {
  it('splits a YYYY-MM-DD string into numeric components', () => {
    expect(parseIso('2026-06-14')).toEqual({ year: 2026, month: 6, day: 14 });
  });
});

describe('daysBetween', () => {
  it('returns 0 for the same date', () => {
    expect(daysBetween('2026-06-14', '2026-06-14')).toBe(0);
  });
  it('returns positive when `to` is later', () => {
    expect(daysBetween('2026-06-14', '2026-06-20')).toBe(6);
  });
  it('returns negative when `to` is earlier', () => {
    expect(daysBetween('2026-06-20', '2026-06-14')).toBe(-6);
  });
  it('crosses months and years correctly', () => {
    expect(daysBetween('2026-01-31', '2026-02-01')).toBe(1);
    expect(daysBetween('2025-12-31', '2026-01-01')).toBe(1);
  });
});

describe('addDays', () => {
  it('adds days, wrapping months and years', () => {
    expect(addDays('2026-06-14', 1)).toBe('2026-06-15');
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
  });
  it('subtracts when delta is negative', () => {
    expect(addDays('2026-02-01', -1)).toBe('2026-01-31');
  });
});

describe('formatShort', () => {
  it('formats month + day with no year', () => {
    // locale-sensitive, but in en-US: "Jun 14"
    expect(formatShort('2026-06-14')).toMatch(/Jun.*14|14.*Jun/);
  });
});

describe('relativeWord', () => {
  it('uses "today" for the same date', () => {
    expect(relativeWord('2026-06-14', '2026-06-14')).toBe('today');
  });
  it('uses "tomorrow" for +1', () => {
    expect(relativeWord('2026-06-15', '2026-06-14')).toBe('tomorrow');
  });
  it('uses "in Nd" for future', () => {
    expect(relativeWord('2026-06-20', '2026-06-14')).toBe('in 6d');
  });
  it('uses "Nd ago" for past', () => {
    expect(relativeWord('2026-06-10', '2026-06-14')).toBe('4d ago');
  });
});

// ---------- displayImportance ----------

describe('displayImportance', () => {
  it('returns baseImportance when missCount is 0', () => {
    expect(displayImportance(oneoff({ baseImportance: 5 }))).toBe(5);
  });
  it('adds missCount', () => {
    expect(displayImportance(repeating({ baseImportance: 5, missCount: 3 }))).toBe(8);
  });
  it('caps at IMPORTANCE_MAX even when the sum is well over', () => {
    expect(displayImportance(repeating({ baseImportance: 5, missCount: 50 }))).toBe(
      IMPORTANCE_MAX,
    );
  });
});

// ---------- progress ----------

describe('progress', () => {
  it('returns null when both dates are missing', () => {
    expect(progress(oneoff(), '2026-06-14')).toBeNull();
  });

  describe('only deadline known', () => {
    it('returns 1 when today is at the deadline', () => {
      expect(progress(oneoff({ deadline: '2026-06-14' }), '2026-06-14')).toBe(1);
    });
    it('returns 1 when today is past the deadline', () => {
      expect(progress(oneoff({ deadline: '2026-06-10' }), '2026-06-14')).toBe(1);
    });
    it('stays in the left half (>=0.5) for a near-future deadline', () => {
      const p = progress(oneoff({ deadline: '2026-06-20' }), '2026-06-14');
      expect(p).toBeGreaterThanOrEqual(0.5);
      expect(p).toBeLessThan(1);
    });
  });

  describe('only urgent known', () => {
    it('returns 0.5 when today reaches the urgent date', () => {
      expect(progress(oneoff({ urgent: '2026-06-14' }), '2026-06-14')).toBe(0.5);
    });
    it('returns 0.5 when today is past the urgent date', () => {
      expect(progress(oneoff({ urgent: '2026-06-10' }), '2026-06-14')).toBe(0.5);
    });
    it('returns a value in [0, 0.5) for a future urgent date', () => {
      const p = progress(oneoff({ urgent: '2026-06-20' }), '2026-06-14')!;
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(0.5);
    });
  });

  describe('both urgent and deadline', () => {
    const task = oneoff({ urgent: '2026-06-10', deadline: '2026-06-20' });

    it('returns the right half when before urgent', () => {
      const p = progress(task, '2026-06-01')!;
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(0.5);
    });
    it('returns exactly 0.5 the moment today reaches urgent', () => {
      expect(progress(task, '2026-06-10')).toBe(0.5);
    });
    it('returns the left half when between urgent and deadline', () => {
      const p = progress(task, '2026-06-15')!;
      expect(p).toBeGreaterThan(0.5);
      expect(p).toBeLessThan(1);
      // halfway through the 10-day window
      expect(p).toBeCloseTo(0.75, 5);
    });
    it('returns 1 at the deadline', () => {
      expect(progress(task, '2026-06-20')).toBe(1);
    });
    it('returns 1 past the deadline', () => {
      expect(progress(task, '2026-07-01')).toBe(1);
    });
    it('clamps the right-half ease at the 30-day lookahead', () => {
      // a task urgent in 60 days should sit at 0, not negative
      const far = oneoff({ urgent: '2026-08-13', deadline: '2026-08-20' });
      expect(progress(far, '2026-06-14')).toBe(0);
    });
  });
});

// ---------- quadrantOf ----------

describe('quadrantOf', () => {
  const today = '2026-06-14';

  describe('one-off tasks', () => {
    it('important + urgent → do', () => {
      const t = oneoff({ baseImportance: 8, urgent: '2026-06-10', deadline: '2026-06-20' });
      expect(quadrantOf(t, today)).toBe('do');
    });
    it('important + not yet urgent → schedule', () => {
      const t = oneoff({ baseImportance: 8, urgent: '2026-06-20', deadline: '2026-06-30' });
      expect(quadrantOf(t, today)).toBe('schedule');
    });
    it('not important + urgent → delegate', () => {
      const t = oneoff({ baseImportance: 3, urgent: '2026-06-10', deadline: '2026-06-20' });
      expect(quadrantOf(t, today)).toBe('delegate');
    });
    it('not important + not urgent → drop', () => {
      const t = oneoff({ baseImportance: 3, urgent: '2026-06-20', deadline: '2026-06-30' });
      expect(quadrantOf(t, today)).toBe('drop');
    });
    it('undated tasks are never urgent', () => {
      const t = oneoff({ baseImportance: 8 });
      expect(quadrantOf(t, today)).toBe('schedule');
    });
  });

  describe('repeating tasks', () => {
    it('uses isUrgent for the side, not the deadline', () => {
      // deadline is in the past — would be "urgent" for a one-off task — but isUrgent
      // overrides. This is the whole point of the fixed-side model.
      const t = repeating({ baseImportance: 8, isUrgent: false, deadline: '2026-06-10' });
      expect(quadrantOf(t, today)).toBe('schedule');
    });
    it('importance creep can flip important-ness but never flips the side', () => {
      const t = repeating({ baseImportance: 5, missCount: 1, isUrgent: false });
      expect(quadrantOf(t, today)).toBe('schedule'); // 5+1=6 crosses threshold; side stays not-urgent

      const stillDrop = repeating({ baseImportance: 5, missCount: 0, isUrgent: false });
      expect(quadrantOf(stillDrop, today)).toBe('drop');
    });
    it('urgent side stays urgent regardless of how far the next occurrence is', () => {
      const t = repeating({ baseImportance: 3, isUrgent: true, deadline: '2026-12-31' });
      expect(quadrantOf(t, today)).toBe('delegate');
    });
  });
});

// ---------- progressToX ----------

describe('progressToX', () => {
  it('puts progress 0 at the right edge', () => {
    expect(progressToX(0, 100, 900)).toBe(900);
  });
  it('puts progress 1 at the left edge', () => {
    expect(progressToX(1, 100, 900)).toBe(100);
  });
  it('puts progress 0.5 at the midpoint', () => {
    expect(progressToX(0.5, 100, 900)).toBe(500);
  });
});

// ---------- spreadY ----------

describe('spreadY', () => {
  it('returns the preferred y when nothing is in the way', () => {
    expect(spreadY([], 500, 0, 600, 300)).toBe(300);
  });
  it('clamps to [top, bottom]', () => {
    expect(spreadY([], 500, 100, 200, 50)).toBe(100);
    expect(spreadY([], 500, 100, 200, 500)).toBe(200);
  });
  it('nudges off the preferred when a near neighbor exists', () => {
    const y = spreadY([{ x: 500, y: 300 }], 500, 0, 600, 300);
    expect(y).not.toBe(300);
    expect(Math.abs(y - 300)).toBeGreaterThanOrEqual(16);
  });
  it('does not nudge if the conflict is far enough away on x', () => {
    expect(spreadY([{ x: 100, y: 300 }], 500, 0, 600, 300)).toBe(300);
  });
});

// ---------- sweepRepeatingTask ----------

describe('sweepRepeatingTask', () => {
  // A stub that walks daily — enough to exercise the loop without rrule.js
  const dailyNext = (_rrule: string, _dtstart: string, after: string) => addDays(after, 1);

  it('does not shift when the task is done', () => {
    const t = repeating({ done: true, deadline: '2026-06-01' });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.didShift).toBe(false);
    expect(r.task).toBe(t);
  });

  it('does not shift when deadline is in the future', () => {
    const t = repeating({ deadline: '2026-06-20' });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.didShift).toBe(false);
  });

  it('does not shift when deadline is exactly today', () => {
    const t = repeating({ deadline: '2026-06-14' });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.didShift).toBe(false);
  });

  it('increments missCount once per skipped occurrence', () => {
    const t = repeating({ deadline: '2026-06-10', missCount: 0 });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.didShift).toBe(true);
    expect(r.task.missCount).toBe(4); // skipped 06-10, 06-11, 06-12, 06-13
    expect(r.task.deadline).toBe('2026-06-14');
  });

  it('preserves existing missCount and adds to it', () => {
    const t = repeating({ deadline: '2026-06-13', missCount: 7 });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.task.missCount).toBe(8);
  });

  it('lets missCount grow past IMPORTANCE_MAX (display cap is separate)', () => {
    const t = repeating({ deadline: '2026-01-01', missCount: 0 });
    const r = sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(r.task.missCount).toBeGreaterThan(IMPORTANCE_MAX);
    expect(displayImportance(r.task)).toBe(IMPORTANCE_MAX);
  });

  it('does not mutate the input task', () => {
    const t = repeating({ deadline: '2026-06-10', missCount: 2 });
    sweepRepeatingTask(t, '2026-06-14', dailyNext);
    expect(t.deadline).toBe('2026-06-10');
    expect(t.missCount).toBe(2);
  });
});
