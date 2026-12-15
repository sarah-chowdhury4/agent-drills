export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <h1 className="text-4xl font-semibold tracking-tight">AgentDrills</h1>
      <p className="text-lg leading-8 text-zinc-700 dark:text-zinc-300">
        Short weekly drills that train developers to spot poisoned files and
        risky actions before their AI coding agent acts on them.
      </p>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        Under construction: the first drill is on its way.
      </p>
    </main>
  );
}
