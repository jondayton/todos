'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';

export type ComposerInput = {
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
};

export function Composer({
  onCreate,
  onAddRepeating,
}: {
  onCreate: (input: ComposerInput) => void;
  onAddRepeating: () => void;
}) {
  const [title, setTitle] = useState('');
  const [urgent, setUrgent] = useState('');
  const [deadline, setDeadline] = useState('');
  const [importance, setImportance] = useState(5);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onCreate({
      title: title.trim(),
      urgent: urgent || null,
      deadline: deadline || null,
      baseImportance: importance,
    });
    setTitle('');
    setUrgent('');
    setDeadline('');
    setImportance(5);
  }

  return (
    <form onSubmit={submit} className="bg-card space-y-3 rounded-lg border p-4">
      <Input
        type="text"
        placeholder="What needs doing?"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        autoComplete="off"
        maxLength={120}
        aria-label="Task title"
      />
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="composer-urgent" className="text-xs uppercase tracking-wider">
            Becomes urgent
          </Label>
          <Input
            id="composer-urgent"
            type="date"
            value={urgent}
            onChange={(e) => setUrgent(e.target.value)}
            className="w-44"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="composer-deadline" className="text-xs uppercase tracking-wider">
            Deadline
          </Label>
          <Input
            id="composer-deadline"
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-44"
          />
        </div>
        <div className="flex min-w-[200px] flex-1 flex-col gap-1.5">
          <Label className="text-xs uppercase tracking-wider">
            Importance · <span className="text-foreground font-medium">{importance}</span>
          </Label>
          <Slider
            value={[importance]}
            onValueChange={(value) => setImportance(Array.isArray(value) ? value[0] : value)}
            min={1}
            max={10}
            step={1}
          />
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
