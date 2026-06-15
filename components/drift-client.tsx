'use client';

import { useEffect, useMemo, useOptimistic, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  completeRepeating,
  createOneoffTask,
  createRepeatingTask,
  deleteTask,
  editOneoffTask,
  editRepeatingTask,
  toggleDone,
  uncompleteSnapshot,
} from '@/lib/actions/tasks';
import { saveCache } from '@/lib/cache';
import { type OneoffTask, type RepeatingTask, type Task, todayIso } from '@/lib/drift';
import { allTags, filterByTags, normalizeTags } from '@/lib/tags';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Composer, type ComposerInput } from './composer';
import { ConfirmDeleteDialog } from './confirm-delete-dialog';
import { MatrixView } from './matrix-view';
import { TagFilter } from './tag-filter';
import {
  RecurrenceModal,
  type RecurrenceCreateInput,
  type RecurrenceEditInput,
} from './recurrence-modal';
import { TaskEditDialog, type EditInput } from './task-edit-dialog';
import { TaskList } from './task-list';

// Each call site describes its own optimistic mutation inline — more readable
// than a centralized reducer with action types.
type Mutator = (state: Task[]) => Task[];

type Dialog =
  | { kind: 'edit-oneoff'; task: OneoffTask }
  | { kind: 'edit-repeating'; task: RepeatingTask }
  | { kind: 'new-repeating' }
  | null;

export function DriftClient({
  initialTasks,
  today: initialToday,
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
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pendingDelete, setPendingDelete] = useState<Task | null>(null);
  const [today, setToday] = useState(initialToday);
  const tagOptions = useMemo(() => allTags(optimisticTasks), [optimisticTasks]);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const selected = useMemo(() => {
    const raw = searchParams.get('tags');
    return new Set(raw ? normalizeTags(raw.split(',')) : []);
  }, [searchParams]);

  const visibleTasks = useMemo(
    () => filterByTags(optimisticTasks, selected),
    [optimisticTasks, selected],
  );

  useEffect(() => {
    saveCache(tasks);
  }, [tasks]);

  // Keep `today` fresh so quadrants don't go stale overnight. We check every
  // minute and on visibility changes — both are cheap and cover backgrounded
  // tabs that wake up later.
  useEffect(() => {
    function check() {
      setToday((prev) => {
        const fresh = todayIso();
        return fresh === prev ? prev : fresh;
      });
    }
    const id = setInterval(check, 60_000);
    function onVisible() {
      if (!document.hidden) check();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  function writeSelected(next: Set<string>) {
    const params = new URLSearchParams(searchParams.toString());
    if (next.size === 0) params.delete('tags');
    else params.set('tags', [...next].join(','));
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  function toggleTag(tag: string) {
    const next = new Set(selected);
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    writeSelected(next);
  }

  function commit(mutate: Mutator, action: () => Promise<Task[]>) {
    startTransition(async () => {
      applyMutator(mutate);
      try {
        const next = await action();
        setTasks(next);
      } catch (err) {
        console.error('Mutation failed:', err);
        // Distinguish "you're offline" from other errors so the toast is useful.
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        toast.error(offline ? 'You’re offline — change not saved' : 'Couldn’t save change');
      }
    });
  }

  function handleCreateOneoff(input: ComposerInput) {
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
      tags: input.tags,
      completionOf: null,
    };
    commit(
      (state) => [...state, optimistic],
      () => createOneoffTask(input),
    );
  }

  function handleCreateRepeating(input: RecurrenceCreateInput) {
    const optimistic: RepeatingTask = {
      kind: 'repeating',
      id: `pending-${Date.now()}`,
      title: input.title,
      baseImportance: input.baseImportance,
      missCount: 0,
      done: false,
      isUrgent: input.isUrgent,
      rrule: input.rrule,
      rruleDtstart: input.rruleDtstart,
      deadline: input.rruleDtstart,
      scatter: Math.random(),
      tags: input.tags,
    };
    commit(
      (state) => [...state, optimistic],
      () => createRepeatingTask(input),
    );
    setDialog(null);
  }

  function handleEditOneoff(input: EditInput) {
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
                tags: input.tags,
              }
            : t,
        ),
      () => editOneoffTask(input),
    );
    setDialog(null);
  }

  function handleEditRepeating(input: RecurrenceEditInput) {
    commit(
      (state) =>
        state.map((t) =>
          t.id === input.id && t.kind === 'repeating'
            ? {
                ...t,
                title: input.title,
                isUrgent: input.isUrgent,
                rrule: input.rrule,
                rruleDtstart: input.rruleDtstart,
                baseImportance: input.baseImportance,
                tags: input.tags,
              }
            : t,
        ),
      () => editRepeatingTask(input),
    );
    setDialog(null);
  }

  function handleToggleDoneOneoff(id: string) {
    commit(
      (state) => state.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
      () => toggleDone(id),
    );
  }

  function handleCompleteRepeating(id: string) {
    // Show the task as briefly "done" until the server returns the advanced
    // state. The real deadline shift comes from the server.
    commit(
      (state) => state.map((t) => (t.id === id ? { ...t, done: true } : t)),
      () => completeRepeating(id),
    );
  }

  // Open the confirm dialog rather than deleting immediately. confirmDelete()
  // does the actual work.
  function handleDelete(id: string) {
    const task = tasks.find((t) => t.id === id) ?? optimisticTasks.find((t) => t.id === id);
    if (!task) return;
    setPendingDelete(task);
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    commit(
      (state) => state.filter((t) => t.id !== id),
      () => deleteTask(id),
    );
    setPendingDelete(null);
    setDialog(null); // the task is gone — close any edit dialog pointing at it
  }

  function handleUncompleteSnapshot(id: string) {
    // Optimistically remove the snapshot. The server returns the rolled-back
    // (or simply pruned) list shortly after.
    commit(
      (state) => state.filter((t) => t.id !== id),
      () => uncompleteSnapshot(id),
    );
  }

  function handleToggleDone(task: Task) {
    if (task.kind === 'repeating') {
      handleCompleteRepeating(task.id);
      return;
    }
    // Done snapshot of a repeating task → undo the completion instead of a
    // plain toggle, since these are records of past completions.
    if (task.done && task.completionOf) {
      handleUncompleteSnapshot(task.id);
      return;
    }
    handleToggleDoneOneoff(task.id);
  }

  function handleSelect(task: Task) {
    if (task.kind === 'oneoff') setDialog({ kind: 'edit-oneoff', task });
    else setDialog({ kind: 'edit-repeating', task });
  }

  return (
    <div className="space-y-6">
      <Composer
        onCreate={handleCreateOneoff}
        onAddRepeating={() => setDialog({ kind: 'new-repeating' })}
        suggestions={tagOptions}
      />
      <TagFilter
        tags={tagOptions}
        selected={selected}
        onToggle={toggleTag}
        onClear={() => writeSelected(new Set())}
        visibleCount={visibleTasks.length}
      />
      <Tabs defaultValue="list">
        <TabsList>
          <TabsTrigger value="list">List</TabsTrigger>
          <TabsTrigger value="matrix">Matrix</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="mt-4">
          <TaskList
            tasks={visibleTasks}
            today={today}
            onToggleDone={handleToggleDone}
            onDelete={handleDelete}
            onEdit={handleSelect}
          />
        </TabsContent>
        <TabsContent value="matrix" className="mt-4">
          <MatrixView tasks={visibleTasks} today={today} onSelect={handleSelect} />
        </TabsContent>
      </Tabs>
      {dialog?.kind === 'edit-oneoff' && (
        <TaskEditDialog
          task={dialog.task}
          onClose={() => setDialog(null)}
          onSave={handleEditOneoff}
          onToggleDone={() => handleToggleDoneOneoff(dialog.task.id)}
          onDelete={handleDelete}
          suggestions={tagOptions}
        />
      )}
      {(dialog?.kind === 'edit-repeating' || dialog?.kind === 'new-repeating') && (
        <RecurrenceModal
          task={dialog.kind === 'edit-repeating' ? dialog.task : null}
          initialAnchor={today}
          onClose={() => setDialog(null)}
          onCreate={handleCreateRepeating}
          onEdit={handleEditRepeating}
          onComplete={handleCompleteRepeating}
          onDelete={handleDelete}
          suggestions={tagOptions}
        />
      )}
      {pendingDelete && (
        <ConfirmDeleteDialog
          taskTitle={pendingDelete.title}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
