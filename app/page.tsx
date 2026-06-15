import { Suspense } from 'react';
import { UserButton } from '@clerk/nextjs';
import { currentUser } from '@clerk/nextjs/server';
import { DriftClient } from '@/components/drift-client';
import { ThemeToggle } from '@/components/theme-toggle';
import { getTasks } from '@/lib/actions/tasks';
import { todayIso } from '@/lib/drift';

export default async function Home() {
  const [user, tasks] = await Promise.all([currentUser(), getTasks()]);
  const today = todayIso();
  const displayName =
    user?.firstName ?? user?.username ?? user?.emailAddresses[0]?.emailAddress ?? '';

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-6 py-12">
      <header className="border-border/60 flex items-end justify-between gap-6 border-b pb-6">
        <div className="space-y-1.5">
          <h1 className="text-4xl font-semibold tracking-tight">Drift</h1>
          <p className="label-mono">tasks move as their time runs out</p>
        </div>
        <div className="flex items-center gap-2">
          {displayName && (
            <span className="text-muted-foreground mr-1 font-mono text-xs">{displayName}</span>
          )}
          <ThemeToggle />
          <UserButton />
        </div>
      </header>
      <Suspense fallback={null}>
        <DriftClient initialTasks={tasks} today={today} />
      </Suspense>
    </main>
  );
}
