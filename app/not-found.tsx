import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="leading-7 text-zinc-700 dark:text-zinc-300">There&apos;s nothing at this address. It may have moved, or the link may be wrong.</p>
      <div className="flex gap-4">
        <Link href="/drills" className="rounded-md bg-zinc-900 px-4 py-2 text-white dark:bg-zinc-100 dark:text-zinc-900">
          See the drills
        </Link>
        <Link href="/" className="px-2 py-2 underline underline-offset-4">
          Home
        </Link>
      </div>
    </main>
  );
}
