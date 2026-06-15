import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  integer,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

// Single polymorphic tasks table with a `kind` discriminator. Nullability of
// the kind-specific columns is enforced by check constraints below; the row
// mapper in lib/db/tasks.ts turns rows into the safer Task discriminated union
// before anything else touches them.
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['oneoff', 'repeating'] }).notNull(),
    title: text('title').notNull(),

    baseImportance: integer('base_importance').notNull(),
    missCount: integer('miss_count').notNull().default(0),
    done: boolean('done').notNull().default(false),

    // shared
    deadline: date('deadline', { mode: 'string' }),

    // one-off only
    urgent: date('urgent', { mode: 'string' }),

    // repeating only
    isUrgent: boolean('is_urgent'),
    rrule: text('rrule'),
    rruleDtstart: date('rrule_dtstart', { mode: 'string' }),

    // For a done one-off that is a completion snapshot of a repeating task:
    // points back to the source row so unchecking can roll the source back.
    // Null for everything else.
    completionOf: uuid('completion_of'),

    scatter: real('scatter').notNull(),
    tags: text('tags').array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // one-off rows must not carry any repeating-only fields
    check(
      'oneoff_shape',
      sql`${t.kind} <> 'oneoff' OR (
        ${t.isUrgent} IS NULL
        AND ${t.rrule} IS NULL
        AND ${t.rruleDtstart} IS NULL
      )`,
    ),
    // repeating rows must carry every repeating-only field, plus deadline
    check(
      'repeating_shape',
      sql`${t.kind} <> 'repeating' OR (
        ${t.isUrgent} IS NOT NULL
        AND ${t.rrule} IS NOT NULL
        AND ${t.rruleDtstart} IS NOT NULL
        AND ${t.deadline} IS NOT NULL
      )`,
    ),
    check('base_importance_range', sql`${t.baseImportance} BETWEEN 1 AND 10`),
    check('miss_count_nonneg', sql`${t.missCount} >= 0`),
    check('scatter_range', sql`${t.scatter} >= 0 AND ${t.scatter} <= 1`),
  ],
);
