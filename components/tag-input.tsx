'use client';

import { type KeyboardEvent, useId, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { MAX_TAG_LENGTH, MAX_TAGS_PER_TASK, normalizeTag } from '@/lib/tags';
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
  const inputId = useId();
  const datalistId = useId();

  // Substring match (not prefix) so a short query surfaces tags it appears
  // anywhere within — handy for a small, free-form tag vocabulary.
  const filteredSuggestions = useMemo(() => {
    const typed = normalizeTag(text);
    if (typed === null) return [] as string[];
    return suggestions
      .filter((s) => s.includes(typed) && !value.includes(s))
      .slice(0, 8);
  }, [text, suggestions, value]);

  function addTag(raw: string) {
    const tag = normalizeTag(raw);
    if (tag === null) return;
    // Clear the field on any terminal outcome (duplicate or at cap) so stale
    // text never lingers after a commit attempt.
    if (value.includes(tag) || value.length >= MAX_TAGS_PER_TASK) {
      setText('');
      return;
    }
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
      <label htmlFor={inputId} className="label-mono">
        {label}
      </label>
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
          id={inputId}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => text && addTag(text)}
          list={datalistId}
          placeholder={value.length === 0 ? 'Add tags…' : ''}
          autoComplete="off"
          maxLength={MAX_TAG_LENGTH}
          className={cn(
            '!h-auto min-w-[6rem] flex-1 !border-0 !bg-transparent !p-0 !text-sm !shadow-none focus-visible:!ring-0',
          )}
        />
        <datalist id={datalistId}>
          {filteredSuggestions.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
