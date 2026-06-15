# Task Tags and Filtering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users attach multiple free-form tags to any task and filter both the List and Matrix views by tag (OR semantics), with the filter state held in the URL.

**Architecture:** Tags are stored as a Postgres `text[]` column on the existing `tasks` table and exposed as a shared `tags: string[]` field on the `Task` union. A new pure module `lib/tags.ts` owns normalization (force-lowercase) and filtering. A `<TagInput>` chip field feeds the composer/edit dialogs; a `<TagFilter>` chip bar above the view tabs drives a URL-backed (`?tags=`) filter applied client-side to both views.

**Tech Stack:** Next.js 16 App Router, TypeScript, Drizzle ORM (Postgres/Neon), Clerk auth, Tailwind, shadcn/base-ui components, Vitest.

**Spec:** `docs/superpowers/specs/2026-06-15-task-tags-and-filtering-design.md`

**Conventions to honor:**
- `lib/drift.ts` and `lib/tags.ts` stay pure (no React, no Drizzle, no `Date.now()`).
- Only pure modules get unit tests (mirrors `lib/drift.test.ts`, `lib/rrule.test.ts`); there is no React Testing Library / jsdom set up, so UI components are verified by `npm run typecheck` + manual browser checks.
- Run `npm run typecheck` and `npm run lint` before any commit that touches `.ts`/`.tsx`.

---

## File Structure

- **Modify** `lib/drift.ts` — add `tags: string[]` to `OneoffTask` and `RepeatingTask`.
- **Modify** `lib/db/schema.ts` — add `tags text[] not null default '{}'` column.
- **Create** `drizzle/<generated>.sql` — migration (via `npm run db:generate`).
- **Modify** `lib/db/tasks.ts` — map `tags` in `rowToTask`.
- **Create** `lib/tags.ts` — pure normalization + filtering helpers.
- **Create** `lib/tags.test.ts` — unit tests for the above.
- **Modify** `lib/actions/tasks.ts` — accept and persist normalized `tags`.
- **Create** `components/tag-input.tsx` — chip input with autocomplete.
- **Create** `components/tag-filter.tsx` — toggleable filter chip bar.
- **Modify** `components/composer.tsx` — add `tags` to `ComposerInput` + a `<TagInput>`.
- **Modify** `components/task-edit-dialog.tsx` — add `tags` to `EditInput` + a `<TagInput>`.
- **Modify** `components/recurrence-modal.tsx` — add `tags` to recurrence inputs + a `<TagInput>`.
- **Modify** `components/drift-client.tsx` — thread `tags` through optimistic objects; derive tag options; URL-backed filter; render `<TagFilter>`; pass filtered tasks to both views.
- **Modify** `app/page.tsx` — wrap `<DriftClient>` in `<Suspense>` (required by `useSearchParams`).

---

## Task 1: Data model — `tags` field, column, migration, row mapper

Adds the `tags` field everywhere a `Task` is *constructed* so the build stays green, but does not yet surface tags in any UI (they are always `[]` until later tasks).

**Files:**
- Modify: `lib/drift.ts:9-22` (`OneoffTask`), `lib/drift.ts:24-36` (`RepeatingTask`)
- Modify: `lib/db/schema.ts:25-49`
- Modify: `lib/db/tasks.ts:10-38`
- Modify: `components/drift-client.tsx:96-134` (optimistic constructors)
- Modify: `lib/drift.test.ts:22-` (fixtures)
- Generate: `drizzle/<timestamp>_*.sql`

- [ ] **Step 1: Add `tags` to the `Task` union**

In `lib/drift.ts`, add to **both** `OneoffTask` and `RepeatingTask` (place it just after `baseImportance`):

```ts
  tags: string[]; // normalized (lowercased, deduped) free-form labels
```

- [ ] **Step 2: Add the column to the Drizzle schema**

In `lib/db/schema.ts`, add this field inside the `tasks` table column object (next to `scatter`):

```ts
    tags: text('tags').array().notNull().default([]),
```

`text` is already imported. No new check constraint — normalization is enforced in code at the write boundary, consistent with title/importance.

- [ ] **Step 3: Map `tags` in `rowToTask`**

In `lib/db/tasks.ts`, add `tags: row.tags ?? [],` to **both** returned objects (the `oneoff` branch and the `repeating` branch). The `?? []` guards stale cached rows.

- [ ] **Step 4: Default `tags` in the optimistic constructors**

In `components/drift-client.tsx`, the `handleCreateOneoff` optimistic object (`OneoffTask`) and the `handleCreateRepeating` optimistic object (`RepeatingTask`) must each include a `tags` field. For now wire them to the input (later tasks add `tags` to those inputs):

In `handleCreateOneoff`'s `optimistic` object add:
```ts
      tags: input.tags ?? [],
```
In `handleCreateRepeating`'s `optimistic` object add:
```ts
      tags: input.tags ?? [],
```
> Note: `ComposerInput` / `RecurrenceCreateInput` don't have `tags` yet (added in Tasks 5). `input.tags ?? []` typechecks only once those fields exist. If typecheck fails at this step because the input type lacks `tags`, temporarily use `tags: [],` and revisit in Task 5 — but the recommended order is to keep these as `tags: input.tags ?? []` and accept that this task's typecheck passes only after Task 5. **Simplest green-at-each-step approach: use `tags: [],` here and change to `input.tags ?? []` in Task 5.** Use `tags: [],` now.

So add exactly:
```ts
      tags: [],
```
to each optimistic object.

- [ ] **Step 5: Update the test fixtures**

In `lib/drift.test.ts`, the `oneoff(...)` and `repeating(...)` fixture factories build full task objects. Add `tags: [],` to the default object in **each** factory so existing tests still construct valid `Task` values.

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: PASS (no errors). If errors mention a missing `tags` property on a constructed `Task`, add `tags: []` at that construction site.

- [ ] **Step 7: Run existing tests**

Run: `npm test`
Expected: PASS — existing `drift`/`rrule` suites are unaffected.

- [ ] **Step 8: Generate the migration**

Run: `npm run db:generate`
Expected: a new file appears under `drizzle/` adding `tags text[] DEFAULT '{}' NOT NULL` to `tasks`. Open it and confirm it only adds the column (no destructive statements).

Apply it to your dev database with `npm run db:push` (requires `DATABASE_URL` in `.env.local`). Expected: column added; existing rows backfill to `{}`.

- [ ] **Step 9: Commit**

```bash
git add lib/drift.ts lib/db/schema.ts lib/db/tasks.ts components/drift-client.tsx lib/drift.test.ts drizzle/
git commit -m "Add tags column and Task.tags field"
```

---

## Task 2: Pure tags module (`lib/tags.ts`) — TDD

**Files:**
- Create: `lib/tags.ts`
- Create: `lib/tags.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `lib/tags.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { OneoffTask, Task } from './drift';
import {
  allTags,
  filterByTags,
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_TASK,
  normalizeTag,
  normalizeTags,
} from './tags';

function task(tags: string[]): Task {
  const t: OneoffTask = {
    kind: 'oneoff',
    id: Math.random().toString(36).slice(2),
    title: 'x',
    baseImportance: 5,
    missCount: 0,
    done: false,
    urgent: null,
    deadline: null,
    scatter: 0.5,
    completionOf: null,
    tags,
  };
  return t;
}

describe('normalizeTag', () => {
  it('lowercases and trims', () => {
    expect(normalizeTag('  Work ')).toBe('work');
  });
  it('collapses internal whitespace', () => {
    expect(normalizeTag('deep   work')).toBe('deep work');
  });
  it('returns null for empty/whitespace-only', () => {
    expect(normalizeTag('   ')).toBeNull();
    expect(normalizeTag('')).toBeNull();
  });
  it('truncates to MAX_TAG_LENGTH', () => {
    const long = 'a'.repeat(MAX_TAG_LENGTH + 5);
    expect(normalizeTag(long)).toHaveLength(MAX_TAG_LENGTH);
  });
});

describe('normalizeTags', () => {
  it('dedupes after normalization', () => {
    expect(normalizeTags(['Work', 'work', ' WORK '])).toEqual(['work']);
  });
  it('drops empties and preserves first-seen order', () => {
    expect(normalizeTags(['b', '  ', 'a', 'b'])).toEqual(['b', 'a']);
  });
  it('caps at MAX_TAGS_PER_TASK', () => {
    const many = Array.from({ length: MAX_TAGS_PER_TASK + 3 }, (_, i) => `t${i}`);
    expect(normalizeTags(many)).toHaveLength(MAX_TAGS_PER_TASK);
  });
});

describe('allTags', () => {
  it('returns the sorted, deduped union across tasks', () => {
    const tasks = [task(['work', 'home']), task(['home', 'errands'])];
    expect(allTags(tasks)).toEqual(['errands', 'home', 'work']);
  });
  it('returns empty array when no tags', () => {
    expect(allTags([task([])])).toEqual([]);
  });
});

describe('filterByTags', () => {
  const tasks = [task(['work']), task(['home']), task(['work', 'home']), task([])];
  it('returns all tasks when selection is empty', () => {
    expect(filterByTags(tasks, new Set())).toHaveLength(4);
  });
  it('matches ANY selected tag (OR semantics)', () => {
    const result = filterByTags(tasks, new Set(['work']));
    expect(result).toHaveLength(2);
    expect(result.every((t) => t.tags.includes('work'))).toBe(true);
  });
  it('unions across multiple selected tags', () => {
    expect(filterByTags(tasks, new Set(['work', 'home']))).toHaveLength(3);
  });
  it('returns nothing for a tag no task has', () => {
    expect(filterByTags(tasks, new Set(['nope']))).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- lib/tags.test.ts`
Expected: FAIL — `Cannot find module './tags'` / exports undefined.

- [ ] **Step 3: Implement `lib/tags.ts`**

Create `lib/tags.ts`:

```ts
// Pure helpers for free-form task tags. No React, no Drizzle — unit-testable
// in isolation, mirroring lib/drift.ts. All tags are normalized to lowercase
// so storage, filtering, and autocomplete compare with exact equality.
import type { Task } from './drift';

export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS_PER_TASK = 10;

// Normalize a single raw tag. Returns null if it reduces to empty.
export function normalizeTag(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, ' ').toLowerCase();
  if (cleaned === '') return null;
  return cleaned.slice(0, MAX_TAG_LENGTH);
}

// Normalize, drop empties, dedupe (first-seen order), and cap the count.
export function normalizeTags(raw: string[]): string[] {
  const out: string[] = [];
  for (const r of raw) {
    const tag = normalizeTag(r);
    if (tag === null || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= MAX_TAGS_PER_TASK) break;
  }
  return out;
}

// The sorted, deduped union of every tag in use — the autocomplete/filter source.
export function allTags(tasks: Task[]): string[] {
  const set = new Set<string>();
  for (const t of tasks) for (const tag of t.tags) set.add(tag);
  return [...set].sort();
}

// OR-semantics filter: a task matches if it has any selected tag. Empty
// selection is a no-op (returns the list unchanged).
export function filterByTags(tasks: Task[], selected: Set<string>): Task[] {
  if (selected.size === 0) return tasks;
  return tasks.filter((t) => t.tags.some((tag) => selected.has(tag)));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- lib/tags.test.ts`
Expected: PASS (all cases).

- [ ] **Step 5: Typecheck + commit**

Run: `npm run typecheck` → PASS

```bash
git add lib/tags.ts lib/tags.test.ts
git commit -m "Add pure tags module (normalize, filter, union)"
```

---

## Task 3: Persist tags in server actions

**Files:**
- Modify: `lib/actions/tasks.ts`

- [ ] **Step 1: Import the normalizer**

In `lib/actions/tasks.ts`, add to the `lib/drift` / new import area:

```ts
import { normalizeTags } from '@/lib/tags';
```

- [ ] **Step 2: Accept + persist tags on one-off create**

In `createOneoffTask`, add `tags: string[];` to the `input` parameter type, and add to the `.values({...})` object:

```ts
    tags: normalizeTags(input.tags),
```

- [ ] **Step 3: Accept + persist tags on one-off edit**

In `editOneoffTask`, add `tags: string[];` to the `input` type and add to the `.set({...})` object:

```ts
      tags: normalizeTags(input.tags),
```

- [ ] **Step 4: Accept + persist tags on repeating create**

In `createRepeatingTask`, add `tags: string[];` to the `input` type and add to `.values({...})`:

```ts
    tags: normalizeTags(input.tags),
```

- [ ] **Step 5: Accept + persist tags on repeating edit**

In `editRepeatingTask`, add `tags: string[];` to the `input` type and add to `.set({...})`:

```ts
      tags: normalizeTags(input.tags),
```

- [ ] **Step 6: Leave `completeRepeating`'s snapshot inheriting tags**

In `completeRepeating`, the snapshot `insert` copies fields from the source repeating task. Add to its `.values({...})` so completed snapshots keep the source's tags:

```ts
    tags: task.tags,
```

(`task` is the already-mapped source `RepeatingTask`, so its tags are normalized.)

- [ ] **Step 7: Typecheck**

Run: `npm run typecheck`
Expected: errors in `components/drift-client.tsx` where these actions are called without `tags` in the input — that's expected and fixed in Task 5. The actions file itself must be error-free; if you see errors *inside* `lib/actions/tasks.ts`, fix them. Do not commit yet if the only failures are the known call-site gaps; proceed to Task 5 first, OR temporarily verify just this file compiles by reading it. **Commit at the end of Task 5 once the whole graph typechecks.**

> No standalone commit for Task 3 — its call sites are completed in Task 5. Tasks 3, 4, and 5 land together.

---

## Task 4: `<TagInput>` chip component

No unit test (no RTL/jsdom in this repo); verified via typecheck + Task 6 manual checks.

**Files:**
- Create: `components/tag-input.tsx`

- [ ] **Step 1: Implement the component**

Create `components/tag-input.tsx`:

```tsx
'use client';

import { type KeyboardEvent, useId, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { MAX_TAGS_PER_TASK, normalizeTag } from '@/lib/tags';
import { cn } from '@/lib/utils';

// Controlled chip input for free-form tags. Enter/comma commits the typed text;
// Backspace on an empty field removes the last chip. Autocomplete suggests from
// `suggestions` (the user's existing tags) but any new tag can be committed.
export function TagInput({
  value,
  onChange,
  suggestions,
  label = 'Tags',
}: {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions: string[];
  label?: string;
}) {
  const [text, setText] = useState('');
  const listId = useId();

  const open = useMemo(() => {
    const typed = normalizeTag(text);
    if (typed === null) return [] as string[];
    return suggestions
      .filter((s) => s.includes(typed) && !value.includes(s))
      .slice(0, 8);
  }, [text, suggestions, value]);

  function addTag(raw: string) {
    const tag = normalizeTag(raw);
    if (tag === null) return;
    if (value.includes(tag)) {
      setText('');
      return;
    }
    if (value.length >= MAX_TAGS_PER_TASK) return;
    onChange([...value, tag]);
    setText('');
  }

  function removeTag(tag: string) {
    onChange(value.filter((t) => t !== tag));
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(text);
    } else if (e.key === 'Backspace' && text === '' && value.length > 0) {
      e.preventDefault();
      removeTag(value[value.length - 1]);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="label-mono">{label}</span>
      <div className="border-input flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">
        {value.map((tag) => (
          <span
            key={tag}
            className="bg-accent text-accent-foreground inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium"
          >
            {tag}
            <button
              type="button"
              onClick={() => removeTag(tag)}
              aria-label={`Remove ${tag}`}
              className="opacity-60 hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
        <Input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => text && addTag(text)}
          list={listId}
          placeholder={value.length === 0 ? 'Add tags…' : ''}
          aria-label="Add a tag"
          autoComplete="off"
          maxLength={32}
          className={cn(
            '!h-auto min-w-[6rem] flex-1 !border-0 !bg-transparent !p-0 !text-sm !shadow-none focus-visible:!ring-0',
          )}
        />
        <datalist id={listId}>
          {open.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: no new errors *from this file* (call-site errors elsewhere are addressed in Task 5).

> No standalone commit — lands with Task 5.

---

## Task 5: Wire `<TagInput>` into composer, edit dialog, recurrence modal, and optimistic state

**Files:**
- Modify: `components/composer.tsx`
- Modify: `components/task-edit-dialog.tsx`
- Modify: `components/recurrence-modal.tsx`
- Modify: `components/drift-client.tsx`

- [ ] **Step 1: Composer — add `tags` to input + render `<TagInput>`**

In `components/composer.tsx`:

1. Add to `ComposerInput`:
```ts
  tags: string[];
```
2. Add a prop `suggestions: string[]` to the `Composer({ ... })` signature and its props type.
3. Import: `import { TagInput } from './tag-input';`
4. Add state: `const [tags, setTags] = useState<string[]>([]);`
5. In `submit`, include `tags,` in the `onCreate({...})` call and reset with `setTags([]);` alongside the other resets.
6. Render a `<TagInput>` inside the controls row (after the importance block, before the buttons `div.ml-auto`):
```tsx
        <div className="min-w-[220px] flex-1">
          <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
        </div>
```

- [ ] **Step 2: TaskEditDialog — add `tags` to input + render `<TagInput>`**

In `components/task-edit-dialog.tsx`:

1. Add to `EditInput`:
```ts
  tags: string[];
```
2. Add props `suggestions: string[]` to the component signature and props type.
3. Import: `import { TagInput } from './tag-input';`
4. Add state: `const [tags, setTags] = useState<string[]>(task.tags);`
5. In `submit`, include `tags,` in `onSave({...})`.
6. Render `<TagInput value={tags} onChange={setTags} suggestions={suggestions} />` as a new block after the importance slider block (before `<DialogFooter>`).

- [ ] **Step 3: RecurrenceModal — add `tags` to inputs + render `<TagInput>`**

In `components/recurrence-modal.tsx`:

1. Add to `RecurrenceCreateInput`:
```ts
  tags: string[];
```
(`RecurrenceEditInput` extends it, so it inherits the field.)
2. Add props `suggestions: string[]` to the component signature and props type.
3. Import: `import { TagInput } from './tag-input';`
4. Add state: `const [tags, setTags] = useState<string[]>(initial.tags);`
5. In `readInitialState`, return `tags` in both branches: `tags: [] as string[]` in the no-task branch and `tags: task.tags` in the task branch.
6. In `submit`, add `tags,` to the `base` object.
7. Render `<TagInput value={tags} onChange={setTags} suggestions={suggestions} />` after the importance slider block (before the `preview` paragraph).

- [ ] **Step 4: drift-client — derive suggestions, pass to children, fix optimistic objects**

In `components/drift-client.tsx`:

1. Import: `import { allTags } from '@/lib/tags';`
2. After `optimisticTasks` is available, derive:
```ts
  const tagOptions = allTags(optimisticTasks);
```
3. Change the two optimistic constructors from `tags: [],` (set in Task 1) to carry the real input:
   - `handleCreateOneoff`: `tags: input.tags,`
   - `handleCreateRepeating`: `tags: input.tags,`
4. In `handleEditOneoff`'s optimistic `.map`, add `tags: input.tags,` to the updated object.
5. In `handleEditRepeating`'s optimistic `.map`, add `tags: input.tags,` to the updated object.
6. Pass `suggestions={tagOptions}` to `<Composer>`, `<TaskEditDialog>`, and `<RecurrenceModal>`.

- [ ] **Step 5: Typecheck**

Run: `npm run typecheck`
Expected: PASS — every `Task` construction and every action call now supplies `tags`.

- [ ] **Step 6: Lint + existing tests**

Run: `npm run lint` → PASS
Run: `npm test` → PASS

- [ ] **Step 7: Manual verification (dev server)**

Run: `npm run dev`, open http://localhost:3000.
- Add a task with tags `Work` and `work` typed separately → only one `work` chip persists.
- Add a second task; in its tag field, start typing an existing tag → it appears as an autocomplete suggestion.
- Edit an existing task → its tags pre-populate; add/remove and save → change persists after reload.
- Add a repeating task with tags → tags persist.

- [ ] **Step 8: Commit (Tasks 3–5 together)**

```bash
git add lib/actions/tasks.ts components/tag-input.tsx components/composer.tsx components/task-edit-dialog.tsx components/recurrence-modal.tsx components/drift-client.tsx
git commit -m "Add tag input to composer and editors; persist tags"
```

---

## Task 6: `<TagFilter>` bar + URL-backed filtering across both views

**Files:**
- Create: `components/tag-filter.tsx`
- Modify: `components/drift-client.tsx`
- Modify: `app/page.tsx`

- [ ] **Step 1: Implement `<TagFilter>`**

Create `components/tag-filter.tsx`:

```tsx
'use client';

import { cn } from '@/lib/utils';

// A row of toggleable tag chips. OR semantics is the caller's concern; this is
// purely presentational. Hidden entirely when there are no tags in use.
export function TagFilter({
  tags,
  selected,
  onToggle,
  onClear,
  visibleCount,
}: {
  tags: string[];
  selected: Set<string>;
  onToggle: (tag: string) => void;
  onClear: () => void;
  visibleCount: number;
}) {
  if (tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {tags.map((tag) => {
        const active = selected.has(tag);
        return (
          <button
            key={tag}
            type="button"
            onClick={() => onToggle(tag)}
            aria-pressed={active}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition',
              active
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-input text-muted-foreground hover:bg-accent',
            )}
          >
            {tag}
          </button>
        );
      })}
      {selected.size > 0 && (
        <button
          type="button"
          onClick={onClear}
          className="text-muted-foreground ml-1 text-xs underline-offset-2 hover:underline"
        >
          Clear · {selected.size} tag{selected.size === 1 ? '' : 's'} · {visibleCount} task
          {visibleCount === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}
```

- [ ] **Step 2: drift-client — read filter from URL, apply it, render `<TagFilter>`**

In `components/drift-client.tsx`:

1. Imports:
```ts
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { allTags, filterByTags, normalizeTags } from '@/lib/tags';
import { TagFilter } from './tag-filter';
```
(`allTags` may already be imported from Task 5 — keep a single import.)

2. Inside the component:
```ts
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const selected = useMemo(() => {
    const raw = searchParams.get('tags');
    return new Set(raw ? normalizeTags(raw.split(',')) : []);
  }, [searchParams]);

  const visibleTasks = useMemo(
    () => filterByTags(optimisticTasks, selected),
    [optimisticTasks, selected],
  );
```
Add `useMemo` to the existing `react` import.

3. Add the URL-writing helpers:
```ts
  function writeSelected(next: Set<string>) {
    const params = new URLSearchParams(searchParams.toString());
    if (next.size === 0) params.delete('tags');
    else params.set('tags', [...next].join(','));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function toggleTag(tag: string) {
    const next = new Set(selected);
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    writeSelected(next);
  }
```

4. Render the filter bar above `<Tabs>`:
```tsx
      <TagFilter
        tags={tagOptions}
        selected={selected}
        onToggle={toggleTag}
        onClear={() => writeSelected(new Set())}
        visibleCount={visibleTasks.length}
      />
```

5. Change both views to consume the filtered list:
   - `<TaskList tasks={visibleTasks} ... />`
   - `<MatrixView tasks={visibleTasks} ... />`

- [ ] **Step 3: Wrap `<DriftClient>` in `<Suspense>`**

`useSearchParams` requires a Suspense boundary or Next.js bails the page out of static rendering with a build error. In `app/page.tsx`:

1. Import: `import { Suspense } from 'react';`
2. Replace the render line:
```tsx
      <Suspense fallback={null}>
        <DriftClient initialTasks={tasks} today={today} />
      </Suspense>
```

- [ ] **Step 4: Typecheck + lint**

Run: `npm run typecheck` → PASS
Run: `npm run lint` → PASS

- [ ] **Step 5: Production build (catches Suspense/CSR-bailout issues)**

Run: `npm run build`
Expected: build succeeds with no "useSearchParams should be wrapped in a suspense boundary" error.

- [ ] **Step 6: Manual verification (dev server)**

Run: `npm run dev`, open http://localhost:3000.
- With ≥2 tags in use, click a tag chip → both List and Matrix narrow to tasks with that tag; URL shows `?tags=<tag>`.
- Select a second tag → results are the union (OR).
- The "Clear · N tags · M tasks" control shows correct counts; clicking it clears the filter and the `?tags=` param.
- Reload the page with `?tags=work` in the URL → the `work` chip is pre-selected and the views are filtered.
- Manually set `?tags=doesnotexist` → no tasks match, no crash, the bogus tag is not shown as an active chip.

- [ ] **Step 7: Commit**

```bash
git add components/tag-filter.tsx components/drift-client.tsx app/page.tsx
git commit -m "Add URL-backed tag filter across list and matrix views"
```

---

## Self-Review notes (already applied)

- **Spec coverage:** data model (Task 1), normalization/filter purity (Task 2), persistence incl. snapshot inheritance (Task 3), chip input in all three entry points (Tasks 4–5), URL-backed OR filter on both views + done tasks included since it filters the whole `optimisticTasks` set (Task 6). Suspense boundary added for `useSearchParams` (Task 6, Step 3).
- **Type consistency:** `tags: string[]` used identically across `Task`, action inputs, `ComposerInput`, `EditInput`, `RecurrenceCreateInput`, and optimistic objects. Helper names (`normalizeTag`, `normalizeTags`, `allTags`, `filterByTags`, `MAX_TAG_LENGTH`, `MAX_TAGS_PER_TASK`) match between `lib/tags.ts`, its test, and all consumers.
- **Commit grouping:** Tasks 3–5 intentionally share one commit because their type graph only closes when all three land; this is called out in Task 3 Step 7 and Task 4 Step 2.
- **Out of scope (per spec):** tag management UI, inline `#hashtags`, AND semantics, server-side filtering, tag-based coloring.
```
