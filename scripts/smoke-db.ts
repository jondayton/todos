// Round-trip smoke test for the tasks schema. Inserts a one-off and a
// repeating task, reads them back, runs them through the row mapper, and
// asserts the discriminated Task union shapes match what lib/drift expects.
// Cleans up after itself. Run with `npm run db:smoke`.

import { eq } from 'drizzle-orm';
import { db } from '../lib/db';
import { tasks } from '../lib/db/schema';
import { rowToTask } from '../lib/db/tasks';

const SMOKE_USER = '__smoke_test__';

async function main() {
  // Make sure we don't collide with a previous run.
  await db.delete(tasks).where(eq(tasks.userId, SMOKE_USER));

  const [oneoffRow] = await db
    .insert(tasks)
    .values({
      userId: SMOKE_USER,
      kind: 'oneoff',
      title: 'Smoke: one-off',
      baseImportance: 7,
      urgent: '2026-06-20',
      deadline: '2026-06-30',
      scatter: 0.42,
    })
    .returning();

  const [repeatingRow] = await db
    .insert(tasks)
    .values({
      userId: SMOKE_USER,
      kind: 'repeating',
      title: 'Smoke: repeating',
      baseImportance: 4,
      isUrgent: true,
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      rruleDtstart: '2026-06-01',
      deadline: '2026-06-22',
      scatter: 0.13,
    })
    .returning();

  const oneoff = rowToTask(oneoffRow);
  const repeating = rowToTask(repeatingRow);

  assert(oneoff.kind === 'oneoff', 'one-off kind');
  assert(oneoff.urgent === '2026-06-20', 'urgent date as string');
  assert(oneoff.deadline === '2026-06-30', 'deadline date as string');
  assert(oneoff.baseImportance === 7, 'baseImportance');
  assert(oneoff.missCount === 0, 'missCount defaults to 0');
  assert(oneoff.done === false, 'done defaults to false');

  assert(repeating.kind === 'repeating', 'repeating kind');
  assert(repeating.isUrgent === true, 'isUrgent');
  assert(repeating.rrule === 'FREQ=WEEKLY;BYDAY=MO', 'rrule');
  assert(repeating.rruleDtstart === '2026-06-01', 'rruleDtstart');
  assert(repeating.deadline === '2026-06-22', 'deadline');

  // Verify the repeating-shape check constraint by trying to insert a bad row.
  let constraintEnforced = false;
  try {
    await db.insert(tasks).values({
      userId: SMOKE_USER,
      kind: 'repeating',
      title: 'Smoke: bad repeating (missing rrule)',
      baseImportance: 5,
      isUrgent: false,
      // rrule deliberately omitted -> should violate repeating_shape
      rruleDtstart: '2026-06-01',
      deadline: '2026-06-22',
      scatter: 0.5,
    });
  } catch (err) {
    // Drizzle wraps the original Postgres error in `cause`; the human-readable
    // check-constraint name lives there, not in `.message`.
    const message = err instanceof Error ? err.message : String(err);
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : '';
    constraintEnforced = /repeating_shape|check constraint/i.test(`${message} ${cause}`);
  }
  assert(constraintEnforced, 'repeating_shape check constraint rejects malformed rows');

  // Clean up.
  await db.delete(tasks).where(eq(tasks.userId, SMOKE_USER));

  console.log('✓ db round-trip OK');
}

function assert(condition: boolean, label: string): asserts condition {
  if (!condition) {
    console.error(`✗ ${label}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
