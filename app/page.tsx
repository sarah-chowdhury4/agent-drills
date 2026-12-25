import Link from "next/link";
import { ByteStream, DAILY_LINES, POISONED_LINES } from "./byte-stream";
import { Hero, HomeView } from "./home-view";
import { StudyBanner } from "./study/study-banner";

export default function Home() {
  return (
    <>
      <StudyBanner />
      <main className="flex-1">
        <HomeView>
          <Hero title="Spot the poisoned line before your agent acts on it">
            <p>
              Short weekly drills for developers who use AI coding agents. Each one shows realistic repo files or a request from your agent.
              Find the poisoned line or decide whether to approve, then watch what the agent would have done.
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <Link href="/try" className="btn">
                Try a drill, no account needed
              </Link>
              <Link href="/sign-in" className="link inline-flex min-h-11 items-center">
                Sign in to track your progress
              </Link>
            </div>
          </Hero>
          <div className="my-7">
            <ByteStream lines={DAILY_LINES} poison={POISONED_LINES} size="big" />
          </div>
        </HomeView>
      </main>
    </>
  );
}
