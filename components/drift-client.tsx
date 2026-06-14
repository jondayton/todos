'use client';

import { useEffect, useOptimistic, useState, useTransition } from 'react';
import {
  createOneoffTask,
  deleteTask,
  editOneoffTask,
  toggleDone,
} from '@/lib/actions/tasks';
import { saveCache } from '@/lib/cache';
import type { OneoffTask, Task } from '@/lib/drift';
import { Composer, type ComposerInput } from './composer';
import { TaskEditDialog, type EditInput } from './task-edit-dialog';
import { TaskList } from './task-list';

// Lets each call site describe its own optimistic mutation inline — more
// readable than a centralized reducer with action types.
type Mutator = (state: Task[]) => Task[];

export function DriftClient({
  initialTasks,
  today,
}: {
  initialTasks: Task[];
  today: string;
}) {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [optimisticTasks, applyMutator] = useOptimistic<Task[], Mutator>(
    tasks,
    (state, mutator) => mutator(state),
  );
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<OneoffTask | null>(null);

  useEffect(() => {
    saveCache(tasks);
  }, [tasks]);

  function commit(mutate: Mutator, action: () => Promise<Task[]>) {
    startTransition(async () => {
      applyMutator(mutate);
      try {
        const next = await action();
        setTasks(next);
      } catch (err) {
        // useOptimistic discards the optimistic state when the transition ends.
        // A toast lands in step 9 — for now, log and let the UI re-sync.
        console.error('Mutation failed:', err);
      }
    });
  }

  function handleCreate(input: ComposerInput) {
    const optimistic: OneoffTask = {
      kind: 'oneoff',
      id: `pending-${Date.now()}`,
      title: input.title,
      baseImportance: input.baseImportance,
      missCount: 0,
      done: false,
      urgent: input.urgent,
      deadline: input.deadline,
      scatter: Math.random(),
    };
    commit(
      (state) => [...state, optimistic],
      () => createOneoffTask(input),
    );
  }

  function handleToggleDone(id: string) {
    commit(
      (state) => state.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
      () => toggleDone(id),
    );
  }

  function handleDelete(id: string) {
    commit(
      (state) => state.filter((t) => t.id !== id),
      () => deleteTask(id),
    );
  }

  function handleEditSave(input: EditInput) {
    commit(
      (state) =>
        state.map((t) =>
          t.id === input.id && t.kind === 'oneoff'
            ? {
                ...t,
                title: input.title,
                urgent: input.urgent,
                deadline: input.deadline,
                baseImportance: input.baseImportance,
              }
            : t,
        ),
      () => editOneoffTask(input),
    );
    setEditing(null);
  }

  return (
    <div className="space-y-6">
      <Composer onCreate={handleCreate} />
      <TaskList
        tasks={optimisticTasks}
        today={today}
        onToggleDone={handleToggleDone}
        onDelete={handleDelete}
        onEdit={(task) => task.kind === 'oneoff' && setEditing(task)}
      />
      {editing && (
        <TaskEditDialog
          task={editing}
          onClose={() => setEditing(null)}
          onSave={handleEditSave}
        />
      )}
    </div>
  );
}
