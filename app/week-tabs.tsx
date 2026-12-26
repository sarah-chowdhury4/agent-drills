import Link from "next/link";

/** This week and past, for /drills and /threats, with a count for the tab that is open. Links, not
    buttons: each tab has its own address (?show=past), so Back and shared links work. */
export function WeekTabs({ path, label, past, showPast, count }: { path: string; label: string; past: string; showPast: boolean; count?: string }) {
  const tab = (text: string, href: string, current: boolean) => (
    <Link
      href={href}
      scroll={false}
      aria-current={current ? "page" : undefined}
      className={`-mb-px flex min-h-[52px] items-center border-b-4 text-[clamp(23px,2.5vw,32px)] font-medium tracking-tight transition-colors ${
        current ? "border-foreground" : "border-transparent text-muted hover:border-edge hover:text-foreground"
      }`}
    >
      {text}
    </Link>
  );
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2.5 sm:border-b sm:border-edge">
      <nav aria-label={label} className="flex w-full gap-6 border-b border-edge sm:w-auto sm:gap-9 sm:border-0">
        {tab("This week", path, !showPast)}
        {tab(past, `${path}?show=past`, showPast)}
      </nav>
      {count && (
        <p role="status" className="cap text-muted sm:pb-3">
          {count}
        </p>
      )}
    </div>
  );
}
