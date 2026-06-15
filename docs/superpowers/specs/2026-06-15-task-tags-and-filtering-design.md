# Multi-tagging and filtering for tasks — design

**Date:** 2026-06-15
**Status:** Approved (pending spec review)

## Goal

Let a user attach multiple free-form tags to any task and filter both the List
and Matrix views by tag. Tags are an orthogonal, manually-set dimension; they do
**not** influence the date-derived quadrant logic (`progress`, `quadrantOf`),
which remains the heart of the app.

## Decisions (from brainstorming)

- **Tag creation:** free-form, created on the fly. No curated tag list, no
  rename/recolor management UI. (Deferred — not in scope.)
- **Filter logic:** match ANY (OR). A task matches if it has at least one
  selected tag.
- **Filter scope:** applies to both List and Matrix views.
- **Tag input:** a dedicated chip field (not inline `#hashtags`).
- **Normalization:** force lowercase.
- **Filter persistence:** URL query param (`?tags=...`), reload-safe and
  shareable.
- **Done tasks:** the filter applies uniformly to all tasks, completed/snapshot
  rows included.

## Approach: `text[]` array column (chosen over join-table)

Tags are stored as a Postgres `text[]` column on the existing `tasks` table —
not a normalized `tags` + `task_tags` join. Rationale: maps one-to-one onto
"free-form on the fly" with OR filtering, adds minimal surface area, keeps
`lib/drift.ts` and the filtering logic pure and testable. A join table would be
the right call only if curation (global rename/recolor/usage-counts) were a
near-term goal — it isn't. Migrating `text[]` → join table later remains
possible if that changes.

## Data model

### Schema (`lib/db/schema.ts`)

Add one column to the `tasks` table:

```ts
tags: text('tags').array().notNull().default([]),  // text[] not null default '{}'
```

One Drizzle migration. No new tables, no new check constraints (normalization is
enforced in code at the write boundary, consistent with how importance/title are
handled).

### Type (`lib/drift.ts`)

`tags: string[]` becomes a **shared** field on the `Task` union — added to both
`OneoffTask` and `RepeatingTask`, alongside `baseImportance`/`done`. The values
are always normalized (lowercased, deduped) by the time they reach the union.

### Row mapper (`lib/db/tasks.ts`)

`rowToTask` maps `tags: row.tags ?? []`. The `?? []` fallback means any stale
cached row (from `lib/cache.ts`) without the field degrades gracefully to "no
tags" rather than crashing.

## Normalization (`lib/tags.ts`, new pure module)

A dependency-free module, unit-tested without React, mirroring the purity
convention of `lib/drift.ts`.

```ts
export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS_PER_TASK = 10;

// Normalize one raw tag string. Returns null if it normalizes to empty.
export function normalizeTag(raw: string): string | null;

// Normalize + dedup + cap a list of raw tags into the stored form.
export function normalizeTags(raw: string[]): string[];

// OR-semantics filter. Empty `selected` returns all tasks unchanged.
export function filterByTags(tasks: Task[], selected: Set<string>): Task[];

// Union of all tags across tasks, sorted — the autocomplete/filter source.
export function allTags(tasks: Task[]): string[];
```

`normalizeTag` rules: `trim()` → collapse internal whitespace to single spaces →
`toLowerCase()` → reject empty → truncate to `MAX_TAG_LENGTH`.
`normalizeTags`: map through `normalizeTag`, drop nulls, dedup exact, cap to
`MAX_TAGS_PER_TASK` (keep first-seen order).

`filterByTags`: `selected.size === 0 ? tasks : tasks.filter(t =>
t.tags.some(tag => selected.has(tag)))`. Comparison is exact because everything
is already lowercased.

## Input UX — `<TagInput>` (`components/tag-input.tsx`)

A controlled chip-input component, used in **both** the Composer and the
TaskEditDialog.

- Props: `value: string[]`, `onChange: (tags: string[]) => void`,
  `suggestions: string[]` (the user's existing tag set).
- Renders committed tags as removable chips followed by a text input.
- **Enter** or **comma** commits the typed text as a chip via `normalizeTag`;
  rejects empties and duplicates; enforces `MAX_TAGS_PER_TASK`.
- **Backspace** on an empty input removes the last chip.
- Autocomplete dropdown filters `suggestions` by the typed prefix
  (case-insensitive). Selecting a suggestion adds it; committing text not in the
  list creates a new tag (free-form).

### Wiring

- `ComposerInput` and `EditInput` each gain `tags: string[]`.
- `Composer` adds a `tags` state field and a `<TagInput>` in its lower control
  row; resets `tags` to `[]` on submit. The repeating-task path
  (`RecurrenceModal`) likewise gains a `<TagInput>` and `tags` on its
  create/edit input types.
- `TaskEditDialog` adds a `<TagInput>` field.
- `drift-client` derives `const tagOptions = allTags(tasks)` and passes it as
  `suggestions` to every `<TagInput>`. Optimistic task objects in the create
  handlers include `tags`.
- Server actions `createOneoffTask`, `editOneoffTask`, `createRepeatingTask`,
  `editRepeatingTask` accept `tags: string[]` and persist
  `normalizeTags(input.tags)` — re-normalized server-side as the trust boundary.

## Filter UX — `<TagFilter>` (`components/tag-filter.tsx`)

Placed **above the `<Tabs>`** in `drift-client` so it governs both views.

- Renders `allTags(tasks)` as toggleable chips; selected chips are highlighted.
- Multi-select OR. No selection → everything shows.
- A "Clear" control and a count summary (e.g. "3 tags · 7 tasks") appear when
  ≥1 tag is selected.

### State in the URL

- Selected tags live in the `?tags=work,errands` query param (lowercased,
  comma-joined).
- Read with `useSearchParams`; parse with `normalizeTags` so malformed/unknown
  values are sanitized (unknown tags simply match nothing).
- Write with `router.replace` (not `push`) to avoid history spam; keep other
  params intact.

### Applying the filter

`drift-client` computes `const selected = new Set(parsedTagsFromUrl)` and
`const visibleTasks = filterByTags(optimisticTasks, selected)` once, then passes
`visibleTasks` to both `<TaskList>` and `<MatrixView>`. Because it sits on top of
`optimisticTasks`, filtering is instant and reacts to edits and optimistic adds
automatically.

## Edge cases & notes

- **Matrix re-jitter:** filtering removes dots, so `spreadY`'s collision layout
  recomputes over the visible set and dots re-position when the filter changes.
  Expected, not a bug.
- **Stale cache:** rows cached before this change have no `tags`; `rowToTask`'s
  `?? []` covers reads, and the next write normalizes.
- **Unknown URL tags:** a `?tags=` value not present on any task is harmless — it
  just matches nothing and isn't shown as a selected chip beyond what's in the
  tag set. (Selected-but-nonexistent tags may be dropped from the highlighted
  set; they have no effect on results either way.)
- **Importance/quadrant untouched:** no change to `progress`, `quadrantOf`, or
  the matrix geometry beyond which tasks are fed in.

## Testing

- `lib/tags.test.ts`: `normalizeTag` (whitespace, casing, empty, length cap),
  `normalizeTags` (dedup, per-task cap, order), `filterByTags` (empty selection,
  OR semantics, no-match), `allTags` (union, sort, dedup).
- Manual: add tags via composer + edit dialog; filter in both views via chips;
  reload with `?tags=` set and confirm state restores; clear filter.

## Out of scope (YAGNI)

- Tag management UI (rename, recolor, delete-everywhere, usage counts).
- Inline `#hashtag` parsing.
- AND filter semantics / AND-OR toggle.
- Server-side tag filtering (client holds the full per-user set already).
- Tag-based coloring of matrix dots or list rows.
