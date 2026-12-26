import type { ReactNode } from "react";
import { Brand } from "./brand";

// The frame for pages seen before signing in.
export function EntryPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md pt-10 tablet:pt-20">
      <Brand large />
      <h1 className="mt-10">{title}</h1>
      {children}
    </main>
  );
}
