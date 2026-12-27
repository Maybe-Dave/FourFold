"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

const TYPING_PAUSE = 300;

/**
 * The list follows what is in the boxes: a short pause after the last letter,
 * and at once when a filter changes. Without JavaScript the Enter key still
 * sends the form the plain way.
 */
export function MemberSearchForm({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [pending, start] = useTransition();

  useEffect(() => () => clearTimeout(waiting.current), []);

  function apply() {
    if (!form.current) return;
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form.current).entries()) {
      if (typeof value !== "string") continue;
      const text = value.trim();
      if (text) params.set(name, text);
    }
    const query = params.toString();
    start(() => router.replace(query ? `/members?${query}` : "/members"));
  }

  return (
    <form
      ref={form}
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        clearTimeout(waiting.current);
        apply();
      }}
      onChange={(event) => {
        clearTimeout(waiting.current);
        const typed = (event.target as HTMLElement).tagName === "INPUT";
        waiting.current = setTimeout(apply, typed ? TYPING_PAUSE : 0);
      }}
      aria-busy={pending}
      className="card mt-4 block! max-w-[52rem]! p-4"
    >
      {children}
    </form>
  );
}
