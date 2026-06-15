'use server';

import { auth } from '@clerk/nextjs/server';
import { and, asc, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tasks } from '@/lib/db/schema';
import { rowToTask } from '@/lib/db/tasks';
import { type Task, sweepRepeatingTask, todayIso } from '@/lib/drift';
import { nextOccurrenceAfter } from '@/lib/rrule';
import { normalizeTags } from '@/lib/tags';

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new Error('Not authenticated');
  return userId;
}

export async function getTasks(): Promise<Task[]> {
  const userId = await requireUserId();
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(asc(tasks.createdAt));

  // Lazy sweep: any repeating task whose deadline has passed gets advanced and
  // accrues miss_count per skipped occurrence. Pure logic lives in lib/drift;
  // we just persist the shifts.
  const today = todayIso();
  const swept: Task[] = [];
  for (const row of rows) {
    const task = rowToTask(row);
    if (task.kind !== 'repeating') {
      swept.push(task);
      continue;
    }
    const result = sweepRepeatingTask(task, today, nextOccurrenceAfter);
    if (result.didShift) {
      await db
        .update(tasks)
        .set({
          deadline: result.task.deadline,
          missCount: result.task.missCount,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, task.id));
    }
    swept.push(result.task);
  }
  return swept;
}

export async function createOneoffTask(input: {
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
  tags: string[];
}): Promise<Task[]> {
  const userId = await requireUserId();
  await db.insert(tasks).values({
    userId,
    kind: 'oneoff',
    title: input.title.trim(),
    baseImportance: clampImportance(input.baseImportance),
    urgent: input.urgent,
    deadline: input.deadline,
    scatter: Math.random(),
    tags: normalizeTags(input.tags),
  });
  return getTasks();
}

export async function editOneoffTask(input: {
  id: string;
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
  tags: string[];
}): Promise<Task[]> {
  const userId = await requireUserId();
  await db
    .update(tasks)
    .set({
      title: input.title.trim(),
      urgent: input.urgent,
      deadline: input.deadline,
      baseImportance: clampImportance(input.baseImportance),
      tags: normalizeTags(input.tags),
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.userId, userId), eq(tasks.id, input.id), eq(tasks.kind, 'oneoff')));
  return getTasks();
}

export async function createRepeatingTask(input: {
  title: string;
  isUrgent: boolean;
  rrule: string;
  rruleDtstart: string;
  baseImportance: number;
  tags: string[];
}): Promise<Task[]> {
  const userId = await requireUserId();
  await db.insert(tasks).values({
    userId,
    kind: 'repeating',
    title: input.title.trim(),
    baseImportance: clampImportance(input.baseImportance),
    isUrgent: input.isUrgent,
    rrule: input.rrule,
    rruleDtstart: input.rruleDtstart,
    // First occurrence's deadline is the dtstart itself. The sweep on next
    // read will advance this if dtstart is already in the past.
    deadline: input.rruleDtstart,
    scatter: Math.random(),
    tags: normalizeTags(input.tags),
  });
  return getTasks();
}

export async function editRepeatingTask(input: {
  id: string;
  title: string;
  isUrgent: boolean;
  rrule: string;
  rruleDtstart: string;
  baseImportance: number;
  tags: string[];
}): Promise<Task[]> {
  const userId = await requireUserId();
  // We leave `deadline` alone — if the user changes the cadence we want the
  // current next-deadline to stand; the sweep will reconcile if needed.
  await db
    .update(tasks)
    .set({
      title: input.title.trim(),
      isUrgent: input.isUrgent,
      rrule: input.rrule,
      rruleDtstart: input.rruleDtstart,
      baseImportance: clampImportance(input.baseImportance),
      tags: normalizeTags(input.tags),
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.userId, userId), eq(tasks.id, input.id), eq(tasks.kind, 'repeating')));
  return getTasks();
}

export async function completeRepeating(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  const row = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.id, id), eq(tasks.kind, 'repeating')))
    .limit(1);
  if (row.length === 0) throw new Error('Repeating task not found');
  const task = rowToTask(row[0]);
  if (task.kind !== 'repeating') throw new Error('Not a repeating task');

  // Snapshot the just-completed occurrence as a done one-off so the user sees
  // a record in the list. completionOf points back to the source so unchecking
  // can roll the source's deadline back.
  await db.insert(tasks).values({
    userId,
    kind: 'oneoff',
    title: task.title,
    baseImportance: task.baseImportance,
    done: true,
    deadline: task.deadline,
    urgent: null,
    scatter: Math.random(),
    completionOf: task.id,
    tags: task.tags,
  });

  const nextDeadline = nextOccurrenceAfter(task.rrule, task.rruleDtstart, task.deadline);
  await db
    .update(tasks)
    .set({
      deadline: nextDeadline,
      missCount: 0,
      done: false,
      updatedAt: new Date(),
    })
    .where(eq(tasks.id, id));
  return getTasks();
}

export async function toggleDone(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  // Only flips done for one-off tasks. Repeating tasks use completeRepeating
  // because they shift-forward rather than toggle.
  await db
    .update(tasks)
    .set({ done: sql`NOT ${tasks.done}`, updatedAt: new Date() })
    .where(and(eq(tasks.userId, userId), eq(tasks.id, id), eq(tasks.kind, 'oneoff')));
  return getTasks();
}

// Undo a completion snapshot. If this is the latest snapshot for its source
// repeating task, also roll the source's deadline back to the snapshot's
// deadline (and reset miss_count). For older snapshots — rolling back would
// invalidate intervening completions — just delete the historical record.
export async function uncompleteSnapshot(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  const rows = await db
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.id, id),
        eq(tasks.kind, 'oneoff'),
        eq(tasks.done, true),
        isNotNull(tasks.completionOf),
      ),
    )
    .limit(1);
  if (rows.length === 0) throw new Error('Not a completion snapshot');
  const snapshot = rows[0];
  const sourceId = snapshot.completionOf;
  const snapshotDeadline = snapshot.deadline;
  if (!sourceId || !snapshotDeadline) throw new Error('Malformed snapshot');

  // Is this the latest snapshot for the source?
  const newer = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.completionOf, sourceId),
        gt(tasks.deadline, snapshotDeadline),
      ),
    )
    .orderBy(desc(tasks.deadline))
    .limit(1);

  await db.delete(tasks).where(eq(tasks.id, id));

  if (newer.length === 0) {
    // This was the latest — roll the source back to the just-undone deadline.
    await db
      .update(tasks)
      .set({
        deadline: snapshotDeadline,
        missCount: 0,
        done: false,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.userId, userId), eq(tasks.id, sourceId)));
  }

  return getTasks();
}

export async function deleteTask(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  await db.delete(tasks).where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
  return getTasks();
}

function clampImportance(n: number): number {
  return Math.max(1, Math.min(10, Math.round(n)));
}
