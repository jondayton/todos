# Drift — Next.js port plan

## Goals

Port `reference/eisenhower.html` to a hosted single-user Next.js app on Vercel, redesigned visually, with one substantive new feature: **repeating tasks with neglect-driven importance creep**.

The product premise is unchanged: a task's quadrant is a function of today's date, not a manual label. Tasks drift left as their `urgent` date passes and their `deadline` approaches.

## Code-quality posture

Readability is treated as a top-level priority on the same footing as correctness, not as a tiebreaker. Concretely:

- **Discriminated unions over optional fields.** At the TypeScript layer, `Task` is `OneoffTask | RepeatingTask`; the compiler refuses to let a reader confuse the two kinds. The DB has nullable columns enforced by a check constraint, but nothing downstream of the row-mapper ever sees `null` for a field that doesn't apply.
- **Pure, named functions for domain logic.** `progress`, `quadrantOf`, `displayImportance`, `sweepRepeatingTask`, `nextOccurrenceAfter` all live in `lib/drift.ts` with explicit input/output types. No clever inline expressions; if a thing has a name in the product, it has a function in the code.
- **Library choices favor primitive-shaped APIs.** Drizzle (reads like SQL) over Prisma. Plain Server Actions over tRPC. shadcn/ui (you own the code) over headless-with-recipes libraries.
- **Comments for non-obvious WHYs.** Domain invariants (`is_urgent` never changes after creation), prototype references (the magic constant `30*DAY` in `progress` is the lookahead window), and reasoning around edge cases warrant a one-line comment. No commentary on what well-named code already says.
- **One mode per feature.** No "preset mode + escape hatch" bifurcation in the codebase. The recurrence editor uses a fixed vocabulary; if that vocabulary needs to grow, it grows in one place.

## Scope

**In scope (v1)**

- Auth (single user via Clerk).
- CRUD on tasks: create, edit, toggle done, delete.
- List view and matrix view, redesigned.
- Repeating tasks (RRULE-driven), with auto-shift on missed deadlines and importance creep.
- Cross-device sync (server-canonical) with a localStorage read cache so re-opens are instant.

**Explicitly out of scope (v1)**

- Importing existing prototype data — start fresh.
- Notifications / email / push.
- Sharing, collaboration, multi-user accounts.
- Sub-tasks, notes, tags.
- Mobile-native client (responsive web only).

## Stack

| Layer            | Choice                                      |
| ---------------- | ------------------------------------------- |
| Framework        | Next.js App Router + TypeScript             |
| Styling          | Tailwind CSS                                |
| UI primitives    | shadcn/ui                                   |
| Auth             | Clerk (Vercel Marketplace)                  |
| Database         | Neon Postgres (Vercel Marketplace)          |
| ORM              | Drizzle (with `drizzle-kit` for migrations) |
| Mutations        | Server Actions + React `useOptimistic`      |
| Recurrence       | `rrule.js`                                  |
| Date math        | `date-fns` (calendar-date helpers)          |
| Hosting          | Vercel                                      |

## Data model

One-off and repeating tasks are meaningfully different shapes: their `urgent` axis means different things. One-off tasks have an `urgent` date that drives drift. Repeating tasks have a fixed `is_urgent` side they live on — they don't drift, they only creep upward in importance when neglected.

Single table with a `kind` discriminator:

```ts
// users managed by Clerk; ownership keyed by Clerk userId (string)

tasks {
  id              uuid pk
  user_id         text  not null
  kind            text  not null   // 'oneoff' | 'repeating'
  title           text  not null

  base_importance int   not null   // 1-10, user-set
  miss_count      int   not null default 0
  done            bool  not null default false

  deadline        date  null       // both kinds: the date that drives miss-detection
                                   //   one-off:  user-chosen
                                   //   repeating: next RRULE occurrence (recomputed on shift)

  // one-off only
  urgent          date  null       // the date this becomes urgent

  // repeating only
  is_urgent       bool  null       // fixed side on the matrix; set in the recurrence modal
  rrule           text  null       // RFC 5545
  rrule_dtstart   date  null       // anchor for the rrule

  scatter         real  not null   // 0..1, stable seed for matrix jitter
  created_at      timestamptz default now()
  updated_at      timestamptz default now()
}
```

A check constraint enforces the discriminator: `kind='oneoff'` requires `urgent`/`deadline` populated and `is_urgent`/`rrule`/`rrule_dtstart` null, and vice versa.

**TypeScript shape (what the rest of the code sees)**

The row mapper translates the polymorphic table into a discriminated union. Nothing above `lib/db` ever inspects `null` fields:

```ts
type Task = OneoffTask | RepeatingTask;

type OneoffTask = {
  kind: 'oneoff';
  id: string;
  title: string;
  baseImportance: number;
  missCount: number;
  done: boolean;
  urgent: string;        // YYYY-MM-DD
  deadline: string;      // YYYY-MM-DD
  scatter: number;
};

type RepeatingTask = {
  kind: 'repeating';
  id: string;
  title: string;
  baseImportance: number;
  missCount: number;
  done: boolean;
  isUrgent: boolean;
  rrule: string;
  rruleDtstart: string;  // YYYY-MM-DD
  deadline: string;      // YYYY-MM-DD, next occurrence
  scatter: number;
};
```

**Derived fields (never stored)**

- `display_importance = min(base_importance + miss_count, 10)` — what the UI shows and what `quadrantOf` reads.
- `progress(t, today)` — same formula as the prototype, lifted into `lib/drift.ts`.
- `quadrantOf(t, today)` — uses `display_importance`.

**Date semantics**

- All dates stored as Postgres `date` (no time, no zone), exposed as `YYYY-MM-DD` strings via Drizzle's `mode: 'string'`.
- "Today" is always the user's local midnight, computed in the client. Server actions that need to know "today" read it from a `tz` cookie set on first client load (`Intl.DateTimeFormat().resolvedOptions().timeZone`).

## Sync & rendering model

- **Source of truth**: Postgres. Every mutation hits the server via a Server Action.
- **Client cache**: `localStorage` holds the most recent task list under `drift:tasks:cache:v1` so re-opens render instantly. Replaced wholesale after each successful server fetch.
- **Optimistic UI**: `useOptimistic` applies the mutation locally before the action returns; rollback on error.
- **Offline behavior**: reads work (from cache); writes show a "you're offline" toast and fail. No queueing.
- **Re-render at local midnight**: a lightweight `visibilitychange` + `setInterval` watcher bumps a `today` state; both views recompute. Avoids the prototype's stale-overnight bug.

## Repeating tasks

### Vocabulary

Full RFC 5545 RRULE under the hood, parsed/expanded with `rrule.js`. The recurrence-editor UI lives in a **separate modal**, opened from the composer or edit dialog. The UI offers a fixed vocabulary of patterns (Daily, Weekly on selected days, Monthly on day-of-month, Yearly), all of which the editor renders to a canonical RRULE. There is **no raw-RRULE escape hatch** in v1 — if the vocabulary needs to grow, the editor grows. Readers shouldn't have to learn two recurrence dialects.

### Quadrant model on a repeating task

Repeating tasks **do not drift** across the matrix. Their quadrant is a property of the task itself: `is_urgent` (a fixed boolean toggled in the recurrence modal) determines which side of the matrix they live on, and `display_importance` determines top vs bottom. The side never changes mid-cycle. The only way a repeating task crosses a quadrant boundary is by `miss_count` pushing `display_importance` past the 6-threshold — and that crossing keeps them on the same urgent/not-urgent side.

- `rrule` governs `deadline` (the next occurrence). `deadline` exists solely for miss detection — it does not affect matrix position.
- `is_urgent` determines the urgent/not-urgent side of the matrix.
- An urgent-flagged repeating task is rendered on the urgent side **at all times**, including the days between occurrences. No dimming, no shrinking, no hiding. Repeating tasks are stable anchors; the user sees their habits as a constant presence.
- One-off tasks behave as before: their `urgent` date is a real date and they drift left as it passes.

### Matrix x-position

- **One-off**: `x = progressToX(progress(t, today))` — drifts. Same formula as the prototype.
- **Repeating**: `x = fixed position inside the half determined by is_urgent`, jittered by `scatter`. Stable across renders; doesn't drift with time. Repeating tasks are visual anchors; one-off tasks are the things that move.

### Completion model: shift forward, one row

Marking a repeating task done:

1. Compute next RRULE occurrence after `deadline`.
2. Set `deadline := next_occurrence`.
3. `done := false`, `miss_count := 0`.

`is_urgent` is untouched — it's a property of the task, not of the current occurrence.

There is no per-occurrence history. One task = one row, always pointing at the next occurrence.

### Miss detection & importance creep

The server-side sweep runs **on every read** (idempotent, inside the Server Action that returns tasks). The sweep is a pure function — `sweepRepeatingTask(task, today) -> { task, didShift }` — exported from `lib/drift.ts` and called by both the read path and any future cron job. Pure-function form means it's trivially testable with a synthetic `today`:

```ts
function sweepRepeatingTask(task: RepeatingTask, today: string): {
  task: RepeatingTask;
  didShift: boolean;
} {
  if (task.done || task.deadline >= today) return { task, didShift: false };

  let { deadline, missCount } = task;
  while (deadline < today) {
    missCount += 1;
    deadline = nextOccurrenceAfter(task.rrule, task.rruleDtstart, deadline);
  }
  return { task: { ...task, deadline, missCount }, didShift: true };
}
```

Notes:

- `miss_count` is uncapped in storage; `display_importance` is capped at 10. This preserves the "most neglected" signal for sorting and future features.
- `miss_count` resets to 0 on completion.
- If the user edits `base_importance` manually, `miss_count` is not reset — base and miss are independent.
- Because the side (`is_urgent`) is fixed, importance creep can only move a repeating task vertically: Drop → Schedule, or Delegate → Do Now. It never flips sides. That's the whole point.
- One-off tasks never auto-shift. They remain overdue with the prototype's existing "overdue" treatment.

### UI in list / matrix

Repeating tasks render identically to one-off tasks in both views. No badge, no different border. Recurrence is only visible in the edit modal.

## Visual design

Fresh redesign, not a port of the prototype's look. The prototype's identity (warm-dark palette, IBM Plex Mono micro-labels, hand-tuned colors per quadrant) is reference-only. shadcn/ui provides primitives; the theme is custom and intentionally distinct.

Things to keep regardless of redesign:

- The four-quadrant grouping with clear labels (Do now / Schedule / Delegate / Drop).
- The matrix's left-to-right time axis with "out of time" on the left.
- The dot-with-trail metaphor or a thoughtful replacement that preserves "this task is sliding left."

Things to fix during the redesign:

- Accessible contrast on the four quadrant colors.
- Real focus states on every interactive element.
- Keyboard support for the composer (Enter to add already works; Esc to clear).

## File layout

```
app/
  layout.tsx                   // server, shell + ClerkProvider
  page.tsx                     // server, fetches tasks, sweeps, passes to client
  sign-in/[[...sign-in]]/page.tsx
  sign-up/[[...sign-up]]/page.tsx
  api/
    tz/route.ts                // optional: explicit endpoint for setting tz cookie
components/
  composer.tsx                 // client
  list-view.tsx                // client
  matrix-view.tsx              // client, SVG (no chart lib)
  task-edit-dialog.tsx         // client, shadcn Dialog
  recurrence-modal.tsx         // client, shadcn Dialog, rrule editor
  ui/                          // shadcn-generated primitives
lib/
  drift.ts                     // pure: progress, quadrantOf, sweep, importance helpers
  rrule.ts                     // thin wrapper over rrule.js
  utils.ts                     // shadcn cn() helper
  db/
    schema.ts                  // Drizzle schema
    index.ts                   // db client
  actions/
    tasks.ts                   // Server Actions: create/update/toggle/delete
  cache.ts                     // localStorage read-cache helpers
proxy.ts                       // Clerk auth proxy (was `middleware.ts` pre-Next 16)
```

`lib/drift.ts` stays dependency-free (no React, no Drizzle) so it can be unit-tested without spinning up the framework. The matrix's `progress`, `quadrantOf`, and `spreadY` functions from the prototype move here verbatim, retyped.

## Build order

Each step is independently shippable; nothing is wired to the user until step 7.

1. **Scaffold.** `create-next-app`, Tailwind, shadcn init, ESLint, Prettier, basic CI (typecheck + lint).
2. **Lift the core.** Port `progress`, `quadrantOf`, `spreadY`, date helpers into `lib/drift.ts` as TypeScript. Unit tests for each (Vitest). No UI yet.
3. **Auth.** Wire Clerk via Vercel Marketplace. Gated `/` page; landing/sign-in untouched defaults.
4. **DB.** Provision Neon via Marketplace. Drizzle schema + first migration. Local dev with `drizzle-kit push`.
5. **CRUD without recurrence.** Server Actions for create/update/toggle/delete. Composer, list view, edit dialog. `useOptimistic` for mutations. localStorage read cache. **Strict prototype parity at this stage** (minus the visual redesign — design refinement happens in step 8).
6. **Matrix view.** Hand-rolled SVG component reading from the same task state. Tooltips via shadcn.
7. **Repeating tasks.** Recurrence editor modal, `rrule.js` integration, sweep logic on read, `miss_count` + `display_importance`, completion → shift forward. Tests for the sweep with synthetic clocks.
8. **Redesign pass.** Move from "looks like an unstyled shadcn app" to the intended visual identity. Iterate in the browser.
9. **Polish.** Midnight re-render watcher, offline toast, keyboard niceties, empty states.
10. **Deploy.** Vercel project linked, env vars (Clerk, Neon, `DATABASE_URL`) flowing via Marketplace auto-provisioning.

## Open questions to revisit before / during build

- **Testing depth.** Decided in light of the readability priority: Vitest unit tests are required for every pure function in `lib/drift.ts` (`progress`, `quadrantOf`, `displayImportance`, `sweepRepeatingTask`, `nextOccurrenceAfter`). Tests double as readable specs for the domain logic. One Playwright happy-path is nice-to-have but not blocking.
- **Recurrence editor fidelity.** v1 vocabulary: Daily, Weekly (with day-of-week multi-select), Monthly on day-of-month, Yearly. No raw RRULE input. Anything outside this vocabulary is a future iteration on the editor itself.
- **Importance creep cap behavior.** Decided: uncapped in storage, capped at 10 in display. Watch for surprises — e.g. a task pinned at display=10 for weeks with no visible feedback about how neglected it really is. May want a "you've missed this 14 times" affordance later.
- **Edit semantics on a repeating task.** If you change `rrule` on a task that's already shifted forward, do we re-anchor on today, on `rrule_dtstart`, or leave the current `deadline` and apply going forward? Defer until first concrete edit case.
