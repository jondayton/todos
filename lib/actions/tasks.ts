'use server';

import { auth } from '@clerk/nextjs/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { tasks } from '@/lib/db/schema';
import { rowToTask } from '@/lib/db/tasks';
import type { Task } from '@/lib/drift';

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new Error('Not authenticated');
  return userId;
}

export async function getTasks(): Promise<Task[]> {
  const userId = await requireUserId();
  const rows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.userId, userId))
    .orderBy(asc(tasks.createdAt));
  // In step 7, repeating-task sweep + miss-detection happens here before returning.
  return rows.map(rowToTask);
}

export async function createOneoffTask(input: {
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
}): Promise<Task[]> {
  const userId = await requireUserId();
  await db.insert(tasks).values({
    userId,
    kind: 'oneoff',
    title: input.title.trim(),
    baseImportance: clampImportance(input.baseImportance),
    urgent: input.urgent,
    deadline: input.deadline,
    scatter: Math.random(),
  });
  return getTasks();
}

export async function editOneoffTask(input: {
  id: string;
  title: string;
  urgent: string | null;
  deadline: string | null;
  baseImportance: number;
}): Promise<Task[]> {
  const userId = await requireUserId();
  await db
    .update(tasks)
    .set({
      title: input.title.trim(),
      urgent: input.urgent,
      deadline: input.deadline,
      baseImportance: clampImportance(input.baseImportance),
      updatedAt: new Date(),
    })
    .where(and(eq(tasks.userId, userId), eq(tasks.id, input.id), eq(tasks.kind, 'oneoff')));
  return getTasks();
}

export async function toggleDone(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  await db
    .update(tasks)
    .set({ done: sql`NOT ${tasks.done}`, updatedAt: new Date() })
    .where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
  return getTasks();
}

export async function deleteTask(id: string): Promise<Task[]> {
  const userId = await requireUserId();
  await db.delete(tasks).where(and(eq(tasks.userId, userId), eq(tasks.id, id)));
  return getTasks();
}

function clampImportance(n: number): number {
  return Math.max(1, Math.min(10, Math.round(n)));
}
