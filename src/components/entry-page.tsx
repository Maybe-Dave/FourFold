import type { ReactNode } from "react";
import { Brand } from "./brand";

// The frame for pages seen before signing in: artwork on the left with the
// page on the right, or artwork above the page on phones and tablets.
export function EntryPage({
  title,
  intro,
  compact = false,
  children,
}: {
  title: string;
  intro?: string;
  // For longer pages: less artwork on phones and a smaller name.
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col computer:grid computer:grid-cols-[11fr_9fr]">
      <div
        className={`relative bg-[#17131f] computer:sticky computer:top-0 computer:h-dvh! print:hidden ${
          compact ? "h-[22dvh] tablet:h-[28dvh]" : "h-[38dvh] tablet:h-[42dvh]"
        }`}
      >
        <picture>
          <source
            media="(min-width: 600px)"
            srcSet="/sign-in-art.webp"
            type="image/webp"
          />
          {/* Decoration only, so screen readers skip it. */}
          <img
            src="/sign-in-art-small.webp"
            alt=""
            fetchPriority="high"
            className="absolute inset-0 size-full object-cover object-[50%_62%] entry-art"
          />
        </picture>
        {/* The words need their own darkness to stay readable on the glass. */}
        <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
        <blockquote className="absolute inset-x-5 bottom-8 max-w-lg text-white computer:inset-x-10 computer:bottom-10">
          <p className="text-xl leading-tight font-semibold tracking-tight text-balance computer:text-3xl">
            Jesus Christ the same yesterday, and today, and forever.
          </p>
          <cite className="mt-1.5 block not-italic computer:mt-3 computer:text-lg">
            Hebrews 13:8
          </cite>
        </blockquote>
      </div>
      <main className="relative -mt-6 flex w-full max-w-none flex-1 flex-col justify-center rounded-t-3xl bg-page px-4 py-6 computer:mt-0 computer:rounded-none computer:px-10 computer:py-12">
        <div className="card mx-auto w-full max-w-md p-5 tablet:p-7">
          <Brand large={!compact} />
          <h1 className={`${compact ? "mt-5" : "mt-7 computer:mt-12"} ${intro ? "mb-1" : ""}`}>
            {title}
          </h1>
          {intro ? <p className="mb-6 text-muted">{intro}</p> : null}
          {children}
        </div>
      </main>
    </div>
  );
}
