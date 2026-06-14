import { UserButton } from '@clerk/nextjs';
import { currentUser } from '@clerk/nextjs/server';
import { DriftClient } from '@/components/drift-client';
import { getTasks } from '@/lib/actions/tasks';
import { todayIso } from '@/lib/drift';

export default async function Home() {
  const [user, tasks] = await Promise.all([currentUser(), getTasks()]);
  const today = todayIso();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex items-end justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Drift</h1>
          <p className="text-muted-foreground text-sm">tasks move as their time runs out</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground text-sm">
            {user?.firstName ?? user?.username ?? user?.emailAddresses[0]?.emailAddress}
          </span>
          <UserButton />
        </div>
      </header>
      <DriftClient initialTasks={tasks} today={today} />
    </main>
  );
}
