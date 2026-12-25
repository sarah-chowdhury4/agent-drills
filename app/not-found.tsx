import Link from "next/link";
import { SplitPage } from "./split";

export default function NotFound() {
  return (
    <SplitPage>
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
    </SplitPage>
  );
}
