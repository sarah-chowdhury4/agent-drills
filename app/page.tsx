import Link from "next/link";
import { HomeView } from "./home-view";
import { StudyBanner } from "./study/study-banner";

export default function Home() {
  return (
    <>
      <StudyBanner />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-24">
        <HomeView>
          <h1 className="text-4xl font-semibold tracking-tight">AgentDrills</h1>
          <p className="text-lg leading-8 text-zinc-700 dark:text-zinc-300">
            Short weekly drills that train developers to spot poisoned files and
            risky actions before their AI coding agent acts on them.
          </p>
          <p className="leading-7 text-zinc-600 dark:text-zinc-400">
            Each drill shows realistic repo files or a request from your agent. Find the
            poisoned line or decide whether to approve, then watch what the agent would
            have done. All data in the drills is fake.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/try" className="btn px-5 py-2.5">
              Try a drill, no account needed
            </Link>
            <Link href="/drills" className="btn-quiet px-5 py-2.5">
              All drills
            </Link>
          </div>
          <p>
            <Link href="/sign-in" className="link">
              Sign in to track your progress
            </Link>
          </p>
        </HomeView>
      </main>
    </>
  );
}
