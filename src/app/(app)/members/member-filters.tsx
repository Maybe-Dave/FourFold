"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";

// On a phone the filters wait behind one button. On a computer they are
// always in view.
export function MemberFilters({
  active,
  children,
}: {
  active: number;
  children: React.ReactNode;
}) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
        className="mt-3 w-full border-control bg-transparent text-ink computer:hidden"
      >
        {shown ? "Hide filters" : "Filters"}
        {active > 0 ? ` (${active})` : ""}
      </button>
      <div
        className={`mt-3 gap-3 computer:grid computer:grid-cols-4 ${
          shown ? "grid" : "hidden"
        }`}
      >
        {children}
      </div>
    </>
  );
}

export function SearchBox({ value }: { value: string }) {
  return (
    <div className="relative w-full max-w-[28rem]">
      <Icon
        name="search"
        className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
      />
      <input
        name="q"
        maxLength={160}
        defaultValue={value}
        aria-label="Search by name or phone"
        placeholder="Search by name or phone"
        autoComplete="off"
        className="px-11!"
      />
    </div>
  );
}
