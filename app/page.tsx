import { currentUser } from '@clerk/nextjs/server';
import { UserButton } from '@clerk/nextjs';

export default async function Home() {
  // The middleware enforces auth before this component renders, so `user` is
  // expected to be present. We still handle the null case defensively.
  const user = await currentUser();

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 py-10">
      <header className="flex items-end justify-between gap-4 border-b pb-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Drift</h1>
          <p className="text-muted-foreground text-sm">
            tasks move as their time runs out
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground text-sm">
            {user?.firstName ?? user?.username ?? user?.emailAddresses[0]?.emailAddress}
          </span>
          <UserButton />
        </div>
      </header>

      <section className="text-muted-foreground py-16 text-sm">
        Signed in. The list and matrix views land in the next steps.
      </section>
    </main>
  );
}
