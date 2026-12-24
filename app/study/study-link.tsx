"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readStudyStatus } from "@/lib/study-status";

/** The home page's link to the study: shown only while it is open. */
export function StudyLink() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await readStudyStatus();
      if (!cancelled) setOpen(status?.open ?? false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  if (!open) return null;
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      Invited to the study?{" "}
      <Link href="/study" className="link">
        Start it here
      </Link>{" "}
      (15 or 25 minutes, you choose).
    </p>
  );
}
