import type { InferSelectModel } from 'drizzle-orm';
import type { Task } from '../drift';
import type { tasks } from './schema';

type TaskRow = InferSelectModel<typeof tasks>;

// Turn a raw DB row into the discriminated Task union from lib/drift. The
// check constraints in lib/db/schema.ts guarantee that kind-specific columns
// are populated correctly, so the non-null assertions here are sound.
export function rowToTask(row: TaskRow): Task {
  if (row.kind === 'oneoff') {
    return {
      kind: 'oneoff',
      id: row.id,
      title: row.title,
      baseImportance: row.baseImportance,
      missCount: row.missCount,
      done: row.done,
      urgent: row.urgent,
      deadline: row.deadline,
      scatter: row.scatter,
      tags: row.tags ?? [],
      completionOf: row.completionOf,
    };
  }
  return {
    kind: 'repeating',
    id: row.id,
    title: row.title,
    baseImportance: row.baseImportance,
    missCount: row.missCount,
    done: row.done,
    isUrgent: row.isUrgent!,
    rrule: row.rrule!,
    rruleDtstart: row.rruleDtstart!,
    deadline: row.deadline!,
    scatter: row.scatter,
    tags: row.tags ?? [],
  };
}
