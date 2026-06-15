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
