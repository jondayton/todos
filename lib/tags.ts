// Pure helpers for free-form task tags. No React, no Drizzle — unit-testable
// in isolation, mirroring lib/drift.ts. All tags are normalized to lowercase
// so storage, filtering, and autocomplete compare with exact equality.
import type { Task } from './drift';

export const MAX_TAG_LENGTH = 32;
export const MAX_TAGS_PER_TASK = 10;

// Normalize a single raw tag. Returns null if it reduces to empty. Commas are
// stripped because comma is both the chip-commit key and the `?tags=` URL
// delimiter — a tag can never contain one without corrupting that round-trip.
export function normalizeTag(raw: string): string | null {
  const cleaned = raw.replace(/,/g, ' ').trim().replace(/\s+/g, ' ').toLowerCase();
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
