"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { DRILL_COLUMNS, type Drill } from "@/lib/drills";
import { useSession } from "@/lib/use-session";
import { LoadingRings } from "../loading-rings";
import { BasedOn } from "./based-on";
import { SceneRound } from "./scene-round";

/** intro: what the study shows above the drill. */
type Props = { slug: string; intro?: React.ReactNode; onFinished?: () => void } | { hero: true };

type Load =
  | { status: "loading" }
  | { status: "ready"; drill: Drill }
  | { status: "not-found" }
  | { status: "error" };

export function DrillPlayer(props: Props) {
  const session = useSession();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const key = "hero" in props ? "hero" : props.slug;

  // Load the drill. RLS decides what this caller may see: guests get only the hero drill.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const base = backend().from("drills").select(DRILL_COLUMNS);
        const query = key === "hero" ? base.eq("is_hero", true).limit(1) : base.eq("slug", key).limit(1);
        const { data, error } = await query.maybeSingle();
        if (cancelled) return;
        if (error) setLoad({ status: "error" });
        else if (!data) setLoad({ status: "not-found" });
        else setLoad({ status: "ready", drill: data as unknown as Drill });
      } catch {
        if (!cancelled) setLoad({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
    // Reload when someone signs in or out: what they may see changes.
  }, [key, session.status]);

  if (load.status === "loading") return <LoadingRings label="Loading the drill" />;
  if (load.status === "error") {
    return (
      <p role="alert" className="wrap clear pb-16 text-rose-700 dark:text-rose-400">
        We couldn&apos;t load this drill. Check your connection and reload the page.
      </p>
    );
  }
  if (load.status === "not-found") {
    return (
      <div className="wrap clear space-y-4 pb-16">
        <h1 className="title-sm">Drill not found</h1>
        <p className="text-muted">
          {session.status === "signed-in"
            ? "This drill doesn't exist or isn't published yet."
            : "Sign in to play this drill. Without an account you can play the sample drill."}
        </p>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          <Link href="/try" className="link">Play the sample drill</Link>
          {session.status !== "signed-in" && <Link href="/sign-in" className="link">Sign in</Link>}
        </div>
      </div>
    );
  }
  return (
    <>
      <SceneRound key={load.drill.id} drill={load.drill} auth={session.status} {...("slug" in props ? { intro: props.intro, onFinished: props.onFinished } : {})} />
      {load.drill.news_topic && <BasedOn topic={load.drill.news_topic} className="border-t border-line px-(--side) py-6" />}
    </>
  );
}
