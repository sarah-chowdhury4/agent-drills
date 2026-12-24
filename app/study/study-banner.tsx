"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { studyInvite, type StudyInvite } from "@/lib/study";
import { readStudyStatus } from "@/lib/study-status";
import { useSession } from "@/lib/use-session";

/** Across the top of the home page while the study is open, except for people who have finished it. */
export function StudyBanner() {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.userId : null;
  const known = userId !== null || session.status === "signed-out";
  const [invite, setInvite] = useState<StudyInvite>(null);

  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    (async () => {
      const [status, own] = await Promise.all([
        readStudyStatus(),
        userId ? backend().from("study_sessions").select("finished_at").eq("user_id", userId).maybeSingle().then((r) => r, () => null) : null,
      ]);
      if (cancelled) return;
      // If we can't tell whether they have finished, don't ask them again.
      if (!status || (userId && (!own || own.error))) return setInvite(null);
      setInvite(studyInvite(status, (own?.data as { finished_at: string | null } | null) ?? null));
    })();
    return () => {
      cancelled = true;
      setInvite(null); // Next.js keeps this page for later visits: decide again each time
    };
  }, [known, userId]);

  if (!invite) return null;
  return (
    <aside aria-label="Study" className="border-b border-indigo-200 bg-indigo-50 text-indigo-950 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-100">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-center gap-x-4 gap-y-2 px-6 py-3 text-center">
        <p>{invite === "join" ? "There's a study open that you can participate in." : "You've started the study but haven't finished it."}</p>
        <Link href="/study" className="btn px-3 py-1.5 text-sm">
          {invite === "join" ? "Take me there" : "Carry on"}
        </Link>
      </div>
    </aside>
  );
}
