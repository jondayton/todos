'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  QUADRANT_META,
  QUADRANTS,
  type Quadrant,
  type Task,
  formatShort,
  quadrantOf,
  relativeWord,
} from '@/lib/drift';

const QUAD_COLOR: Record<Quadrant, string> = {
  do: 'var(--do)',
  schedule: 'var(--schedule)',
  delegate: 'var(--delegate)',
  drop: 'var(--drop)',
};

type Callbacks = {
  onToggleDone: (task: Task) => void;
  onDelete: (id: string) => void;
  onEdit: (task: Task) => void;
};

export function TaskList({
  tasks,
  today,
  ...handlers
}: { tasks: Task[]; today: string } & Callbacks) {
  if (tasks.length === 0) {
    return (
      <div className="border-border/40 text-muted-foreground rounded-lg border border-dashed px-6 py-16 text-center">
        <p className="text-foreground/80 text-lg">Nothing here yet</p>
        <p className="mt-1 text-sm">
          Add a task above. Give it the day it becomes urgent and a deadline, and watch where
          it lands.
        </p>
      </div>
    );
  }

  const grouped = new Map(QUADRANTS.map((q) => [q, [] as Task[]]));
  for (const t of tasks) grouped.get(quadrantOf(t, today))!.push(t);

  return (
    <div className="space-y-8">
      {QUADRANTS.map((quadrant) => {
        const items = grouped.get(quadrant)!;
        const meta = QUADRANT_META[quadrant];
        const openCount = items.filter((t) => !t.done).length;
        return (
          <section key={quadrant} className="space-y-2.5">
            <header className="flex items-baseline gap-3">
              <span
                aria-hidden
                className="block size-2 shrink-0 translate-y-px rounded-sm"
                style={{ backgroundColor: QUAD_COLOR[quadrant] }}
              />
              <h2 className="text-base font-semibold tracking-tight">{meta.label}</h2>
              <span className="label-mono">{meta.meta}</span>
              <span className="text-muted-foreground ml-auto font-mono text-xs">
                {openCount} open
              </span>
            </header>
            {items.length === 0 ? (
              <p className="text-muted-foreground/70 pl-5 text-sm italic">empty</p>
            ) : (
              <ul className="space-y-1.5">
                {items.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    today={today}
                    color={QUAD_COLOR[quadrant]}
                    {...handlers}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function TaskRow({
  task,
  today,
  color,
  onToggleDone,
  onDelete,
  onEdit,
}: { task: Task; today: string; color: string } & Callbacks) {
  return (
    <li
      className="bg-card/40 hover:bg-card/70 flex items-center gap-4 rounded-md border border-l-[3px] border-border/50 py-2.5 pl-4 pr-2 transition-colors"
      style={{ borderLeftColor: color }}
    >
      <input
        type="checkbox"
        checked={task.done}
        onChange={() => onToggleDone(task)}
        className="size-4 cursor-pointer accent-foreground"
        aria-label={
          task.kind === 'repeating'
            ? 'Complete this occurrence'
            : task.done
              ? 'Mark not done'
              : 'Mark done'
        }
      />
      <span
        className={`flex-1 truncate text-[15px] leading-snug ${task.done ? 'text-muted-foreground line-through' : ''}`}
      >
        {task.title}
      </span>
      <span className="text-muted-foreground hidden font-mono text-[11px] sm:inline">
        {whenLabel(task, today)}
      </span>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onEdit(task)}
          aria-label="Edit task"
          className="text-muted-foreground hover:text-foreground"
        >
          <Pencil className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(task.id)}
          aria-label="Delete task"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}

function whenLabel(task: Task, today: string): string {
  if (task.kind === 'repeating') {
    return `repeats · next ${formatShort(task.deadline)}`;
  }
  if (task.deadline) {
    return `${formatShort(task.deadline)} · ${relativeWord(task.deadline, today)}`;
  }
  if (task.urgent) {
    return `urgent ${formatShort(task.urgent)}`;
  }
  return 'no dates';
}
