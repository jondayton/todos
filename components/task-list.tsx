'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  type Task,
  QUADRANT_META,
  QUADRANTS,
  formatShort,
  quadrantOf,
  relativeWord,
} from '@/lib/drift';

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
      <div className="text-muted-foreground rounded-lg border border-dashed p-12 text-center">
        <p className="text-lg">Nothing here yet</p>
        <p className="mt-1 text-sm">
          Add a task above. Give it the day it becomes urgent and a deadline, and watch where it
          lands.
        </p>
      </div>
    );
  }

  const grouped = new Map(QUADRANTS.map((q) => [q, [] as Task[]]));
  for (const t of tasks) grouped.get(quadrantOf(t, today))!.push(t);

  return (
    <div className="space-y-6">
      {QUADRANTS.map((quadrant) => {
        const items = grouped.get(quadrant)!;
        const meta = QUADRANT_META[quadrant];
        const openCount = items.filter((t) => !t.done).length;
        return (
          <section key={quadrant} className="space-y-2">
            <div className="flex items-baseline gap-3 border-b pb-1">
              <h2 className="text-sm font-semibold">{meta.label}</h2>
              <span className="text-muted-foreground text-xs">{meta.meta}</span>
              <span className="text-muted-foreground ml-auto text-xs">{openCount} open</span>
            </div>
            {items.length === 0 ? (
              <p className="text-muted-foreground text-sm italic">empty</p>
            ) : (
              <ul className="space-y-1">
                {items.map((t) => (
                  <TaskRow key={t.id} task={t} today={today} {...handlers} />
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
  onToggleDone,
  onDelete,
  onEdit,
}: { task: Task; today: string } & Callbacks) {
  return (
    <li className="group hover:bg-accent/30 flex items-center gap-3 rounded border px-3 py-2 transition">
      <input
        type="checkbox"
        checked={task.done}
        onChange={() => onToggleDone(task)}
        className="size-4"
        aria-label={
          task.kind === 'repeating'
            ? 'Complete this occurrence'
            : task.done
              ? 'Mark not done'
              : 'Mark done'
        }
      />
      <span
        className={`flex-1 text-sm ${task.done ? 'text-muted-foreground line-through' : ''}`}
      >
        {task.title}
      </span>
      <span className="text-muted-foreground text-xs">{whenLabel(task, today)}</span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" onClick={() => onEdit(task)} aria-label="Edit task">
          <Pencil className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(task.id)}
          aria-label="Delete task"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}

function whenLabel(task: Task, today: string): string {
  if (task.kind === 'repeating') {
    return `due ${formatShort(task.deadline)}`;
  }
  if (task.deadline) {
    return `due ${formatShort(task.deadline)} · ${relativeWord(task.deadline, today)}`;
  }
  if (task.urgent) {
    return `urgent ${formatShort(task.urgent)}`;
  }
  return 'no dates';
}
