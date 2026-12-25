"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { backend } from "@/lib/backend";
import { announceAuthChange, useSession } from "@/lib/use-session";

/** The header's sign-in link, or the profile icon with its menu. */
export function AccountMenu() {
  const session = useSession();

  if (session.status === "loading") {
    return <span className="text-sm text-zinc-500 dark:text-zinc-400">Checking sign-in…</span>;
  }
  if (session.status === "signed-in") {
    return (
      <div className="flex items-center gap-3 text-sm">
        {!session.emailVerified && (
          <Link href="/account" className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Verify email
          </Link>
        )}
        <ProfileMenu email={session.email} isEditor={session.role === "editor"} />
      </div>
    );
  }
  return (
    <Link href="/sign-in" className="btn-quiet px-3 py-1 text-sm">
      Sign in
    </Link>
  );
}

const ITEM = "link-nav block w-full px-4 py-2 text-left hover:bg-zinc-100 focus-visible:bg-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:bg-zinc-800";

function ProfileMenu({ email, isEditor }: { email: string; isEditor: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  // The page it was opened on: moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const box = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLButtonElement>(null);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const close = () => {
    setOpenOn(null);
    setSignOutFailed(false);
  };

  async function signOut() {
    setSignOutFailed(false);
    const failed = await backend()
      .auth.signOut()
      .then((r) => Boolean(r?.error), () => true);
    if (failed) return setSignOutFailed(true); // still signed in: say so rather than look signed out
    close();
    announceAuthChange();
    router.push("/");
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpenOn(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      icon.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative"
      onBlur={(e) => {
        // Tabbing past the last item closes it. A click on plain text has no new focus: leave it open.
        if (e.relatedTarget && !box.current?.contains(e.relatedTarget)) close();
      }}
    >
      <button
        ref={icon}
        type="button"
        aria-label="Your profile and account"
        aria-expanded={open}
        aria-controls="profile-menu"
        onClick={() => setOpenOn(open ? null : pathname)}
        className="btn-quiet flex h-9 w-9 items-center justify-center rounded-full p-0"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" />
        </svg>
      </button>
      {open && (
        <div id="profile-menu" className="absolute right-0 z-30 mt-2 w-60 rounded-md border border-zinc-300 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          <p className="truncate border-b border-zinc-200 px-4 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400" title={email}>
            {email}
            {isEditor && " (editor)"}
          </p>
          <Link href="/profile" className={ITEM} onClick={close}>
            Profile
          </Link>
          <Link href="/account" className={ITEM} onClick={close}>
            Account settings
          </Link>
          {isEditor && (
            <Link href="/editor" className={ITEM} onClick={close}>
              Review
            </Link>
          )}
          <button
            type="button"
            className={ITEM}
            onClick={signOut}
          >
            Sign out
          </button>
          {signOutFailed && (
            <p role="alert" className="px-4 py-2 text-xs text-rose-700 dark:text-rose-400">
              We couldn&apos;t sign you out. Check your connection and try again.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
