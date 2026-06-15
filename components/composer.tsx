'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { TagInput } from './tag-input';

export type ComposerInput = {
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
  tags: string[];
};

export function Composer({
  onCreate,
  onAddRepeating,
  suggestions,
}: {
  onCreate: (input: ComposerInput) => void;
  onAddRepeating: () => void;
  suggestions: string[];
}) {
  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState('');
  const [deadline, setDeadline] = useState('');
  const [importance, setImportance] = useState(5);
  const [tags, setTags] = useState<string[]>([]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onCreate({
      title: title.trim(),
      urgent: urgent || null,
      deadline: deadline || null,
      baseImportance: importance,
      tags,
    });
    setTitle('');
    setUrgent('');
    setDeadline('');
    setImportance(5);
    setTags([]);
  }

  return (
    <form
      onSubmit={submit}
      className="bg-card/60 border-border/60 space-y-5 rounded-lg border px-5 py-5 backdrop-blur"
    >
      <Input
        type="text"
        placeholder="What needs doing?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && title) {
            e.preventDefault();
            setTitle('');
          }
        }}
        autoComplete="off"
        maxLength={120}
        aria-label="Task title"
        className="!bg-transparent !text-base !shadow-none focus-visible:!ring-0 border-0 border-b border-border/40 rounded-none px-0 focus-visible:border-foreground/60"
      />
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="composer-urgent" className="label-mono">
            Becomes urgent
          </label>
          <Input
            id="composer-urgent"
            type="date"
            value={urgent}
            onChange={(e) => setUrgent(e.target.value)}
            className="w-44"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="composer-deadline" className="label-mono">
            Deadline
          </label>
          <Input
            id="composer-deadline"
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-44"
          />
        </div>
        <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <span className="label-mono">Importance</span>
            <span className="text-foreground font-mono text-sm">{importance}</span>
          </div>
          <Slider
            value={[importance]}
            onValueChange={(value) =>
              setImportance(Array.isArray(value) ? value[0] : value)
            }
            min={1}
            max={10}
            step={1}
          />
        </div>
        <div className="min-w-[220px] flex-1">
          <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
        </div>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" onClick={onAddRepeating}>
            Repeating…
          </Button>
          <Button type="submit" disabled={!title.trim()}>
            Add task
          </Button>
        </div>
      </div>
    </form>
  );
}
