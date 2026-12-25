import Link from "next/link";

/** This Week and Past, for /drills and /threats. Links, not buttons: each tab has its own address
    (?show=past), so Back and shared links work. */
export function WeekTabs({ path, label, past, showPast }: { path: string; label: string; past: string; showPast: boolean }) {
  const tab = (text: string, href: string, current: boolean) => (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? "page" : undefined}
      className={`-mb-px border-b-2 px-1 py-2 font-medium ${current ? "border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100" : "link-nav border-transparent"}`}
    >
      {text}
    </Link>
  );
  return (
    <nav aria-label={label} className="flex gap-6 border-b border-zinc-300 dark:border-zinc-700">
      {tab("This Week", path, !showPast)}
      {tab(past, `${path}?show=past`, showPast)}
    </nav>
  );
}
