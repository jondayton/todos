'use client';

import { type FormEvent, useMemo, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import type { RepeatingTask } from '@/lib/drift';
import { formatShort, parseIso } from '@/lib/drift';
import { cn } from '@/lib/utils';
import { TagInput } from './tag-input';

type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly';
const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

// Weekday order matches a Monday-first calendar; codes match RFC 5545.
const WEEKDAYS = [
  { code: 'MO', label: 'M' },
  { code: 'TU', label: 'T' },
  { code: 'WE', label: 'W' },
  { code: 'TH', label: 'T' },
  { code: 'FR', label: 'F' },
  { code: 'SA', label: 'S' },
  { code: 'SU', label: 'S' },
] as const;

export type RecurrenceCreateInput = {
  title: string;
  rrule: string;
  rruleDtstart: string;
  isUrgent: boolean;
  baseImportance: number;
  tags: string[];
};

export type RecurrenceEditInput = RecurrenceCreateInput & { id: string };

export function RecurrenceModal({
  task,
  initialAnchor,
  onClose,
  onCreate,
  onEdit,
  onComplete,
  onDelete,
  suggestions,
}: {
  task: RepeatingTask | null;
  initialAnchor: string;
  onClose: () => void;
  onCreate: (input: RecurrenceCreateInput) => void;
  onEdit: (input: RecurrenceEditInput) => void;
  onComplete: (id: string) => void;
  onDelete: (id: string) => void;
  suggestions: string[];
}) {
  const initial = useMemo(() => readInitialState(task, initialAnchor), [task, initialAnchor]);

  const [title, setTitle] = useState(initial.title);
  const [anchor, setAnchor] = useState(initial.anchor);
  const [frequency, setFrequency] = useState<Frequency>(initial.frequency);
  const [weekdays, setWeekdays] = useState<string[]>(initial.weekdays);
  const [isUrgent, setIsUrgent] = useState(initial.isUrgent);
  const [importance, setImportance] = useState(initial.importance);
  const [tags, setTags] = useState<string[]>(initial.tags);

  const rrule = buildRrule(frequency, weekdays);
  const preview = describeRecurrence(frequency, weekdays, anchor);

  function toggleWeekday(code: string) {
    setWeekdays((current) =>
      current.includes(code) ? current.filter((c) => c !== code) : [...current, code],
    );
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !anchor) return;
    const base = {
      title: title.trim(),
      rrule,
      rruleDtstart: anchor,
      isUrgent,
      baseImportance: importance,
      tags,
    };
    if (task) onEdit({ id: task.id, ...base });
    else onCreate(base);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">
            {task ? task.title : 'New repeating task'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="recur-title">Title</Label>
            <Input
              id="recur-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              autoFocus={!task}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="recur-anchor">Starts on</Label>
              <Input
                id="recur-anchor"
                type="date"
                value={anchor}
                onChange={(e) => setAnchor(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="recur-freq">Repeats</Label>
              <Select value={frequency} onValueChange={(v) => setFrequency(v as Frequency)}>
                <SelectTrigger id="recur-freq">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREQUENCIES.map((f) => (
                    <SelectItem key={f.value} value={f.value}>
                      {f.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {frequency === 'weekly' && (
            <div className="space-y-2">
              <Label className="text-xs uppercase tracking-wider">On these days</Label>
              <div className="flex gap-1">
                {WEEKDAYS.map(({ code, label }) => {
                  const selected = weekdays.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => toggleWeekday(code)}
                      className={cn(
                        'h-9 w-9 rounded-md border text-sm font-medium transition',
                        selected
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'border-input hover:bg-accent',
                      )}
                      aria-pressed={selected}
                      aria-label={code}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-muted-foreground text-xs">
                Leave all unselected to use the start day’s weekday.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="recur-urgent" className="cursor-pointer text-sm font-medium">
                Urgent kind of task
              </Label>
              <p className="text-muted-foreground text-xs">
                Lives on the urgent side of the matrix; doesn’t drift between occurrences.
              </p>
            </div>
            <input
              id="recur-urgent"
              type="checkbox"
              checked={isUrgent}
              onChange={(e) => setIsUrgent(e.target.checked)}
              className="size-5 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <Label>
              Importance · <span className="text-foreground font-medium">{importance}</span>
            </Label>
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

          <TagInput value={tags} onChange={setTags} suggestions={suggestions} />

          <p className="text-muted-foreground rounded-md bg-muted px-3 py-2 text-xs">{preview}</p>

          <DialogFooter className="flex-row justify-between gap-2 sm:justify-between">
            <div className="flex gap-2">
              {task ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      onComplete(task.id);
                      onClose();
                    }}
                  >
                    <Check className="size-4" /> Complete
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => onDelete(task.id)}
                    aria-label="Delete task"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim() || !anchor}>
                {task ? 'Save' : 'Add'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function readInitialState(task: RepeatingTask | null, initialAnchor: string) {
  if (!task) {
    return {
      title: '',
      anchor: initialAnchor,
      frequency: 'weekly' as Frequency,
      weekdays: [] as string[],
      isUrgent: false,
      importance: 5,
      tags: [] as string[],
    };
  }
  const parsed = parseRrule(task.rrule);
  return {
    title: task.title,
    anchor: task.rruleDtstart,
    frequency: parsed.frequency,
    weekdays: parsed.weekdays,
    isUrgent: task.isUrgent,
    importance: task.baseImportance,
    tags: task.tags,
  };
}

function buildRrule(frequency: Frequency, weekdays: string[]): string {
  switch (frequency) {
    case 'daily':
      return 'FREQ=DAILY';
    case 'weekly':
      return weekdays.length > 0 ? `FREQ=WEEKLY;BYDAY=${weekdays.join(',')}` : 'FREQ=WEEKLY';
    case 'monthly':
      return 'FREQ=MONTHLY';
    case 'yearly':
      return 'FREQ=YEARLY';
  }
}

function parseRrule(rrule: string): { frequency: Frequency; weekdays: string[] } {
  const parts = Object.fromEntries(
    rrule.split(';').map((part) => part.split('=') as [string, string]),
  );
  const freq = parts.FREQ?.toLowerCase() as Frequency | undefined;
  const frequency: Frequency =
    freq === 'daily' || freq === 'weekly' || freq === 'monthly' || freq === 'yearly'
      ? freq
      : 'weekly';
  const weekdays = parts.BYDAY ? parts.BYDAY.split(',') : [];
  return { frequency, weekdays };
}

function describeRecurrence(
  frequency: Frequency,
  weekdays: string[],
  anchor: string,
): string {
  if (!anchor) return 'Pick a start date.';
  const startsOn = `starting ${formatShort(anchor)}`;
  switch (frequency) {
    case 'daily':
      return `Every day, ${startsOn}.`;
    case 'weekly': {
      if (weekdays.length === 0) {
        return `Every week on the start day’s weekday, ${startsOn}.`;
      }
      return `Every week on ${humanList(weekdays.map(weekdayName))}, ${startsOn}.`;
    }
    case 'monthly': {
      const { day } = parseIso(anchor);
      return `Every month on the ${ordinal(day)}, ${startsOn}.`;
    }
    case 'yearly':
      return `Every year on ${formatShort(anchor)}.`;
  }
}

function weekdayName(code: string): string {
  return (
    {
      MO: 'Monday',
      TU: 'Tuesday',
      WE: 'Wednesday',
      TH: 'Thursday',
      FR: 'Friday',
      SA: 'Saturday',
      SU: 'Sunday',
    }[code] ?? code
  );
}

function humanList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return items.join(' and ');
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
