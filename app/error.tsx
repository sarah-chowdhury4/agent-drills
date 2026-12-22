"use client"; // Error boundaries must be Client Components

import Link from "next/link";

/** Any unexpected error inside a page: say so plainly, offer a retry. No error details are shown. */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">
        This page hit an error. Your saved progress is safe. If it keeps happening, the server may be waking up: wait a few seconds and try again.
      </p>
      <div className="flex gap-4">
        <button type="button" onClick={() => retry()} className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
          Try again
        </button>
        <Link href="/" className="px-2 py-2 underline underline-offset-4">
          Home
        </Link>
      </div>
    </main>
  );
}
