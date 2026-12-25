import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="title-sm">Page not found</h1>
      <p className="text-lg text-muted">There&apos;s nothing at this address. It may have moved, or the link may be wrong.</p>
      <div className="flex gap-4">
        <Link href="/drills" className="btn">
          See the drills
        </Link>
        <Link href="/" className="link px-2 py-2">
          Home
        </Link>
      </div>
    </main>
  );
}
