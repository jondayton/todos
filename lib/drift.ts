// Domain logic for Drift.
//
// All functions in this module are pure: no React, no Drizzle, no Date.now().
// "Today" is always passed in as an ISO date string so behavior is deterministic
// and testable with a synthetic clock.

export type IsoDate = string; // 'YYYY-MM-DD' in the user's local calendar

export type OneoffTask = {
  kind: 'oneoff';
  id: string;
  title: string;
  baseImportance: number; // 1..10, user-set
  missCount: number; // always 0 for one-off tasks; present for shape uniformity
  done: boolean;
  urgent: IsoDate | null;
  deadline: IsoDate | null;
  scatter: number; // 0..1, stable seed for matrix jitter
  tags: string[]; // normalized (lowercased, deduped) free-form labels
  // For a done one-off that is a completion snapshot of a repeating task,
  // points back to the source repeating task's id. Null for plain one-offs.
  completionOf: string | null;
};

export type RepeatingTask = {
  kind: 'repeating';
  id: string;
  title: string;
  baseImportance: number; // 1..10, user-set
  missCount: number; // monotonically increases via sweepRepeatingTask, resets to 0 on completion
  done: boolean;
  isUrgent: boolean; // fixed side of the matrix; chosen at creation, never derived from dates
  rrule: string; // RFC 5545
  rruleDtstart: IsoDate;
  deadline: IsoDate; // next-occurrence deadline; recomputed on shift
  scatter: number;
  tags: string[]; // normalized (lowercased, deduped) free-form labels
};

export type Task = OneoffTask | RepeatingTask;

export type Quadrant = 'do' | 'schedule' | 'delegate' | 'drop';

export const QUADRANTS: readonly Quadrant[] = ['do', 'schedule', 'delegate', 'drop'] as const;

export const QUADRANT_META: Record<Quadrant, { label: string; meta: string }> = {
  do: { label: 'Do now', meta: 'important · urgent' },
  schedule: { label: 'Schedule', meta: 'important · not yet urgent' },
  delegate: { label: 'Delegate', meta: 'urgent · not important' },
  drop: { label: 'Drop / later', meta: 'neither' },
};

export const IMPORTANCE_THRESHOLD = 6; // imp >= threshold is "important"
export const IMPORTANCE_MAX = 10;
const LOOKAHEAD_DAYS = 30; // prototype's window for easing in from the right half

// ---------- date helpers ----------

export function todayIso(now: Date = new Date()): IsoDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIso(date: IsoDate): { year: number; month: number; day: number } {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day };
}

// Inclusive day count from `from` to `to`. Negative if `to` is before `from`.
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const a = parseIso(from);
  const b = parseIso(to);
  // UTC arithmetic to dodge DST. We're treating both inputs as calendar dates.
  const ta = Date.UTC(a.year, a.month - 1, a.day);
  const tb = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((tb - ta) / 86_400_000);
}

export function addDays(date: IsoDate, delta: number): IsoDate {
  const { year, month, day } = parseIso(date);
  const t = new Date(Date.UTC(year, month - 1, day + delta));
  const y = t.getUTCFullYear();
  const m = String(t.getUTCMonth() + 1).padStart(2, '0');
  const d = String(t.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// "Jun 14" — month + day, no year. Matches the prototype's fmt().
export function formatShort(date: IsoDate): string {
  const { year, month, day } = parseIso(date);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

// "tomorrow", "in 3d", "2d ago" — matches the prototype's relWord().
export function relativeWord(date: IsoDate, today: IsoDate): string {
  const n = daysBetween(today, date);
  if (n < 0) return `${Math.abs(n)}d ago`;
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n}d`;
}

// ---------- derived state ----------

// Capped at IMPORTANCE_MAX for display, even though miss_count can grow unbounded
// in storage. The display cap is the whole point of the (display vs base) split.
export function displayImportance(task: Task): number {
  return Math.min(task.baseImportance + task.missCount, IMPORTANCE_MAX);
}

// Horizontal "out of time" progress for a one-off task.
//   0   = far right (plenty of time)
//   0.5 = the moment it becomes urgent
//   1   = at or past deadline (pinned far left)
// Returns null for tasks with neither date — the caller scatters them.
//
// Mirrors the prototype's progress() formula. The 30-day lookahead is the window
// over which a task eases in from the right edge before its urgent date arrives.
export function progress(task: OneoffTask, today: IsoDate): number | null {
  const { urgent, deadline } = task;
  if (urgent == null && deadline == null) return null;

  if (urgent == null) {
    // only deadline known: behave as if urgent === deadline
    const d = daysBetween(today, deadline!);
    if (d <= 0) return 1;
    return Math.max(0.5, 1 - (d / LOOKAHEAD_DAYS) * 0.5);
  }
  if (deadline == null) {
    // only urgent known: never crosses into the left half on its own
    const u = daysBetween(today, urgent);
    if (u <= 0) return 0.5;
    return Math.max(0, 0.5 - (u / LOOKAHEAD_DAYS) * 0.5);
  }

  const u = daysBetween(today, urgent); // >0 = urgent in future, <0 = urgent passed
  if (u >= 0) {
    // before urgent: ease through the right half toward the middle
    const frac = Math.min(u / LOOKAHEAD_DAYS, 1);
    return 0.5 * (1 - frac);
  }
  const d = daysBetween(today, deadline);
  if (d <= 0) return 1; // at or past deadline
  // between urgent and deadline: linear walk through the left half
  const span = Math.max(daysBetween(urgent, deadline), 1);
  const elapsed = -u; // days since urgent passed
  return 0.5 + 0.5 * (elapsed / span);
}

export function quadrantOf(task: Task, today: IsoDate): Quadrant {
  const important = displayImportance(task) >= IMPORTANCE_THRESHOLD;
  const urgent =
    task.kind === 'repeating'
      ? task.isUrgent
      : (progress(task, today) ?? 0) >= 0.5;
  if (important && urgent) return 'do';
  if (important && !urgent) return 'schedule';
  if (!important && urgent) return 'delegate';
  return 'drop';
}

// Maps a 0..1 progress value to a horizontal pixel position on the matrix.
// progress 0 → right edge, progress 1 → left edge.
export function progressToX(progress: number, left: number, right: number): number {
  return right - progress * (right - left);
}

// ---------- matrix helpers ----------

type Placed = { x: number; y: number };

// Pick a Y position for a new dot at `x`, preferring `preferY` but nudging up/down
// to avoid overlapping any dot in `placed`. Returns the start position if no slot
// within ±8 steps works. Mirrors the prototype's spreadY().
export function spreadY(
  placed: readonly Placed[],
  x: number,
  top: number,
  bottom: number,
  preferY: number,
): number {
  const clamp = (v: number) => Math.min(Math.max(v, top), bottom);
  const start = clamp(preferY);
  const candidates: number[] = [start];
  for (let k = 1; k <= 8; k++) {
    candidates.push(start + k * 16);
    candidates.push(start - k * 16);
  }
  for (const yc of candidates) {
    const y = clamp(yc);
    if (!placed.some((p) => Math.abs(p.x - x) < 32 && Math.abs(p.y - y) < 22)) return y;
  }
  return start;
}

// ---------- repeating-task sweep ----------

// Lazy sweep: when called with a `today` past the task's deadline, walks the RRULE
// forward one occurrence at a time, accumulating one missCount per skipped
// occurrence, until deadline is in the future again.
//
// `nextOccurrenceAfter` is injected so this module stays free of rrule.js (we
// install that in step 7 and wire up the real implementation in lib/rrule.ts).
export function sweepRepeatingTask(
  task: RepeatingTask,
  today: IsoDate,
  nextOccurrenceAfter: (rrule: string, dtstart: IsoDate, after: IsoDate) => IsoDate,
): { task: RepeatingTask; didShift: boolean } {
  if (task.done || task.deadline >= today) return { task, didShift: false };

  let { deadline, missCount } = task;
  while (deadline < today) {
    missCount += 1;
    deadline = nextOccurrenceAfter(task.rrule, task.rruleDtstart, deadline);
  }
  return { task: { ...task, deadline, missCount }, didShift: true };
}
