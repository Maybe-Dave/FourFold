"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { findSection, isWithin, type Section } from "@/lib/navigation";

// The pages that share one menu section, such as Roster and Events.
export function SectionTabs({ sections }: { sections: Section[] }) {
  const pathname = usePathname();
  const section = findSection(sections, pathname);
  if (!section || section.pages.length === 0) return null;

  return (
    <nav
      aria-label={section.label}
      className="glass sticky top-0 z-10 flex gap-6 overflow-x-auto border-b border-line px-4 whitespace-nowrap tablet:top-0 tablet:px-8 print:hidden"
    >
      {section.pages.map(({ label, href }) => {
        const current = isWithin(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`flex min-h-12 items-center border-b-3 focus-visible:-outline-offset-2 ${
              current
                ? "border-ink font-bold text-ink"
                : "border-transparent text-muted"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
