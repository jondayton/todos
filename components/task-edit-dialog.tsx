'use client';

import { type FormEvent, useState } from 'react';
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
import { Slider } from '@/components/ui/slider';
import type { OneoffTask } from '@/lib/drift';

export type EditInput = {
  id: string;
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
};

export function TaskEditDialog({
  task,
  onClose,
  onSave,
}: {
  task: OneoffTask;
  onClose: () => void;
  onSave: (input: EditInput) => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [urgent, setUrgent] = useState(task.urgent ?? '');
  const [deadline, setDeadline] = useState(task.deadline ?? '');
  const [importance, setImportance] = useState(task.baseImportance);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: task.id,
      title: title.trim(),
      urgent: urgent || null,
      deadline: deadline || null,
      baseImportance: importance,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit task</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-title">Title</Label>
            <Input
              id="edit-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="edit-urgent">Becomes urgent</Label>
              <Input
                id="edit-urgent"
                type="date"
                value={urgent}
                onChange={(e) => setUrgent(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-deadline">Deadline</Label>
              <Input
                id="edit-deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>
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
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
