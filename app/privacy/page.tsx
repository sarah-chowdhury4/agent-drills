import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy · AgentDrills" };

/** What AgentDrills stores, why, and how to have it deleted. Keep in step with the migrations. */
export default function PrivacyPage() {
  return (
    <main className="sheet flex-1 leading-7">
      <div className="sheet-side">
        <h1 className="title-sm">Privacy</h1>
      </div>
      <div className="max-w-[70ch] space-y-10 min-[861px]:pt-2">
      <p>
        AgentDrills is a free training app. It has no ads, no third-party trackers and no analytics scripts. This page lists everything it stores.
      </p>

      <section className="space-y-2">
        <h2 className="heading">Without an account</h2>
        <p>You can play the sample drill without signing in. Nothing you do in it is stored on our side.</p>
      </section>

      <section className="space-y-2">
        <h2 className="heading">With an account</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your email address and a hashed password, to sign you in and verify your email.</li>
          <li>Your answers to drills: right or wrong, how long you took, and whether you checked the files first.</li>
          <li>What you did inside a drill: opening files, rewinding, seeing a hint, finishing the debrief, opening a Read more link.</li>
          <li>The tools you pick, so drills about them come first.</li>
        </ul>
        <p>Only you can see your own records. The app&apos;s editors can see answers and drill activity to improve the drills.</p>
      </section>

      <section className="space-y-2">
        <h2 className="heading">If you take part in the study</h2>
        <p>
          The study also stores the role and session length you pick, your answers to its questions, how long each took, and your optional feedback. We
          also count what people did in the drills, and whether they came back to play more. Results are only
          reported as totals and medians across everyone. Nobody is named. We keep the results after the study, with no set end date, and may use the
          totals to tell people about AgentDrills.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="heading">Where it is stored</h2>
        <p>
          On Amazon Web Services in the United States (us-east-1), in a database where every table has row level security. Connections use HTTPS.
          Your browser keeps your sign-in session (in a cookie or in browser storage, depending on the setup) only to keep you signed in. The app
          also keeps one small marker in the tab&apos;s session storage so it wakes the server only once per visit. A second one
          remembers that someone is signed in on this browser, not who, so the home page opens on the right version. Signing out removes it.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="heading">Deleting your data</h2>
        <p>
          You can delete your account in <Link href="/account" className="link">Account settings</Link>. That erases your email, password, profile, tools
          and drill history straight away, and can&apos;t be undone.
        </p>
        <p>
          If you took part in the study, your study data stays: the role and session length you picked, your answers, times and feedback, what you did in the
          study drills, whether you had practised before, and when you played more drills in the week after. It is kept under a random ID, without your email or anything else that
          identifies you, and we can no longer tell which answers were yours.
        </p>
      </section>

      <p>
        <Link href="/" className="link">
          Back to AgentDrills
        </Link>
      </p>
      </div>
    </main>
  );
}
