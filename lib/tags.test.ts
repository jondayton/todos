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
  it('strips commas so a tag can never split the URL delimiter', () => {
    expect(normalizeTag('a,b')).toBe('a b');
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
