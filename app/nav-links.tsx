"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const LINKS = [
  { href: "/", label: "Home", under: [] },
  { href: "/drills", label: "Drills", under: ["/drills/", "/try"] },
  { href: "/threats", label: "Threats", under: [] },
];

function Links({ path }: { path: string | null }) {
  return LINKS.map(({ href, label, under }) => (
    <Link key={href} href={href} className="nav-item" aria-current={path === href ? "page" : path && under.some((u) => path.startsWith(u)) ? "true" : undefined}>
      {label}
    </Link>
  ));
}

function CurrentLinks() {
  return <Links path={usePathname()} />;
}

/** The header's links. Which one is current isn't known while a page with a variable address is prerendered. */
export function NavLinks() {
  return (
    <Suspense fallback={<Links path={null} />}>
      <CurrentLinks />
    </Suspense>
  );
}
